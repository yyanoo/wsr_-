const assert = require("node:assert/strict");
const { createSign, generateKeyPairSync } = require("node:crypto");
const { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { after, before, beforeEach, test } = require("node:test");

const originalDirectory = process.cwd();
const directory = mkdtempSync(join(tmpdir(), "google-chat-test-"));
process.chdir(directory);
const { server } = require("./test_server");
const { replyToMessage } = require("./google_chat");
process.chdir(originalDirectory);

const spacesFile = join(directory, "spaces.json");
const audience = "https://example.test/webhook";
const webhookUrl = "https://chat.googleapis.com/v1/spaces/HOOK/messages?key=k&token=t";
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const privatePem = privateKey.export({ type: "pkcs8", format: "pem" });

const realFetch = global.fetch;
let baseUrl;
let requests;
// 第一次換 token 的請求（之後 token 會被快取）
let tokenRequest;

function base64url(value) {
    return Buffer.from(JSON.stringify(value)).toString("base64url");
}

// 模擬 Google 簽發給 Chat app 的 ID token
function signToken(overrides = {}) {
    const now = Math.floor(Date.now() / 1000);
    const unsigned = `${base64url({ alg: "RS256", kid: "test-key", typ: "JWT" })}.${base64url({
        iss: "https://accounts.google.com",
        aud: audience,
        email: "chat@system.gserviceaccount.com",
        email_verified: true,
        iat: now,
        exp: now + 3600,
        ...overrides,
    })}`;
    return `${unsigned}.${createSign("RSA-SHA256").update(unsigned).sign(privateKey, "base64url")}`;
}

function jsonResponse(body, status = 200) {
    return {
        ok: status === 200,
        status,
        headers: new Headers({ "cache-control": "max-age=3600" }),
        json: async () => body,
    };
}

function post(path, body, authorization) {
    const headers = { "Content-Type": "application/json" };
    if (authorization) headers.Authorization = authorization;
    return realFetch(`${baseUrl}${path}`, { method: "POST", headers, body: JSON.stringify(body) });
}

before(async () => {
    const keyFile = join(directory, "service-account.json");
    writeFileSync(keyFile, JSON.stringify({ client_email: "bot@test.iam.gserviceaccount.com", private_key: privatePem }));
    process.env.GOOGLE_APPLICATION_CREDENTIALS = keyFile;
    process.env.GOOGLE_CHAT_AUDIENCE = audience;
    process.env.PUSH_API_KEY = "test-push-key";
    process.env.GOOGLE_CHAT_WEBHOOK_URL = webhookUrl;

    global.fetch = async (url, options = {}) => {
        const href = String(url);
        requests.push({ url: href, options });
        if (href === "https://www.googleapis.com/oauth2/v3/certs") {
            return jsonResponse({ keys: [{ ...publicKey.export({ format: "jwk" }), kid: "test-key", alg: "RS256" }] });
        }
        if (href === "https://oauth2.googleapis.com/token") {
            tokenRequest ??= { url: href, options };
            return jsonResponse({ access_token: "test-access-token", expires_in: 3600 });
        }
        if (href.startsWith("https://chat.googleapis.com/")) {
            return jsonResponse({ name: "spaces/X/messages/1" });
        }
        throw new Error(`Unexpected fetch: ${href}`);
    };
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

beforeEach(() => {
    requests = [];
});

after(async () => {
    global.fetch = realFetch;
    await new Promise(resolve => server.close(resolve));
    rmSync(directory, { recursive: true, force: true });
});

test("health check", async () => {
    const response = await realFetch(`${baseUrl}/`);
    assert.equal(response.status, 200);
});

test("webhook rejects missing or invalid tokens", async () => {
    const event = { type: "MESSAGE", message: { text: "hi" } };
    assert.equal((await post("/webhook", event)).status, 401);
    assert.equal((await post("/webhook", event, `Bearer ${signToken({ aud: "other" })}`)).status, 401);
    assert.equal((await post("/webhook", event, `Bearer ${signToken({ exp: 1000 })}`)).status, 401);
    assert.equal((await post("/webhook", event, `Bearer ${signToken({ email: "x@example.com" })}`)).status, 401);
    const tampered = signToken().replace(/\.[^.]+\./, `.${base64url({ aud: audience })}.`);
    assert.equal((await post("/webhook", event, `Bearer ${tampered}`)).status, 401);
});

const messageEvent = {
    type: "MESSAGE",
    space: { name: "spaces/AAA" },
    user: { displayName: "小明", type: "HUMAN" },
    message: { text: "@bot 你好", argumentText: " 你好", thread: { name: "spaces/AAA/threads/T1" } },
};

test("webhook replies synchronously without a service account", async () => {
    const credentials = process.env.GOOGLE_APPLICATION_CREDENTIALS;
    delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
    try {
        const response = await post("/webhook", messageEvent, `Bearer ${signToken()}`);
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), { text: "小明 說：你好" });
        assert.deepEqual(JSON.parse(readFileSync(spacesFile, "utf8")), ["spaces/AAA"]);
    } finally {
        process.env.GOOGLE_APPLICATION_CREDENTIALS = credentials;
    }
});

test("webhook replies in the thread through the Chat API with a service account", async () => {
    const response = await post("/webhook", messageEvent, `Bearer ${signToken()}`);
    assert.deepEqual(await response.json(), {});
    // 回覆在回應之後才送出，等它完成
    for (let i = 0; i < 50 && !requests.some(r => r.url.includes("/messages")); i++) {
        await new Promise(resolve => setTimeout(resolve, 10));
    }
    const chatRequest = requests.find(r => r.url.includes("/messages"));
    assert.equal(
        chatRequest.url,
        "https://chat.googleapis.com/v1/spaces/AAA/messages?messageReplyOption=REPLY_MESSAGE_FALLBACK_TO_NEW_THREAD",
    );
    assert.deepEqual(JSON.parse(chatRequest.options.body), {
        text: "小明 說：你好",
        thread: { name: "spaces/AAA/threads/T1" },
    });
});

test("webhook accepts Workspace add-on tokens and events", async () => {
    const addOnAccount = "service-123@gcp-sa-gsuiteaddons.iam.gserviceaccount.com";
    const credentials = process.env.GOOGLE_APPLICATION_CREDENTIALS;
    delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
    const event = { chat: { user: messageEvent.user, messagePayload: { space: messageEvent.space, message: messageEvent.message } } };
    try {
        // 沒設定 GOOGLE_CHAT_SERVICE_ACCOUNT 時，外掛程式的 token 會被拒絕
        assert.equal((await post("/webhook", event, `Bearer ${signToken({ email: addOnAccount })}`)).status, 401);

        process.env.GOOGLE_CHAT_SERVICE_ACCOUNT = addOnAccount;
        const response = await post("/webhook", event, `Bearer ${signToken({ email: addOnAccount })}`);
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), {
            hostAppDataAction: { chatDataAction: { createMessageAction: { message: { text: "小明 說：你好" } } } },
        });
    } finally {
        delete process.env.GOOGLE_CHAT_SERVICE_ACCOUNT;
        process.env.GOOGLE_APPLICATION_CREDENTIALS = credentials;
    }
});

test("replyToMessage ignores non-messages and bot senders", async () => {
    assert.equal(await replyToMessage({ type: "ADDED_TO_SPACE", space: { name: "spaces/AAA" } }), null);
    assert.equal(await replyToMessage({ ...messageEvent, user: { type: "BOT" } }), null);
    assert.equal(await replyToMessage({ ...messageEvent, space: { name: "bad" } }), null);
    assert.equal(requests.length, 0);
});

test("webhook adds and removes spaces", async () => {
    const token = `Bearer ${signToken()}`;
    await post("/webhook", { type: "ADDED_TO_SPACE", space: { name: "spaces/BBB" } }, token);
    await post("/webhook", { type: "ADDED_TO_SPACE", space: { name: "spaces/BBB" } }, token);
    assert.deepEqual(JSON.parse(readFileSync(spacesFile, "utf8")), ["spaces/AAA", "spaces/BBB"]);
    const response = await post("/webhook", { type: "REMOVED_FROM_SPACE", space: { name: "spaces/BBB" } }, token);
    assert.deepEqual(await response.json(), {});
    assert.deepEqual(JSON.parse(readFileSync(spacesFile, "utf8")), ["spaces/AAA"]);
});

test("push requires the API key", async () => {
    assert.equal((await post("/push", { text: "hi" })).status, 401);
    assert.equal((await post("/push", { text: "hi" }, "Bearer wrong")).status, 401);
});

test("push validates input", async () => {
    const auth = "Bearer test-push-key";
    assert.equal((await post("/push", { text: "" }, auth)).status, 400);
    assert.equal((await post("/push", { space: "spaces/../x", text: "hi" }, auth)).status, 400);
    assert.equal(requests.length, 0);
});

test("push to a space uses the Chat API with a service account token", async () => {
    const response = await post("/push", { space: "spaces/AAA", text: "測試" }, "Bearer test-push-key");
    assert.equal(response.status, 200);

    const assertion = new URLSearchParams(String(tokenRequest.options.body)).get("assertion");
    const claims = JSON.parse(Buffer.from(assertion.split(".")[1], "base64url").toString());
    assert.equal(claims.iss, "bot@test.iam.gserviceaccount.com");
    assert.equal(claims.scope, "https://www.googleapis.com/auth/chat.bot");

    const chatRequest = requests.find(r => r.url === "https://chat.googleapis.com/v1/spaces/AAA/messages");
    assert.equal(chatRequest.options.headers.Authorization, "Bearer test-access-token");
    assert.deepEqual(JSON.parse(chatRequest.options.body), { text: "測試" });
});

test("push without a space uses the incoming webhook", async () => {
    const response = await post("/push", { text: "webhook 測試" }, "Bearer test-push-key");
    assert.equal(response.status, 200);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, webhookUrl);
    assert.deepEqual(JSON.parse(requests[0].options.body), { text: "webhook 測試" });
    assert.ok(!existsSync(join(directory, "spaces.json.tmp")));
});
