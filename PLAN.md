# WSR 組牌系統 — 規劃書

> 目標：從 [ws-rose.com](https://ws-rose.com/) 爬取 Weiß Schwarz Rose 全卡資料，建立一個可搜尋、篩選、組牌、驗證牌組、匯出分享的前端組牌工具。
>
> 技術：**Node.js 爬蟲** → 靜態 JSON → **Vue 3 + Pinia + Bootstrap 5**，資料存取使用原生 **fetch**。

---

## 1. 網站結構調查結果（2026-11-27 實測）

| 項目 | URL / 說明 |
|---|---|
| 卡表首頁（搜尋表單） | `https://ws-rose.com/cardlist/` |
| 系列列表第 1 頁 | `/cardlist/searchresults/?expansion=R11` （每頁 15 張） |
| 系列列表第 N 頁（AJAX 回傳 HTML 片段） | `/cardlist/cardsearch_ex?expansion=R11&view=image&page=N` |
| 總頁數 | 第 1 頁 HTML 內 JS 變數 `max_page = 15` |
| 單卡詳細頁 | `/cardlist/?cardno=OS11/R11-001&expansion=R11` |
| 卡圖 | `/wordpress/wp-content/images/cardlist/os11/r11/os11_r11_001.png` |
| 顏色圖示 | `/wordpress/wp-content/images/texticon/yellow.png`（`alt="黄"`） |
| 魂標 | `texticon/soul.png`，出現次數 = 魂數 |
| robots.txt | 只禁止 `/wordpress/wp-admin/`，卡表頁面可爬 |

### 系列代碼（從搜尋表單 `<select name="expansion">` 取得，爬蟲動態讀取，不寫死）

- 補充包：`R01`(ゆずソフト) `R02`(魔法少女にあこがれて) `R03`(HARUKAZE) `R04`(異種族レビュアーズ) `R05`(sprite) `R06`(枕) `R07`(Lose＆Whisp) `R08`(AQUAPLUS) `R09`(アリスソフト) `R10`(Navel) `R11`(Purple software) `R12`(ぬきたし) `R13`(オーガスト)
- 預組：`R01-T` `R02-T`
- PR 卡：`PR`

### 單卡詳細頁可取得欄位

`卡號`、`商品名`、`ネオスタンダード區分`、`作品番号`、`レアリティ`、`種類`(キャラ/イベント/クライマックス)、`色`(圖示 alt)、`レベル`、`コスト`、`パワー`、`ソウル`(圖示數)、`トリガー`、`特徴`、`テキスト`、`フレーバー`、`使用可能日`、卡圖 URL。

### 注意事項

- 同一張卡有多個版本：`R11-001`、`R11-001OFR`、`R11-001SP` → 需要「**基礎卡號**」概念，組牌時同名卡共用 4 張上限。
- 列表頁只有卡號 + 圖，**完整資料必須進詳細頁**。預估總卡數數千張 → 需要限速。

---

## 2. 專案結構（monorepo）

```
wsr-deck/
├─ scraper/                     # Node.js 爬蟲
│  ├─ package.json              # cheerio, p-limit
│  ├─ src/
│  │  ├─ http.js                # fetch 包裝：UA、重試、延遲、快取到 .cache/
│  │  ├─ expansions.js          # 解析 /cardlist/ 的 <select> 取得系列清單
│  │  ├─ list.js               # 取得某系列全部卡號（第1頁 + cardsearch_ex 分頁）
│  │  ├─ detail.js              # 解析單卡詳細頁 → Card 物件
│  │  ├─ images.js              # （可選）下載卡圖到 web/public/images
│  │  └─ index.js               # 主流程，支援 --expansion R11 / --all / --images
│  ├─ .cache/                   # 原始 HTML 快取（git ignore），重跑不重抓
│  └─ out/
├─ web/                         # Vue 3 前端（Vite）
│  ├─ public/data/
│  │  ├─ expansions.json        # 系列清單
│  │  └─ cards/R11.json ...     # 每系列一檔，前端按需 fetch
│  └─ src/ ...
└─ PLAN.md
```

---

## 3. 爬蟲設計

### 3.1 流程

```
1. GET /cardlist/                         → expansions.json
2. for 每個 expansion:
     GET /cardlist/searchresults/?expansion=X  → 取 max_page、第1頁卡號
     for page = 2..max_page:
       GET /cardlist/cardsearch_ex?expansion=X&view=image&page=N → 卡號
3. for 每個卡號（並發 2、間隔 ≥ 500ms）:
     GET /cardlist/?cardno=...&expansion=X → 解析成 Card
4. 輸出 web/public/data/cards/X.json
5. （可選）下載卡圖
```

### 3.2 禮貌爬取原則

- 並發上限 2、每請求延遲 500–1000ms、失敗指數退避重試 3 次
- 原始 HTML 寫入 `.cache/`，重跑時只抓新卡（增量更新）
- 使用一般瀏覽器 UA；不碰 `wp-admin`
- 卡圖預設**引用原站 URL**；如需離線再下載（注意版權，僅供個人使用）

### 3.3 Card 資料格式

```jsonc
{
  "cardNo": "OS11/R11-001SP",      // 完整卡號（唯一鍵）
  "baseNo": "OS11/R11-001",        // 去掉版本後綴的卡號
  "name": "…",                     // 卡名
  "expansion": "R11",
  "product": "ブースターパック Purple software",
  "neoStandard": "Purple software",
  "workNo": "OS11",
  "rarity": "RR",
  "type": "CH",                    // CH | EV | CX
  "color": "yellow",               // yellow | green | red | blue | purple…
  "level": 0,
  "cost": 0,
  "power": 500,
  "soul": 1,
  "trigger": [],                   // 例 ["soul"]
  "traits": ["Purple", "音楽"],
  "text": "【自】…",
  "flavor": "…",
  "releaseDate": "2026-07-03",
  "image": "https://ws-rose.com/wordpress/wp-content/images/cardlist/os11/r11/os11_r11_001.png"
}
```

> 解析細節：「色」「ソウル」「トリガー」為圖示，需讀 `<img>` 的 `alt` / 檔名；`特徴` 以 `・` 分割；卡名在詳細頁標題區（實作時確認選擇器）。

---

## 4. 前端架構（Vue 3 + Pinia + Bootstrap 5）

### 4.1 套件

- `vue@3`、`vue-router@4`、`pinia`
- `bootstrap@5`（CSS + JS bundle，用於 Modal / Offcanvas / Toast）
- 不使用 axios，所有請求以原生 `fetch` 封裝於 `src/api/`

### 4.2 目錄

```
web/src/
├─ api/
│  ├─ http.js           # fetchJson(url)：錯誤處理、記憶體快取
│  └─ cards.js          # getExpansions()、getCards(expansion)
├─ stores/
│  ├─ cards.js          # 卡池：載入系列、索引、篩選結果
│  ├─ filters.js        # 篩選條件
│  └─ deck.js           # 目前牌組、驗證、儲存/匯出
├─ views/
│  ├─ DeckBuilder.vue   # 主畫面：左卡池 / 右牌組
│  ├─ DeckList.vue      # 我的牌組列表
│  └─ CardDetail.vue    # 單卡頁（可選）
├─ components/
│  ├─ FilterPanel.vue   # 系列/種類/顏色/等級/費用/魂/觸發/特徵/關鍵字
│  ├─ CardGrid.vue      # 卡池網格（虛擬捲動或分頁）
│  ├─ CardItem.vue      # 卡片縮圖 + 左鍵加入 / 右鍵移除
│  ├─ CardModal.vue     # 卡片詳細 Bootstrap Modal
│  ├─ DeckPanel.vue     # 牌組清單（依等級/種類分組）
│  ├─ DeckStats.vue     # 等級曲線、顏色分佈、CX 觸發統計
│  └─ DeckValidator.vue # 規則檢查結果（badge / alert）
├─ utils/
│  ├─ deckRules.js      # 組牌規則（可設定）
│  └─ deckCode.js       # 牌組代碼編碼/解碼
├─ router.js
└─ main.js
```

### 4.3 Pinia Stores

**cardsStore**
- state：`expansions`、`cardsByExp: { R11: Card[] }`、`loading`
- actions：`loadExpansions()`、`loadExpansion(code)`（已載入則略過）
- getters：`allCards`、`cardMap`（cardNo → Card）、`filteredCards`（結合 filtersStore）

**filtersStore**
- state：`expansions[]`、`types[]`、`colors[]`、`levels[]`、`costRange`、`triggers[]`、`traits[]`、`keyword`、`hideAltArt`（只顯示基礎版本）、`sort`
- actions：`reset()`

**deckStore**
- state：`name`、`entries: { [cardNo]: count }`、`savedDecks[]`
- actions：`add(cardNo)`、`remove(cardNo)`、`clear()`、`save()`、`load(id)`、`importCode()`、`exportCode()`
- getters：`total`、`countByBaseNo`、`groupedByLevel`、`stats`、`validation`
- 持久化：`localStorage`（先自行 `watch` 實作，不額外引入外掛）

### 4.4 組牌規則（`deckRules.js`，集中可調）

> ⚠️ 依 WS 系規則暫定，實作前須對照官方 [WSR_rule_1.05.pdf](https://ws-rose.com/wordpress/wp-content/images/rule/WSR_rule_1.05.pdf) 確認。

| 規則 | 暫定值 |
|---|---|
| 牌組總數 | 正好 50 張 |
| 同名卡上限 | 4 張（以 `baseNo` / 卡名合併計算，含 OFR/SP 異畫） |
| 高潮卡（CX）上限 | 8 張 |
| 作品限制 | 依「ネオスタンダード區分」限定（待確認） |
| 使用可能日 | 未到 `releaseDate` 的卡顯示警告 |

驗證結果回傳 `{ ok, errors[], warnings[] }`，由 `DeckValidator.vue` 顯示。

### 4.5 UI 版面（Bootstrap 5）

```
┌───────────────────────── navbar ─────────────────────────┐
│ WSR Deck Builder   [組牌] [我的牌組]        [匯入] [匯出] │
├──────────── col-lg-8 ─────────────┬──── col-lg-4 ────────┤
│ FilterPanel（accordion / offcanvas）│ 牌組名稱  42/50 ⚠    │
│ ┌──┐┌──┐┌──┐┌──┐┌──┐┌──┐          │ Lv0 ×12  ...         │
│ │卡││卡││卡││卡││卡││卡│ CardGrid  │ Lv1 ×10  ...         │
│ └──┘└──┘└──┘└──┘└──┘└──┘          │ CX  ×8               │
│ 左鍵 +1 / 右鍵 -1 / 點圖看詳細      │ DeckStats（等級曲線）│
└───────────────────────────────────┴──────────────────────┘
```

- 手機版：篩選改為 Offcanvas，牌組改為底部可展開的面板
- 卡圖 `loading="lazy"`，卡池超過數百張時分頁或虛擬捲動

### 4.6 匯出/分享

- **牌組代碼**：`cardNo:count` 串接後 base64url → 可貼上匯入，或放進 URL `?deck=...`
- **文字清單**：複製到剪貼簿（`navigator.clipboard`）
- （之後）匯出圖片：`html2canvas` 產生牌組總覽圖

---

## 5. 開發里程碑

| 階段 | 內容 | 產出 |
|---|---|---|
| **M1 爬蟲** | 系列清單、列表分頁、詳細頁解析、快取、輸出 JSON；先跑 R11 驗證再全量 | `web/public/data/*.json` |
| **M2 前端骨架** | Vite + Vue3 + Pinia + Router + Bootstrap；`api/` fetch 封裝；載入並顯示卡池 | 可瀏覽卡表 |
| **M3 篩選搜尋** | FilterPanel、關鍵字（卡名/文字/特徵）、排序、隱藏異畫 | 可搜尋卡池 |
| **M4 組牌** | deckStore、加減卡、規則驗證、localStorage 儲存多副牌組 | 可組牌 |
| **M5 統計與分享** | 等級/顏色/觸發統計、牌組代碼匯入匯出、文字清單 | 可分享 |
| **M6 優化** | RWD、虛擬捲動、增量更新爬蟲、（可選）PWA 離線 | 上線版本 |

---

## 6. 待確認事項

1. 組牌規則以官方規則 PDF 為準（總張數、同名上限、CX 上限、作品限制）。
2. 卡圖要**引用原站**還是**下載到本地**？（預設引用原站）
3. 介面語言：保留日文卡片資料，UI 用繁體中文？
4. 是否需要後端 / 帳號系統？（目前規劃為純前端 + localStorage，可部署到 GitHub Pages）
