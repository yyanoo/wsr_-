# LINE webhook 測試

使用 Node.js 18 以上版本，在此資料夾啟動 PowerShell：

```powershell
$env:LINE_CHANNEL_SECRET = "LINE Developers 的 Channel secret"
$env:LINE_CHANNEL_ACCESS_TOKEN = "LINE Messaging API 的 Channel access token"
$env:PUSH_API_KEY = node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
node .\test_server.js
```

如果 ngrok 尚未啟動，另開終端機執行：

```powershell
ngrok http http://localhost:8080 --url https://reforest-scuttle-gently.ngrok-free.dev
node .\test_server.js
```

在 LINE Developers 設定 webhook URL 為
`https://reforest-scuttle-gently.ngrok-free.dev/webhook`，並啟用 webhook。
通過簽章驗證的 follow 事件會把 userId 存入執行目錄下的 `users.json`；
重複的 ID 不會重複儲存。請妥善保管這個檔案，避免公開。
已加好友的使用者須重新觸發 follow 事件，才會被存入此檔。

從設定好 `PUSH_API_KEY` 的 PowerShell 測試推播（使用 LINE Developers
的 Your user ID 或 `users.json` 中的 userId）：

```powershell
$body = @{ userId = "U加上32位識別碼"; text = "測試推播" } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri "https://reforest-scuttle-gently.ngrok-free.dev/push" `
    -Headers @{ Authorization = "Bearer $env:PUSH_API_KEY" } `
    -ContentType "application/json" -Body ([Text.Encoding]::UTF8.GetBytes($body))
```

推播會使用 LINE 訊息額度。測試金鑰每次重新設定都會改變，不要公開金鑰。
這是測試伺服器，不適合直接作為正式環境使用。
