# WSR 卡牌爬蟲

從 https://ws-rose.com/cardlist/ 爬取全部卡牌資料，輸出 JSON 給前端使用。

## 使用

```bash
cd scraper
npm install
npm run scrape                       # 全部系列
node src/index.js --expansion R11    # 單一系列（可重複 -e）
node src/index.js --all --concurrency 2 --out ../web/public/data
```

環境變數 `DELAY_MS`（預設 600）可調整每次請求的間隔。

## 輸出

```
web/public/data/
├─ expansions.json     # { updatedAt, expansions: [...], works: [{ workNo, neoStandard, count, expansions, file }] }
├─ cards/<workNo>.json # Card[]，每個作品番号一檔，例 OS11.json（補充包 + 預組 + PR 合併）
└─ failures.json       # 失敗的卡號（只在有失敗時產生）
```

## 流程

1. `/cardlist/` → 解析 `<select name="expansion">` 取得系列清單
2. `/cardlist/searchresults/?expansion=X` → 第 1 頁卡號 + `max_page`
3. `/cardlist/cardsearch_ex?expansion=X&view=image&page=N` → 其餘頁卡號
4. `/cardlist/?cardno=...&expansion=X` → 單卡詳細頁 → Card

不使用快取，直接輸出 JSON。每完成一個系列，就依卡片的作品番号寫入／合併到 `cards/OSxx.json`，並更新 `expansions.json`；
`expansions.json` 中已有張數的系列重跑時會跳過（中斷後可接續），加 `--force` 可強制重抓。

## 同名卡合併

- **同卡名、同效果**（只有稀有度 / 卡號 / 卡圖不同）→ 視為同一種卡，合併成一筆，所有版本放進 `pictures`
  （包含 OFR / SP / SEC / A 等異畫，以及 PR、預組的再錄版本）
- **同卡名、不同效果** → 視為不同卡片（例：デコイ人形 R04-009 / 047 / 069）
- 效果比對：種類、顏色、等級、費用、攻擊力、魂、觸發、特徵、能力文字（忽略括號註解（…）與空白）
- 卡片資料與 `cardNo` 以「補充包 > 預組 > PR」、「一般版 > 異畫」優先的版本為準

```jsonc
"cardNo": "OS13/R13-023",
"expansions": ["R13", "PR"],
"pictures": [
  { "url": "…/os13_r13_023.png",  "cardNo": "OS13/R13-023",   "rarity": "C",   "expansion": "R13", "page": "…" },
  { "url": "…/os13_r13_023a.png", "cardNo": "OS13/R13-023A",  "rarity": "AGR", "expansion": "R13", "page": "…" },
  { "url": "…/os13_r13_023s.png", "cardNo": "OS13/R13-023S",  "rarity": "SR",  "expansion": "R13", "page": "…" },
  { "url": "…/os13_r13_p01s.png", "cardNo": "OS13/R13-P01S",  "rarity": "PR",  "expansion": "PR",  "page": "…" }
]
```

規則調整後可用 `node src/merge-existing.js` 重新套用到現有檔案（不需重爬）。

## Card 欄位（合併後 `image` / `url` / `rarity` 移到 `pictures` 內，`expansion` 改為 `expansions[]`）

| 欄位 | 說明 |
|---|---|
| `cardNo` / `baseNo` | 完整卡號 / 去除異畫後綴（OFR、SP、SEC…） |
| `name` / `kana` | 卡名 / 讀音 |
| `type` | `CH` 角色、`EV` 事件、`CX` 高潮 |
| `color` | `yellow` `green` `red` `blue` … |
| `level` `cost` `power` | CX 為 `null` |
| `soul` | 魂標數 |
| `trigger` | 觸發圖示名稱陣列，例 `["soul","shot"]` |
| `traits` | 特徵陣列 |
| `text` / `flavor` | 能力文字（換行保留）/ 風味文字 |
| `releaseDate` | 使用可能日 `YYYY-MM-DD` |
| `image` / `url` | 原站卡圖 / 詳細頁 |

## DeckLog 作品編號

`npm run scrape` 跑完卡片後，也會抓 DeckLog 的作品清單（`https://decklog-en.bushiroad.com/system/app-ja/api/suggest/110`，回傳 `{"title_26": "HARUKAZE", ...}`），寫成 `web/public/data/decklog.json`：

```json
{
  "updatedAt": "...",
  "titles": [{ "id": 26, "key": "title_26", "name": "HARUKAZE", "workNo": "OS03" }],
  "byWork": { "OS03": 26 }
}
```

- `id` 就是發佈牌組時要送的 `deck_param2`。
- `workNo` 是用作品名稱對應到 `neoStandard` 得到的（先做 NFKC 正規化）。對不上的作品會在 console 列出警告。
- 這一步失敗不會影響卡片資料。只想更新這份清單時，執行 `npm run decklog`。
