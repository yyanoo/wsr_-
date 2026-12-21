const { timingSafeEqual } = require("node:crypto");
const { existsSync, readFileSync, renameSync, writeFileSync } = require("node:fs");
const { createServer } = require("node:http");
const { join, resolve } = require("node:path");
const {
    buildReply,
    createMessage,
    replyToMessage,
    sendWebhookMessage,
    spacePattern,
    normalizeEvent,
    toResponse,
    verifyChatRequest,
} = require("./google_chat");

// 存放 Chat app 已加入的空間名稱（spaces/...），供主動推播使用
const spacesFile = join(process.cwd(), "spaces.json");
// 請求內容上限 1 MB，避免過大的請求塞爆記憶體
const maxBodySize = 1024 * 1024;
// 文字訊息長度上限（Google Chat 單則訊息上限約 32 KB，這裡保守設定）
const maxTextLength = 4000;
// Chat app 設定頁填的端點路徑，預設 /webhook
const webhookPath = () => process.env.WEBHOOK_PATH || "/webhook";

// 回傳 JSON 格式的回應
function send(res, status, body) {
    res.writeHead(status, { "Content-Type": "application/json; charset=UTF-8" });
    res.end(JSON.stringify(body));
}

// 以固定時間比對字串，防止時序攻擊（timing attack）猜出金鑰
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

function isValidText(text) {
    return typeof text === "string" && text.length > 0 && text.length <= maxTextLength;
}

// 新增或移除 spaces.json 中的空間名稱
function updateSpaces(space, add) {
    let spaces;
    try {
        spaces = JSON.parse(readFileSync(spacesFile, "utf8"));
    } catch (error) {
        if (error.code !== "ENOENT") throw error;
        spaces = [];
    }
    // 確認檔案內容格式正確，避免覆寫掉壞掉或被改過的檔案
    if (!Array.isArray(spaces) || !spaces.every(name => typeof name === "string" && spacePattern.test(name))) {
        throw new Error("spaces.json must contain an array of Google Chat space names");
    }
    if (spaces.includes(space) === add) return;

    const updated = add ? [...spaces, space] : spaces.filter(name => name !== space);
    // 先寫暫存檔再改名，確保寫到一半當掉也不會弄壞原檔
    const temporaryFile = `${spacesFile}.${process.pid}.tmp`;
    writeFileSync(temporaryFile, JSON.stringify(updated, null, 2) + "\n", { mode: 0o600 });
    renameSync(temporaryFile, spacesFile);
}

// 處理 Google Chat 互動事件，回傳要同步回覆的訊息
function handleEvent(event) {
    const space = event.space && event.space.name;
    const hasSpace = typeof space === "string" && spacePattern.test(space);

    switch (event.type) {
        case "ADDED_TO_SPACE":
            if (hasSpace) updateSpaces(space, true);
            return { text: "感謝加入！直接傳訊息給我，我會回覆你說的內容。" };
        case "REMOVED_FROM_SPACE":
            // 已被移出空間，回覆不會被送出
            if (hasSpace) updateSpaces(space, false);
            return {};
        case "MESSAGE": {
            // 讓「程式上線前就已加入」的空間也能被記錄
            if (hasSpace) updateSpaces(space, true);
            // 有服務帳戶：先回應 Google，再用 Chat API 回覆（處理時間不受 30 秒限制）
            if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
                replyToMessage(event).catch(error => console.error("Failed to reply to message:", error));
                return {};
            }
            // 沒有服務帳戶：直接在回應中同步回覆
            const message = event.message || {};
            // argumentText 是去掉 @提及 之後的文字
            const text = (message.argumentText ?? message.text ?? "").trim();
            return { text: text ? buildReply(text, event.user) : "請輸入文字訊息。" };
        }
        default:
            // CARD_CLICKED 等其他事件目前不處理
            return {};
    }
}

// 路由：
//   GET  /         健康檢查
//   POST /webhook  （路徑可用 WEBHOOK_PATH 改）接收 Google Chat 互動事件（驗證 Google 簽發的 Bearer JWT）
//   POST /push     主動推播訊息（用 PUSH_API_KEY 驗證 Bearer token）
//                  body 有 space → 用 Chat API（服務帳戶）傳到該空間
//                  body 沒有 space → 用 GOOGLE_CHAT_WEBHOOK_URL 的 incoming webhook
const server = createServer(async (req, res) => {
    if (req.method === "GET" && req.url === "/") {
        send(res, 200, { status: "ok" });
        return;
    }
    if (req.method !== "POST" || (req.url !== webhookPath() && req.url !== "/push")) {
        send(res, 404, { error: "Not found" });
        return;
    }

    try {
        if (req.url === webhookPath()) {
            const audience = process.env.GOOGLE_CHAT_AUDIENCE;
            if (!audience) {
                console.error("GOOGLE_CHAT_AUDIENCE is not configured");
                send(res, 503, { error: "Server is not configured" });
                return;
            }
            if (!(await verifyChatRequest(req.headers.authorization, audience, process.env.GOOGLE_CHAT_SERVICE_ACCOUNT || undefined))) {
                send(res, 401, { error: "Unauthorized" });
                return;
            }
        } else {
            const key = process.env.PUSH_API_KEY;
            if (!key) {
                console.error("PUSH_API_KEY is not configured");
                send(res, 503, { error: "Server is not configured" });
                return;
            }
            if (!matches(req.headers.authorization, `Bearer ${key}`)) {
                send(res, 401, { error: "Unauthorized" });
                return;
            }
        }

        const body = await readBody(req);
        if (body === null) {
            send(res, 413, { error: "Request too large" });
            return;
        }
        let data;
        try {
            data = JSON.parse(body.toString("utf8"));
        } catch {
            send(res, 400, { error: "Invalid JSON" });
            return;
        }
        if (!data || typeof data !== "object") {
            send(res, 400, { error: "Invalid request body" });
            return;
        }

        if (req.url === webhookPath()) {
            send(res, 200, toResponse(data, handleEvent(normalizeEvent(data))));
            return;
        }

        if (!isValidText(data.text)) {
            send(res, 400, { error: "Invalid text" });
            return;
        }
        if (data.space !== undefined) {
            if (typeof data.space !== "string" || !spacePattern.test(data.space)) {
                send(res, 400, { error: "Invalid space" });
                return;
            }
            const message = await createMessage(data.space, data.text);
            send(res, 200, { status: "ok", name: message.name });
            return;
        }
        const webhookUrl = process.env.GOOGLE_CHAT_WEBHOOK_URL;
        if (!webhookUrl) {
            send(res, 400, { error: "space is required when GOOGLE_CHAT_WEBHOOK_URL is not configured" });
            return;
        }
        const message = await sendWebhookMessage(webhookUrl, data.text);
        send(res, 200, { status: "ok", name: message.name });
    } catch (error) {
        console.error(`Failed to process ${req.url}:`, error);
        send(res, 500, { error: "Request failed" });
    }
});

if (require.main === module) {
    // 讀取同資料夾的 .env；已在終端機設定的環境變數優先
    const envFile = join(__dirname, ".env");
    if (existsSync(envFile)) process.loadEnvFile(envFile);
    const credentials = process.env.GOOGLE_APPLICATION_CREDENTIALS;
    if (credentials) {
        const keyFile = resolve(__dirname, credentials);
        if (existsSync(keyFile)) {
            process.env.GOOGLE_APPLICATION_CREDENTIALS = keyFile;
        } else {
            console.warn(`Service account key not found: ${keyFile}; replying synchronously instead`);
            delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
        }
    }

    const port = Number(process.env.PORT) || 8080;
    server.listen(port, "127.0.0.1", () => {
        console.log(`Test server listening at http://localhost:${port}${webhookPath()}`);
    });
}

module.exports = { server };
