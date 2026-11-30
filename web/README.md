# WSR Deck Builder（前端）

Vue 3 + Pinia + Vue Router + Bootstrap 5，資料以原生 `fetch` 讀取 `public/data/` 內的爬蟲輸出。

## 開發

```bash
cd web
npm install
npm run dev       # http://localhost:5173
npm run build     # 輸出 dist/，可直接放到 GitHub Pages 等靜態空間（base: './'、hash 路由）
```

## 結構

```
src/
├─ api/http.js          fetchJson()：原生 fetch + 錯誤處理 + 請求快取
├─ api/cards.js         getIndex()、getWorkCards()
├─ stores/cards.js      作品清單、卡池（依 OS 按需載入）、cardMap（含異畫卡號）
├─ stores/filters.js    關鍵字 / 種類 / 顏色 / 等級 / 費用 / 觸發 / 特徵 / 排序
├─ stores/deck.js       目前牌組、規則檢查、統計、儲存（localStorage）、匯入匯出
├─ stores/ui.js         Toast 訊息
├─ utils/deckRules.js   組牌規則（暫定，集中在 RULES 可調整）
├─ utils/deckCode.js    牌組代碼（base64url）、文字清單
├─ views/DeckBuilder.vue  組牌畫面
├─ views/DeckList.vue     我的牌組、匯入代碼
└─ components/          FilterPanel、CardGrid、CardItem、CardModal、DeckPanel、DeckStats
```

## 功能

- 導覽列可切換淺色／深色模式，選擇會儲存在瀏覽器；預設為淺色。
- 輸入作品編號（例如 `01`）篩選 OS 作品選單；完整編號符合時自動切換作品，也可使用選單選擇。卡池左鍵加入、右鍵移除、ⓘ 開啟卡片詳細。
- 篩選：關鍵字（卡名 / 讀音 / 卡號 / 能力文字 / 特徵）、種類、顏色、等級、費用、觸發、特徵；排序
- 牌組：點擊右下角按鈕開啟牌組抽屜；依等級 / 高潮分組、張數進度、加入時即時阻擋（50 張、同名 4 張、高潮 8 張）
- 空牌組不指定作品；加入第一張卡時依該卡設定作品，清空或移除最後一張卡後可重新設定。
- 牌組抽屜可展開卡片的「稀有度／卡圖版本」，在各版本間轉換張數而不改變總張數；一般加入卡片預設為基本版本。「＋」優先轉換基本版本，沒有基本版本時轉換其他版本；「－」切回基本版本。
- 檢查分頁：完整規則檢查與警告（單一作品、未到使用可能日）
- 統計：等級分佈、顏色、種類、觸發
- 卡片詳細：選擇異畫版本時，牌組中該卡的所有張數會立即切換為該版本；尚未加入的卡片可先預覽，新增時仍預設為基本版本。
- 儲存多副牌組（瀏覽器 localStorage）、牌組代碼 / 分享連結（`#/?deck=代碼`）/ 文字清單

## 注意

- 卡圖直接引用 ws-rose.com，該站會拒絕 User-Agent 含 `HeadlessChrome` 的請求（一般瀏覽器正常）。
- 組牌規則為依 WS 系推測的暫定值，請對照官方規則書後修改 `src/utils/deckRules.js`。

## 發佈到 DeckLog

牌組面板「⋯」→「發佈到 DeckLog」會呼叫 `POST /system/app-ja/api/publish/110`（規格見 `../001.md`），成功後顯示回傳的 `deck_id`，並記錄在牌組上（儲存的牌組也會顯示）。

- 瀏覽器不能跨網域呼叫 DeckLog，也不能自訂 Origin / Referer，所以由 Vite 的 `server.proxy` / `preview.proxy` 把 `/decklog/*` 轉送到 `https://decklog-en.bushiroad.com` 並補上這些標頭（見 `vite.config.js`）。
- 部署成靜態網站（例如 GitHub Pages）時沒有這個代理，需要另外架一個代理，再用環境變數 `VITE_DECKLOG_BASE` 指向它。
- `deck_param1` / `deck_param2` 依作品記在 localStorage。
- 不同卡圖版本會以各自的卡號和張數送出（例如 `R03-008OFR`）。
