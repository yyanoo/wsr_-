# Google Chat API 串接測試

不需安裝套件，使用 Node.js 18 以上版本即可。提供三種串接方式：

| 方式 | 用途 | 需要的設定 |
| --- | --- | --- |
| Incoming webhook | 單向把訊息送進某個空間（最簡單） | 空間的 webhook 網址 |
| Chat app 互動端點 `/webhook` | 使用者 @機器人 或私訊時，同步回覆 | Google Cloud 專案、Chat API 設定 |
| Chat API `spaces.messages.create` | 機器人主動傳訊息到它已加入的空間 | 服務帳戶金鑰 |

## 1. Incoming webhook（只要推播）

1. 在 Google Chat 空間名稱旁選「應用程式與整合」→「Webhook」→ 新增，複製網址。
2. 直接呼叫：

```powershell
node -e "require('./google_chat').sendWebhookMessage(process.env.GOOGLE_CHAT_WEBHOOK_URL, '測試訊息').then(console.log)"
```

webhook 網址本身就是憑證，請勿公開。

## 2. 建立 Chat app

1. 在 [Google Cloud Console](https://console.cloud.google.com/) 建立專案，啟用 **Google Chat API**。
2. 「IAM 與管理」→「服務帳戶」→ 建立服務帳戶 → 新增 JSON 金鑰，存成
   `service-account.json`（已加入 `.gitignore`）。
3. Google Chat API →「設定」：
   - 填寫應用程式名稱、頭像網址、說明。
   - 勾選「接收一對一訊息」與「加入聊天室和群組對話」。
   - 「Build this Chat app as a Workspace add-on」勾或不勾都可以，程式兩種事件格式都支援。
     勾選時請在 `.env` 設定
     `GOOGLE_CHAT_SERVICE_ACCOUNT=service-<專案編號>@gcp-sa-gsuiteaddons.iam.gserviceaccount.com`，
     否則請求會因簽發帳戶不符被拒絕（401）。
   - 連線設定選「HTTP 端點網址」，填入 `https://<你的網域>/webhook`。
   - 「驗證對象」選「HTTP 端點網址」或「專案編號」，並與下方 `GOOGLE_CHAT_AUDIENCE` 一致。
   - 「瀏覽權限」加入要測試的使用者或網域。

> Chat app 只能在 Google Workspace 帳戶中使用，一般 @gmail.com 帳戶無法安裝。

## 3. 啟動測試伺服器

設定寫在 `.env`（格式參考 `.env.example`，`.env` 已加入 `.gitignore`），填好後直接啓動：

```powershell
node .\test_server.js
```

| 變數 | 說明 |
| --- | --- |
| `PORT` | 服務 port，預設 8080 |
| `WEBHOOK_PATH` | Chat app 端點路徑，預設 `/webhook`，須與 Chat API 設定頁的網址一致 |
| `PUSH_API_KEY` | 呼叫 `/push` 的金鑰 |
| `GOOGLE_CHAT_WEBHOOK_URL` | 選填：`/push` 沒有指定 space 時改用 incoming webhook |
| `GOOGLE_CHAT_AUDIENCE` | 驗證對象：HTTP 端點網址，或專案編號（純數字） |
| `GOOGLE_CHAT_SERVICE_ACCOUNT` | 以 Workspace 外掛程式建立的 app 才需要：簽發 token 的外掛程式服務帳戶 |
| `GOOGLE_APPLICATION_CREDENTIALS` | 服務帳戶金鑰路徑，相對路徑以本資料夾為準 |

在終端機用 `$env:變數 = "..."` 設定的值會優先於 `.env`。

本機測試可另開終端機執行 `ngrok http http://localhost:8081`，把產生的網址填到 Chat app 設定。

在 Google Chat 搜尋你的 app 並傳訊息，它會回覆你說的內容。所有送到 `/webhook` 的請求都會檢查
`Authorization` 標頭中 Google 簽發的 JWT（簽章、`aud`、`iss`、到期時間），不符合就回 401。
app 被加入或收到訊息的空間會記錄在 `spaces.json`；被移出時會刪除。

## 4. 主動推播

```powershell
# 傳到 spaces.json 中的空間（Chat API + 服務帳戶）
$body = @{ space = "spaces/AAAAxxxx"; text = "測試推播" } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri "http://localhost:8081/push" `
    -Headers @{ Authorization = "Bearer $env:PUSH_API_KEY" } `
    -ContentType "application/json" -Body ([Text.Encoding]::UTF8.GetBytes($body))

# 不帶 space：改用 GOOGLE_CHAT_WEBHOOK_URL
$body = @{ text = "webhook 推播" } | ConvertTo-Json
```

Chat app 必須已經加入該空間，才能用 Chat API 傳訊息。

## 程式結構

- `google_chat.js`：串接函式
  - `sendWebhookMessage(webhookUrl, text)`：用 incoming webhook 傳訊息
  - `getAccessToken()`：用服務帳戶簽 JWT 換 access token（scope `chat.bot`，會快取）
  - `createMessage(space, text, thread?)`：呼叫 `POST /v1/{space}/messages`，可指定討論串
  - `replyToMessage(event)`：使用者私訊或 @bot 時，回覆到同一個討論串（忽略其他 bot 的訊息）
  - `buildReply(text, user)`：產生回覆內容，要改 bot 怎麼回就改這裡
  - `verifyChatRequest(authorization, audience)`：驗證 Google Chat 送來的請求
- `test_server.js`：測試伺服器（`GET /`、`POST /webhook`、`POST /push`）
- `test_server.test.js`：執行 `node --test`

這是測試伺服器，不適合直接作為正式環境使用。
