const assert = require("node:assert/strict");
const { createHmac } = require("node:crypto");
const { mkdtempSync, readFileSync, rmdirSync, unlinkSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { after, before, test } = require("node:test");

const originalDirectory = process.cwd();
const directory = mkdtempSync(join(tmpdir(), "line-test-"));
process.chdir(directory);
const { server } = require("./test_server");
process.chdir(originalDirectory);

const realFetch = global.fetch;
let baseUrl;
let pushRequest;
let pushStatus = 200;
const userId = `U${"a".repeat(32)}`;
const secret = "test-channel-secret";

before(async () => {
    process.env.LINE_CHANNEL_SECRET = secret;
    process.env.LINE_CHANNEL_ACCESS_TOKEN = "test-channel-token";
    process.env.PUSH_API_KEY = "test-push-key";
    global.fetch = async (url, options) => {
        pushRequest = { url, options };
        return { ok: pushStatus === 200, status: pushStatus };
    };
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
    await new Promise(resolve => server.close(resolve));
    global.fetch = realFetch;
    const usersFile = join(directory, "users.json");
    try {
        unlinkSync(usersFile);
    } catch (error) {
        if (error.code !== "ENOENT") throw error;
    }
    rmdirSync(directory);
});

test("webhook verifies signatures and stores each followed user once", async () => {
    const body = JSON.stringify({ events: [{ type: "follow", source: { userId } }] });
    const signature = createHmac("sha256", secret).update(body).digest("base64");
    const post = sig => realFetch(`${baseUrl}/webhook`, {
        method: "POST",
        headers: { "x-line-signature": sig },
        body
    });

    assert.equal((await post("invalid")).status, 401);
    assert.equal((await post(signature)).status, 200);
    assert.equal((await post(signature)).status, 200);
    assert.deepEqual(JSON.parse(readFileSync(join(directory, "users.json"), "utf8")), [userId]);

    const verification = '{"events":[]}';
    const verificationSignature = createHmac("sha256", secret).update(verification).digest("base64");
    assert.equal((await realFetch(`${baseUrl}/webhook`, {
        method: "POST",
        headers: { "x-line-signature": verificationSignature },
        body: verification
    })).status, 200);

    const invalidFollow = JSON.stringify({ events: [{ type: "follow", source: {} }] });
    const invalidSignature = createHmac("sha256", secret).update(invalidFollow).digest("base64");
    assert.equal((await realFetch(`${baseUrl}/webhook`, {
        method: "POST",
        headers: { "x-line-signature": invalidSignature },
        body: invalidFollow
    })).status, 400);
    assert.deepEqual(JSON.parse(readFileSync(join(directory, "users.json"), "utf8")), [userId]);
});

test("line login binds the email to the LINE user only after they add the bot", async () => {
    const loginUserId = `U${"b".repeat(32)}`;
    const email = "someone@example.com";
    process.env.LINE_LOGIN_CHANNEL_ID = "1234567890";
    process.env.LINE_LOGIN_CHANNEL_SECRET = "test-login-secret";
    process.env.LINE_LOGIN_CALLBACK_URL = "https://example.com/login/callback";
    process.env.BINDING_API_URL = "https://backend.example.com/bind";
    process.env.BINDING_API_KEY = "test-binding-key";

    // 沒帶 email 或格式錯誤：不導向 LINE
    assert.equal((await realFetch(`${baseUrl}/login`, { redirect: "manual" })).status, 400);
    assert.equal((await realFetch(`${baseUrl}/login?email=not-an-email`, { redirect: "manual" })).status, 400);

    // /login?email=... 導向 LINE 授權頁，並設定帶 state、nonce、email 的 cookie
    const startLogin = async () => {
        const start = await realFetch(`${baseUrl}/login?email=${encodeURIComponent(email)}`, { redirect: "manual" });
        assert.equal(start.status, 302);
        const location = new URL(start.headers.get("location"));
        assert.equal(location.origin + location.pathname, "https://access.line.me/oauth2/v2.1/authorize");
        assert.equal(location.searchParams.get("client_id"), "1234567890");
        assert.equal(location.searchParams.get("redirect_uri"), "https://example.com/login/callback");
        assert.equal(location.searchParams.get("bot_prompt"), "aggressive");
        const state = location.searchParams.get("state");
        const cookie = start.headers.get("set-cookie").split(";")[0];
        const nonce = cookie.split(".")[1];
        assert.equal(cookie, `line_login=${state}.${nonce}.${Buffer.from(email).toString("base64url")}`);
        return { state, nonce, cookie };
    };
    const callback = (query, cookie) =>
        realFetch(`${baseUrl}/login/callback?${query}`, { headers: cookie ? { cookie } : {} });

    // 模擬 LINE API 與後端 API
    let friendFlag = false;
    const calls = [];
    global.fetch = async (url, options = {}) => {
        calls.push({ url, options });
        let json = {};
        if (url.endsWith("/token")) json = { id_token: "fake-id-token", access_token: "fake-access-token" };
        if (url.endsWith("/verify")) json = { sub: loginUserId, name: "<小明>" };
        if (url.endsWith("/friendship/v1/status")) json = { friendFlag };
        return { ok: true, status: 200, json: async () => json };
    };
    const bindCalls = () => calls.filter(call => call.url === "https://backend.example.com/bind");

    try {
        // state 不符、沒有 cookie、使用者取消：都不能登入，也不會呼叫 LINE
        const first = await startLogin();
        assert.equal((await callback(`code=c&state=${"0".repeat(64)}`, first.cookie)).status, 400);
        assert.equal((await callback(`code=c&state=${first.state}`)).status, 400);
        assert.equal((await callback("error=access_denied", first.cookie)).status, 400);
        assert.equal(calls.length, 0);

        // 登入了但沒加好友：不送出，頁面提供重新登入的連結
        const notFriend = await callback(`code=auth-code&state=${first.state}`, first.cookie);
        assert.equal(notFriend.status, 200);
        assert.match(await notFriend.text(), /href="\/login\?email=someone%40example\.com"/);
        assert.equal(bindCalls().length, 0);
        assert.equal(calls[0].options.body.get("code"), "auth-code");
        assert.equal(calls[0].options.body.get("client_secret"), "test-login-secret");
        assert.equal(calls[1].options.body.get("nonce"), first.nonce);
        assert.equal(calls[2].options.headers.Authorization, "Bearer fake-access-token");

        // 加了好友：把 email 與 userId 送到後端 API
        friendFlag = true;
        const second = await startLogin();
        const success = await callback(`code=auth-code&state=${second.state}`, second.cookie);
        assert.equal(success.status, 200);
        const html = await success.text();
        assert.match(html, /&lt;小明&gt;/);
        assert.doesNotMatch(html, /<小明>/);
        assert.equal(bindCalls().length, 1);
        assert.equal(bindCalls()[0].options.headers.Authorization, "Bearer test-binding-key");
        assert.deepEqual(JSON.parse(bindCalls()[0].options.body), { email, userId: loginUserId });
        assert.ok(JSON.parse(readFileSync(join(directory, "users.json"), "utf8")).includes(loginUserId));
    } finally {
        global.fetch = async (url, options) => {
            pushRequest = { url, options };
            return { ok: pushStatus === 200, status: pushStatus };
        };
    }
});

test("push requires a key and forwards a valid request to LINE", async () => {
    const body = JSON.stringify({ userId, text: "test message" });
    const post = key => realFetch(`${baseUrl}/push`, {
        method: "POST",
        headers: { authorization: `Bearer ${key}` },
        body
    });

    assert.equal((await post("wrong")).status, 401);
    assert.equal(pushRequest, undefined);
    assert.equal((await realFetch(`${baseUrl}/push`, {
        method: "POST",
        headers: { authorization: "Bearer test-push-key" },
        body: "x".repeat(1024 * 1024 + 1)
    })).status, 413);
    assert.equal((await post("test-push-key")).status, 200);
    assert.equal(pushRequest.url, "https://api.line.me/v2/bot/message/push");
    assert.equal(pushRequest.options.headers.Authorization, "Bearer test-channel-token");
    assert.deepEqual(JSON.parse(pushRequest.options.body), {
        to: userId,
        messages: [{ type: "text", text: "test message" }]
    });
    pushStatus = 429;
    assert.equal((await post("test-push-key")).status, 500);
});
