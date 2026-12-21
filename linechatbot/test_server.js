const { createHmac, timingSafeEqual } = require("node:crypto");
const { readFileSync, renameSync, writeFileSync } = require("node:fs");
const { createServer } = require("node:http");
const { join } = require("node:path");
const { pushMessage } = require("./line_chat_bot");
const { LoginError, completeLogin, sendHtml, startLogin } = require("./line_login");

// 存放已收集到的 LINE userId 的檔案
const usersFile = join(process.cwd(), "users.json");
// 請求內容上限 1 MB，避免過大的請求塞爆記憶體
const maxBodySize = 1024 * 1024;
// LINE userId 格式：U 開頭 + 32 個十六進位字元
const userIdPattern = /^U[0-9a-f]{32}$/i;

// 回傳 JSON 格式的回應
function send(res, status, body) {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
}

// 以固定時間比對字串，防止時序攻擊（timing attack）猜出簽章或金鑰
function matches(actual, expected) {
    if (typeof actual !== "string") return false;
    const a = Buffer.from(actual);
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
}

// 讀取完整請求內容；超過 maxBodySize 就回傳 null
async function readBody(req) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        size += chunk.length;
        if (size > maxBodySize) {
            req.resume();
            return null;
        }
        chunks.push(chunk);
    }
    return Buffer.concat(chunks);
}

// 把新的 userId 合併進 users.json（自動去除重複）
function saveUsers(userIds) {
    // 讀取現有名單；檔案不存在時當作空陣列
    let users;
    try {
        users = JSON.parse(readFileSync(usersFile, "utf8"));
    } catch (error) {
        if (error.code !== "ENOENT") throw error;
        users = [];
    }
    // 確認檔案內容格式正確，避免覆寫掉壞掉或被改過的檔案
    if (!Array.isArray(users) || !users.every(id => typeof id === "string" && userIdPattern.test(id))) {
        throw new Error("users.json must contain an array of LINE user IDs");
    }
    // 用 Set 合併並去除重複
    const updated = [...new Set([...users, ...userIds])];
    // 先寫暫存檔再改名，確保寫到一半當掉也不會弄壞原檔
    const temporaryFile = `${usersFile}.${process.pid}.tmp`;
    writeFileSync(temporaryFile, JSON.stringify(updated, null, 2) + "\n", { mode: 0o600 });
    renameSync(temporaryFile, usersFile);
}

// 把 email 與 LINE userId POST 到後端 API（網址與金鑰由環境變數設定）
async function sendBinding(email, userId) {
    const apiUrl = process.env.BINDING_API_URL;
    if (!apiUrl) {
        throw new Error("BINDING_API_URL is not configured");
    }
    const headers = { "Content-Type": "application/json" };
    // 選填：後端需要驗證時，帶上 Bearer 金鑰
    if (process.env.BINDING_API_KEY) {
        headers.Authorization = `Bearer ${process.env.BINDING_API_KEY}`;
    }
    const response = await fetch(apiUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({ email, userId }),
        signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) {
        throw new Error(`Binding API returned HTTP ${response.status}`);
    }
}

// 路由：
//   GET  /         健康檢查
//   POST /webhook  接收 LINE 平台事件（用 LINE_CHANNEL_SECRET 驗證簽章）
//   POST /push     主動推播訊息（用 PUSH_API_KEY 驗證 Bearer token）
//   GET  /login?email=... 記下 email，導向 LINE Login 授權頁（並提示加好友）
//   GET  /login/callback  LINE Login 完成後導回；已加好友才把 email 與 userId
//                         POST 到 BINDING_API_URL，並寫入 users.json
const server = createServer(async (req, res) => {
    // 拆出路徑與查詢參數（/login/callback 會帶 ?code=...&state=...）
    const url = new URL(req.url, "http://localhost");

    if (req.method === "GET" && req.url === "/") {
        send(res, 200, { status: "ok" });
        return;
    }
    if (req.method === "GET" && url.pathname === "/login") {
        startLogin(res, url);
        return;
    }
    if (req.method === "GET" && url.pathname === "/login/callback") {
        try {
            const profile = await completeLogin(req, url, userIdPattern);
            // 還沒加官方帳號好友：不送出，請他重新登入並加好友
            if (!profile.isFriend) {
                sendHtml(res, 200, "請先加入好友", "請先將官方帳號加為好友，才能完成綁定。", {
                    href: `/login?${new URLSearchParams({ email: profile.email })}`,
                    text: "重新登入並加好友"
                });
                return;
            }
            // 已加好友：把 email 與 userId 送到後端 API
            await sendBinding(profile.email, profile.userId);
            // 注意：LINE Login channel 與 Messaging API channel 必須在同一個 Provider 底下，
            // 拿到的 userId 才會相同，才能用來推播
            saveUsers([profile.userId]);
            sendHtml(res, 200, "綁定成功", profile.name ? `${profile.name}，歡迎！` : "歡迎！");
        } catch (error) {
            if (error instanceof LoginError) {
                sendHtml(res, error.status, "登入失敗", error.message);
            } else {
                console.error("Failed to process /login/callback:", error);
                sendHtml(res, 502, "登入失敗", "連線時發生錯誤，請稍後再試。");
            }
        }
        return;
    }
    if (req.method !== "POST" || (req.url !== "/webhook" && req.url !== "/push")) {
        send(res, 404, { error: "Not found" });
        return;
    }

    // 依路徑取用對應的密鑰；沒設定就拒絕服務
    const secret = req.url === "/webhook" ? process.env.LINE_CHANNEL_SECRET : process.env.PUSH_API_KEY;
    if (!secret) {
        console.error(req.url === "/webhook" ? "LINE_CHANNEL_SECRET is not configured" : "PUSH_API_KEY is not configured");
        send(res, 503, { error: "Server is not configured" });
        return;
    }
    if (req.url === "/push" && !matches(req.headers.authorization, `Bearer ${secret}`)) {
        send(res, 401, { error: "Unauthorized" });
        return;
    }

    try {
        const body = await readBody(req);
        if (body === null) {
            send(res, 413, { error: "Request too large" });
            return;
        }
        // 驗證 LINE 簽章：用 channel secret 對原始內容做 HMAC-SHA256，
        // 與 x-line-signature 標頭比對，確認請求真的來自 LINE
        if (req.url === "/webhook") {
            const signature = createHmac("sha256", secret).update(body).digest("base64");
            if (!matches(req.headers["x-line-signature"], signature)) {
                send(res, 401, { error: "Invalid signature" });
                return;
            }
        }

        let data;
        try {
            data = JSON.parse(body.toString("utf8"));
        } catch (error) {
            send(res, 400, { error: "Invalid JSON" });
            return;
        }
        if (req.url === "/webhook") {
            if (!data || !Array.isArray(data.events)) {
                send(res, 400, { error: "Invalid webhook events" });
                return;
            }
            // 收集這一批事件中要寫入 users.json 的 userId
            const userIds = [];
            for (const event of data.events) {
                if (!event) continue;
                const userId = event.source && event.source.userId;
                const isValidUserId = typeof userId === "string" && userIdPattern.test(userId);

                if (event.type === "follow") {
                    // 加好友事件：一定要有合法的 userId，否則視為異常請求
                    if (!isValidUserId) {
                        send(res, 400, { error: "Invalid follow user ID" });
                        return;
                    }
                    userIds.push(userId);
                } else if (event.type === "message") {
                    // 傳訊息事件：讓「程式上線前就已是好友」的人也能被記錄
                    // 群組 / 聊天室的訊息可能沒有 userId，拿不到就略過，
                    // 不回 400，以免同一批的其他事件一起失敗
                    if (isValidUserId) userIds.push(userId);
                }
                // 其他事件類型（unfollow、postback 等）目前不處理
            }
            // 有新的 userId 才寫檔；saveUsers 內部會用 Set 去除重複
            if (userIds.length) saveUsers(userIds);
        } else {
            // /push：檢查 userId 格式與訊息長度（LINE 文字訊息上限 5000 字）後推播
            if (!data || typeof data.userId !== "string" || !userIdPattern.test(data.userId) ||
                typeof data.text !== "string" || data.text.length === 0 || data.text.length > 5000) {
                send(res, 400, { error: "Invalid userId or text" });
                return;
            }
            await pushMessage(data.userId, data.text);
        }
        send(res, 200, { status: "ok" });
    } catch (error) {
        console.error(`Failed to process ${req.url}:`, error);
        send(res, 500, { error: "Request failed" });
    }
});

if (require.main === module) {
    server.listen(8080, "127.0.0.1", () => {
        console.log("Test server listening at http://localhost:8080");
    });
}

module.exports = { server };
