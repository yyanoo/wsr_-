# WSR Deck Builder

Weiß Schwarz Rose 牌組工具，提供卡牌搜尋、牌組編輯和 DeckLog 發佈。卡牌資料由爬蟲取得，前端使用 Vue 3、Pinia 和 Bootstrap 5。

## 開始使用

需要 Node.js 和 npm（爬蟲要求 Node.js 20 以上）。

```bash
cd web
npm install
npm run dev
```

開啟終端機顯示的網址（預設為 `http://localhost:5173`）。正式建置使用 `npm run build`，輸出至 `web/dist/`。

## 部署到 GitHub Pages

在 GitHub 儲存庫的 **Settings → Pages → Build and deployment** 將來源設為 **GitHub Actions**。推送到 `main` 後會自動測試、建置並部署；也可在 Actions 頁面手動執行部署工作流程。

網站網址為 `https://yyanoo.github.io/wsr_-/`。GitHub Pages 僅提供靜態檔案，DeckLog 發佈另需設定代理，詳見[前端說明](web/README.md)。

## 功能

- 可在導覽列切換淺色／深色模式，選擇會儲存在瀏覽器。
- 依作品瀏覽卡池，並依卡名、種類、顏色、等級等條件篩選。
- 點擊卡片加入牌組，在右下角開啟牌組抽屜查看清單、統計和規則檢查。
- 展開「稀有度／卡圖版本」切換各版本張數，不改變該卡總數。例如 RR 2 張時，SP 按「＋」會變成 RR 1 張、SP 1 張。基本版本用完時會從其他版本轉換；「－」切回基本版本。
- 在瀏覽器儲存牌組，或複製牌組代碼、分享連結與文字清單。
- 發佈到 DeckLog，各卡圖版本以所選卡號及張數送出。

## 其他資訊

- [前端開發與 DeckLog 設定](web/README.md)
- [卡牌爬蟲與資料更新](scraper/README.md)
- [DeckLog 發佈 API 文件](001.md)
- [Git Commit 規則](COMMIT_CONVENTION.md)

牌組規則目前為暫定值，請對照官方規則書。DeckLog 發佈需要代理；靜態部署時須另外設定，詳見前端說明。
