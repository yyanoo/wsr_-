// LINE Login（OAuth 2.1 / OpenID Connect）流程：
//   1. 使用者開啟 /login?email=... → 記下 email，導向 LINE 授權頁（同時提示加好友）
//   2. 使用者在 LINE 同意授權 → LINE 帶著 code 導回 /login/callback
//   3. 伺服器用 code 換 token，請 LINE 驗證 id_token 取得 userId，
//      再查詢使用者是否已加官方帳號好友
const { randomBytes, timingSafeEqual } = require("node:crypto");

const authorizeUrl = "https://access.line.me/oauth2/v2.1/authorize";
const tokenUrl = "https://api.line.me/oauth2/v2.1/token";
const verifyUrl = "https://api.line.me/oauth2/v2.1/verify";
const friendshipUrl = "https://api.line.me/friendship/v1/status";

// 暫存 state、nonce 與 email 的 cookie，只在 /login 路徑下有效，10 分鐘後過期
const cookieName = "line_login";
const cookieAttributes = "Path=/login; HttpOnly; Secure; SameSite=Lax";
const randomPattern = /^[0-9a-f]{64}$/;
// 簡單的 email 格式檢查（不保證信箱真的存在）
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isValidEmail(email) {
    return typeof email === "string" && email.length <= 254 && emailPattern.test(email);
}

// 登入流程中可預期的錯誤（使用者取消、state 不符等），會顯示給使用者看
class LoginError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

// 從環境變數讀取 LINE Login channel 設定；缺任何一個就回傳 null
function getConfig() {
    const channelId = process.env.LINE_LOGIN_CHANNEL_ID;
    const channelSecret = process.env.LINE_LOGIN_CHANNEL_SECRET;
    const callbackUrl = process.env.LINE_LOGIN_CALLBACK_URL;
    if (!channelId || !channelSecret || !callbackUrl) return null;
    return { channelId, channelSecret, callbackUrl };
}

// 防止使用者名稱等內容被當成 HTML 執行（XSS）
function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, c => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[c]);
}

// 回傳簡單的 HTML 頁面；同時清除登入用的 cookie
// link 為選填：{ href, text }，會顯示成按鈕
function sendHtml(res, status, title, message, link) {
    const button = link
        ? `<p><a href="${escapeHtml(link.href)}" style="display: inline-block; padding: 0.8em 1.6em; background: #06c755; color: #fff; border-radius: 6px; text-decoration: none;">${escapeHtml(link.text)}</a></p>`
        : "";
    res.writeHead(status, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Set-Cookie": `${cookieName}=; Max-Age=0; ${cookieAttributes}`
    });
    res.end(`<!DOCTYPE html>
<html lang="zh-Hant">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title></head>
<body style="font-family: sans-serif; text-align: center; padding: 3em 1em;">
<h1>${escapeHtml(title)}</h1>
<p>${escapeHtml(message)}</p>
${button}
</body>
</html>`);
}

// 從 Cookie 標頭取出指定名稱的值
function readCookie(req, name) {
    const header = req.headers.cookie || "";
    for (const part of header.split(";")) {
        const index = part.indexOf("=");
        if (index !== -1 && part.slice(0, index).trim() === name) {
            return part.slice(index + 1).trim();
        }
    }
    return null;
}

// 第 1 步：檢查 email，產生 state（防 CSRF）與 nonce（防重放），
// 連同 email 存進 cookie，再導向 LINE 授權頁
function startLogin(res, url) {
    const config = getConfig();
    if (!config) {
        console.error("LINE Login is not configured");
        sendHtml(res, 503, "無法登入", "伺服器尚未設定 LINE Login。");
        return;
    }
    const email = (url.searchParams.get("email") || "").trim();
    if (!isValidEmail(email)) {
        sendHtml(res, 400, "無法登入", "連結缺少 email 或 email 格式不正確。");
        return;
    }
    const state = randomBytes(32).toString("hex");
    const nonce = randomBytes(32).toString("hex");
    const params = new URLSearchParams({
        response_type: "code",
        client_id: config.channelId,
        redirect_uri: config.callbackUrl,
        state,
        scope: "openid profile",
        nonce,
        // 登入時提示加官方帳號好友；預設 aggressive（登入後直接跳出加好友畫面）
        bot_prompt: process.env.LINE_LOGIN_BOT_PROMPT || "aggressive"
    });
    // cookie 內容：state.nonce.email（email 用 base64url 編碼，避免特殊字元）
    const encodedEmail = Buffer.from(email).toString("base64url");
    res.writeHead(302, {
        Location: `${authorizeUrl}?${params}`,
        "Cache-Control": "no-store",
        "Set-Cookie": `${cookieName}=${state}.${nonce}.${encodedEmail}; Max-Age=600; ${cookieAttributes}`
    });
    res.end();
}

// 呼叫 LINE API（表單格式），失敗時丟出錯誤
async function postForm(url, fields) {
    const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams(fields),
        signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) {
        throw new Error(`${url} returned HTTP ${response.status}`);
    }
    return response.json();
}

// 用使用者的 access token 查詢是否已加官方帳號好友
// （LINE Login channel 必須在 LINE Developers 連結該官方帳號）
async function isFriend(accessToken) {
    const response = await fetch(friendshipUrl, {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) {
        throw new Error(`${friendshipUrl} returned HTTP ${response.status}`);
    }
    const result = await response.json();
    return result.friendFlag === true;
}

// 第 2、3 步：檢查 LINE 導回來的參數，換取並驗證 id_token，查詢好友狀態
// 回傳 { userId, name, email, isFriend }
async function completeLogin(req, url, userIdPattern) {
    const config = getConfig();
    if (!config) {
        console.error("LINE Login is not configured");
        throw new LoginError(503, "伺服器尚未設定 LINE Login。");
    }
    // 使用者在 LINE 授權頁按了取消，或授權失敗
    if (url.searchParams.has("error")) {
        throw new LoginError(400, "登入已取消。");
    }

    // 比對 cookie 裡的 state 與網址上的 state，確認是同一個瀏覽器發起的登入
    const [state, nonce, encodedEmail] = (readCookie(req, cookieName) || "").split(".");
    const returnedState = url.searchParams.get("state") || "";
    if (!randomPattern.test(state || "") || !randomPattern.test(nonce || "") ||
        !randomPattern.test(returnedState) ||
        !timingSafeEqual(Buffer.from(state), Buffer.from(returnedState))) {
        throw new LoginError(400, "登入逾時或連結無效，請重新登入。");
    }
    // 取回第 1 步記下的 email
    const email = Buffer.from(encodedEmail || "", "base64url").toString("utf8");
    if (!isValidEmail(email)) {
        throw new LoginError(400, "登入逾時或連結無效，請重新登入。");
    }
    const code = url.searchParams.get("code");
    if (!code) {
        throw new LoginError(400, "缺少授權碼，請重新登入。");
    }

    // 用授權碼向 LINE 換取 token
    const token = await postForm(tokenUrl, {
        grant_type: "authorization_code",
        code,
        redirect_uri: config.callbackUrl,
        client_id: config.channelId,
        client_secret: config.channelSecret
    });
    if (typeof token.id_token !== "string" || typeof token.access_token !== "string") {
        throw new Error("LINE token response has no id_token or access_token");
    }

    // 請 LINE 驗證 id_token（簽章、效期、發給哪個 channel、nonce 是否相符）
    const claims = await postForm(verifyUrl, {
        id_token: token.id_token,
        client_id: config.channelId,
        nonce
    });
    if (typeof claims.sub !== "string" || !userIdPattern.test(claims.sub)) {
        throw new Error("LINE id_token has no valid user ID");
    }
    return {
        userId: claims.sub,
        name: typeof claims.name === "string" ? claims.name : "",
        email,
        isFriend: await isFriend(token.access_token)
    };
}

module.exports = { LoginError, completeLogin, sendHtml, startLogin };
