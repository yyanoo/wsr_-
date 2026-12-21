const {
  X509Certificate,
  createPublicKey,
  createSign,
  createVerify,
} = require("node:crypto");
const { readFileSync } = require("node:fs");

const chatApi = "https://chat.googleapis.com/v1";
const tokenUrl = "https://oauth2.googleapis.com/token";
const chatScope = "https://www.googleapis.com/auth/chat.bot";
// Google Chat 呼叫 Chat app 時使用的服務帳戶
const chatIssuer = "chat@system.gserviceaccount.com";
// 驗證對象為「專案編號」時，Google Chat 自行簽發 JWT，公鑰為 X.509 憑證
const chatCertsUrl = `https://www.googleapis.com/service_accounts/v1/metadata/x509/${chatIssuer}`;
// 驗證對象為「HTTP 端點網址」時，使用 Google 簽發的 ID token，公鑰為 JWK
const googleCertsUrl = "https://www.googleapis.com/oauth2/v3/certs";
const requestTimeout = 10000;
// 容許的時鐘誤差（秒）
const clockSkew = 300;
// 空間名稱格式：spaces/ + 識別碼
const spacePattern = /^spaces\/[A-Za-z0-9_-]+$/;
// 討論串名稱格式：spaces/<空間>/threads/<討論串>
const threadPattern = /^spaces\/[A-Za-z0-9_-]+\/threads\/[A-Za-z0-9_-]+$/;

let cachedToken = null;
const keyCache = new Map();

function encodeJson(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function decodeJson(part) {
  return JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
}

// 讀取 GOOGLE_APPLICATION_CREDENTIALS 指向的服務帳戶金鑰 JSON
function loadServiceAccount() {
  const path = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (!path) {
    throw new Error("GOOGLE_APPLICATION_CREDENTIALS is not configured");
  }
  const account = JSON.parse(readFileSync(path, "utf8"));
  if (!account.client_email || !account.private_key) {
    throw new Error(
      "Service account key is missing client_email or private_key",
    );
  }
  return account;
}

// 以服務帳戶簽 JWT，向 Google 換取 access token（有效 1 小時，會快取）
async function getAccessToken() {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60000) {
    return cachedToken.value;
  }

  const account = loadServiceAccount();
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${encodeJson({ alg: "RS256", typ: "JWT" })}.${encodeJson({
    iss: account.client_email,
    scope: chatScope,
    aud: tokenUrl,
    iat: now,
    exp: now + 3600,
  })}`;
  const signature = createSign("RSA-SHA256")
    .update(unsigned)
    .sign(account.private_key, "base64url");

  const response = await fetch(tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${signature}`,
    }),
    signal: AbortSignal.timeout(requestTimeout),
  });
  if (!response.ok) {
    throw new Error(`Google token API returned HTTP ${response.status}`);
  }

  const data = await response.json();
  cachedToken = {
    value: data.access_token,
    expiresAt: Date.now() + data.expires_in * 1000,
  };
  return cachedToken.value;
}

// 透過 Chat API 以 Chat app 身分傳訊息到空間（spaces.messages.create）
// 有給 thread（spaces/.../threads/...）時回覆在該討論串，找不到討論串就開新的
async function createMessage(space, text, thread) {
  if (!spacePattern.test(space)) {
    throw new Error("Invalid Google Chat space name");
  }
  const message = { text };
  let url = `${chatApi}/${space}/messages`;
  if (thread !== undefined) {
    if (
      typeof thread !== "string" ||
      !thread.startsWith(`${space}/threads/`) ||
      !threadPattern.test(thread)
    ) {
      throw new Error("Invalid Google Chat thread name");
    }
    message.thread = { name: thread };
    url += "?messageReplyOption=REPLY_MESSAGE_FALLBACK_TO_NEW_THREAD";
  }

  const token = await getAccessToken();
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json; charset=UTF-8",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(message),
    signal: AbortSignal.timeout(requestTimeout),
  });
  if (!response.ok) {
    throw new Error(`Google Chat API returned HTTP ${response.status}`);
  }
  return response.json();
}

// 依使用者傳來的文字產生回覆內容；要改 bot 的回覆邏輯就改這裡
function buildReply(text, user) {
  //   const name = (user && user.displayName) || "你";
  //   return `${name} 說：${text}`;
  return `測試`;
}

// 檢查事件是不是使用者傳給 bot 的訊息（私訊，或在空間中 @bot），
// 是的話就回覆到同一個討論串；不是就不做事並回傳 null
async function replyToMessage(event) {
  if (!event || event.type !== "MESSAGE") return null;
  const message = event.message || {};
  const space =
    (event.space && event.space.name) || (message.space && message.space.name);
  if (typeof space !== "string" || !spacePattern.test(space)) return null;
  // 不回覆其他 bot 的訊息，避免兩個 bot 互相回覆無限循環
  const sender = event.user || message.sender || {};
  if (sender.type === "BOT") return null;

  // argumentText 是去掉 @提及 之後的文字
  const text = (message.argumentText ?? message.text ?? "").trim();
  const reply = text ? buildReply(text, sender) : "請輸入文字訊息。";
  const thread = message.thread && message.thread.name;
  return createMessage(
    space,
    reply,
    typeof thread === "string" && threadPattern.test(thread)
      ? thread
      : undefined,
  );
}

// 透過空間的 incoming webhook 傳訊息（不需要服務帳戶）
async function sendWebhookMessage(webhookUrl, text) {
  const url = new URL(webhookUrl);
  if (url.protocol !== "https:" || url.hostname !== "chat.googleapis.com") {
    throw new Error("Invalid Google Chat webhook URL");
  }

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=UTF-8" },
    body: JSON.stringify({ text }),
    signal: AbortSignal.timeout(requestTimeout),
  });
  if (!response.ok) {
    throw new Error(`Google Chat webhook returned HTTP ${response.status}`);
  }
  return response.json();
}

// 取得簽章公鑰，依 Cache-Control 的 max-age 快取
async function fetchKeys(url) {
  const cached = keyCache.get(url);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.keys;
  }

  const response = await fetch(url, {
    signal: AbortSignal.timeout(requestTimeout),
  });
  if (!response.ok) {
    throw new Error(`Google certs endpoint returned HTTP ${response.status}`);
  }

  const body = await response.json();
  const keys = new Map();
  if (Array.isArray(body.keys)) {
    for (const jwk of body.keys) {
      keys.set(jwk.kid, createPublicKey({ key: jwk, format: "jwk" }));
    }
  } else {
    for (const [kid, pem] of Object.entries(body)) {
      keys.set(kid, new X509Certificate(pem).publicKey);
    }
  }

  const maxAge = /max-age=(\d+)/.exec(
    response.headers.get("cache-control") ?? "",
  );
  keyCache.set(url, {
    keys,
    expiresAt: Date.now() + (maxAge ? Number(maxAge[1]) : 3600) * 1000,
  });
  return keys;
}

// 驗證 Google Chat 送到 Chat app 端點的 Authorization: Bearer <JWT>
// audience 為純數字時視為專案編號，否則視為 HTTP 端點網址
// serviceAccount：簽發 token 的帳戶。一般 Chat app 是 chat@system.gserviceaccount.com；
// 以 Workspace 外掛程式建立的 app 是 service-<專案編號>@gcp-sa-gsuiteaddons.iam.gserviceaccount.com
async function verifyChatRequest(
  authorization,
  audience,
  serviceAccount = chatIssuer,
) {
  const reason = await checkChatRequest(
    authorization,
    audience,
    serviceAccount,
  );
  if (reason) console.warn(`Google Chat request rejected: ${reason}`);
  return reason === null;
}

// 檢查請求；通過回傳 null，否則回傳拒絕原因（只含 aud、iss 等非機密欄位）
async function checkChatRequest(authorization, audience, serviceAccount) {
  if (!audience) return "GOOGLE_CHAT_AUDIENCE is not configured";
  const match = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(authorization ?? "");
  if (!match) return "missing or malformed Authorization header";

  const [encodedHeader, encodedClaims, signature] = match[1].split(".");
  let header;
  let claims;
  try {
    header = decodeJson(encodedHeader);
    claims = decodeJson(encodedClaims);
  } catch {
    return "token is not valid JSON";
  }
  const seen = `(token aud=${claims.aud}, iss=${claims.iss}; expected aud=${audience})`;
  if (header.alg !== "RS256") return `unsupported alg ${header.alg}`;

  const byProjectNumber = /^\d+$/.test(audience);
  const keys = await fetchKeys(byProjectNumber ? chatCertsUrl : googleCertsUrl);
  const key = keys.get(header.kid);
  if (!key) return `signing key not found; audience type mismatch? ${seen}`;

  const valid = createVerify("RSA-SHA256")
    .update(`${encodedHeader}.${encodedClaims}`)
    .verify(key, signature, "base64url");
  if (!valid) return "invalid signature";

  const now = Date.now() / 1000;
  if (typeof claims.exp !== "number" || claims.exp + clockSkew < now)
    return "token expired";
  if (typeof claims.iat !== "number" || claims.iat - clockSkew > now)
    return "token issued in the future";
  if (claims.aud !== audience) return `audience mismatch ${seen}`;

  if (byProjectNumber) {
    return claims.iss === chatIssuer ? null : `unexpected issuer ${seen}`;
  }
  if (
    claims.iss !== "https://accounts.google.com" &&
    claims.iss !== "accounts.google.com"
  ) {
    return `unexpected issuer ${seen}`;
  }
  if (claims.email !== serviceAccount || claims.email_verified !== true) {
    return `unexpected token email ${claims.email}; expected ${serviceAccount} (set GOOGLE_CHAT_SERVICE_ACCOUNT)`;
  }
  return null;
}

// 把 Workspace 外掛程式格式的事件（{ chat: { messagePayload, ... } }）
// 轉成一般 Chat app 的格式（{ type, space, user, message }）；一般格式原樣回傳
function normalizeEvent(event) {
  const chat = event && event.chat;
  if (!chat || typeof chat !== "object") return event;
  const user = chat.user;
  if (chat.messagePayload) {
    const { space, message } = chat.messagePayload;
    return { type: "MESSAGE", space, user, message };
  }
  if (chat.addedToSpacePayload)
    return {
      type: "ADDED_TO_SPACE",
      space: chat.addedToSpacePayload.space,
      user,
    };
  if (chat.removedFromSpacePayload)
    return {
      type: "REMOVED_FROM_SPACE",
      space: chat.removedFromSpacePayload.space,
      user,
    };
  return { type: "UNKNOWN", user };
}

// 外掛程式格式的事件要把回覆包在 hostAppDataAction 裡
function toResponse(event, reply) {
  const isAddOn = Boolean(event && event.chat);
  if (!isAddOn || !reply.text) return reply;
  return {
    hostAppDataAction: {
      chatDataAction: { createMessageAction: { message: reply } },
    },
  };
}

module.exports = {
  normalizeEvent,
  toResponse,
  buildReply,
  createMessage,
  replyToMessage,
  getAccessToken,
  sendWebhookMessage,
  spacePattern,
  verifyChatRequest,
};
