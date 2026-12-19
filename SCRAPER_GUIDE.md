# WSR 爬蟲和部署指南

## 快速開始

### 1️⃣ 爬取單一系列 (R14)

**方法 A: PowerShell (推薦)**
```powershell
.\run-scraper.ps1
```

**方法 B: CMD**
```cmd
run-scraper.bat
```

**方法 C: 手動**
```bash
cd scraper
npm install
node src/index.js --expansion R14 --out ../web/public/data
```

---

### 2️⃣ 爬取所有系列

**方法 A: PowerShell (推薦)**
```powershell
.\run-scraper-all.ps1
```

**方法 B: CMD**
```cmd
run-scraper-all.bat
```

**方法 C: 手動**
```bash
cd scraper
npm install
node src/index.js --all --out ../web/public/data --concurrency 2
```

---

### 3️⃣ 部署到 GitHub Pages

**方法 A: PowerShell (推薦)**
```powershell
.\deploy-to-github.ps1
```

**方法 B: CMD**
```cmd
deploy-to-github.bat
```

**方法 C: 手動**
```bash
git add web/public/data/
git commit -m "chore: update cards data - scraper run"
git push origin main
```

---

## 🔄 完整工作流程

1. **爬取數據**
   ```powershell
   .\run-scraper.ps1  # 爬取 R14
   # 或
   .\run-scraper-all.ps1  # 爬取所有系列
   ```

2. **驗證數據** (可選)
   - 檢查 `web/public/data/cards/` 下的新或更新的 JSON 檔案
   - 檢查 `web/public/data/expansions.json` 中的更新

3. **部署到網站**
   ```powershell
   .\deploy-to-github.ps1
   ```

4. **確認部署**
   - 訪問 GitHub Actions: https://github.com/yyanoo/wsr_-/actions
   - 或等待幾分鐘後訪問網站: https://yyanoo.github.io/wsr_-/

---

## 📋 爬蟲選項

### 可用的爬蟲命令

```bash
# 爬取單一系列
node src/index.js --expansion R14

# 爬取多個系列
node src/index.js --expansion R14 --expansion R15

# 爬取所有系列
node src/index.js --all

# 強制重新爬取特定系列（忽略快取）
node src/index.js --expansion R14 --force

# 自定義輸出目錄
node src/index.js --all --out /custom/path

# 調整並發數
node src/index.js --all --concurrency 4

# 組合使用
node src/index.js --all --force --out ../web/public/data --concurrency 2
```

### 環境變數

```bash
# 調整請求間隔（毫秒，預設 600ms）
$env:DELAY_MS = 300
node src/index.js --all
```

---

## ✅ 爬蟲狀態

### 當前已爬取的系列

| 系列代碼 | 名稱 | 卡牌數 | 狀態 |
|---------|------|--------|------|
| R01 | ゆずソフト | 215 | ✅ |
| R02 | 魔法少女にあこがれて | 215 | ✅ |
| R03 | HARUKAZE | 216 | ✅ |
| R04 | 異種族レビュアーズ | 213 | ✅ |
| R05 | sprite | 214 | ✅ |
| R06 | 枕 | 217 | ✅ |
| R07 | Lose＆Whisp | 217 | ✅ |
| R08 | AQUAPLUS | 217 | ✅ |
| R09 | アリスソフト | 216 | ✅ |
| R10 | Navel | 220 | ✅ |
| R11 | Purple software | 215 | ⚠️ 未完成 |
| R12 | ぬきたし THE ANIMATION | 209 | ✅ |
| R13 | オーガスト | 220 | ✅ |
| R01-T | トライアルデッキ ゆずソフト | 26 | ✅ |
| R02-T | トライアルデッキ 魔法少女にあこがれて | 24 | ✅ |
| PR | PRカード | 254 | ✅ |

---

## 🔍 故障排除

### 問題：爬蟲無法連接網站
**解決方案:**
- 檢查網絡連接
- 嘗試降低並發數: `--concurrency 1`
- 增加延遲時間: `DELAY_MS=1000`

### 問題：某個系列爬取失敗
**解決方案:**
- 檢查 `web/public/data/failures.json` 中的失敗卡牌列表
- 重試爬取: `node src/index.js --expansion R14 --force`

### 問題：Git 推送失敗
**解決方案:**
- 檢查 git 配置: `git config user.email` 和 `git config user.name`
- 確保本地分支最新: `git pull origin main`
- 檢查 GitHub 認證

---

## 📞 其他資訊

- 爬蟲源碼: `scraper/`
- 卡牌數據: `web/public/data/cards/*.json`
- 擴展包清單: `web/public/data/expansions.json`
- 更多詳情: 見 `scraper/README.md`

