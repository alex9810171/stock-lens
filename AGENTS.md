# stock-lens 交接說明

台股個股分析網站。這份文件記錄已經決定的事、查證過的限制和目前進度，讓不同電腦上的開發可以直接接續。

**換電腦前，請更新「目前進度」再推送。**

## 目前進度

更新日期：2026-12-25

- 已完成：專案骨架、股票搜尋、日 K 線、5／20／60 日均線、成交量、本益比、月營收、EPS、三大法人買賣超、右側「問 AI」欄。第一版規劃的功能都已完成。
- 尚未開始：部署。
- 下一步：解決「資料授權」的待解決事項，決定上線後的資料來源，才能部署。
- 目前所有股票資料都由瀏覽器直接向 FinMind 查詢，只能在本機使用。上線前要先解決「資料授權」列出的問題。

## 已決定

- 先做台股，第一版只做**上市**股票。上櫃股票的資料授權還沒查。
- 第一版功能是**個股分析頁**：搜尋股票，顯示 K 線、均線、成交量、本益比、月營收、EPS、三大法人買賣超。
- 網站公開放在 GitHub Pages。
- 技術：React + TypeScript + Vite，K 線圖使用 Lightweight Charts。
- 版面參考 Google 財經和 Yahoo 股市：左側功能選單、中間視窗、右側「問 AI」欄。用按鈕切換內容，電腦上不需要上下捲動。
- AI 分析不使用付費 API。「問 AI」欄只整理問題和數據並複製，由使用者自己的 AI 工具回答，不在網頁裡顯示回答。
- Node.js 使用免安裝版，不改系統 PATH，不裝全域套件。
- 盡量不使用會在使用者資料夾留下檔案的套件，真的需要時先詢問。

## 建議中，尚未確認

- 選股篩選器和策略回測留到之後的版本。

## 部署限制

- GitHub Pages 只放靜態檔，不執行 Node.js。Node.js 只用於開發，以及在 GitHub Actions 裡建置。
- GitHub 免費帳號的 repo 必須是公開的，才能使用 Pages。
- Pages 網站上限 1 GB，每月流量軟性上限 100 GB，不能用來經營線上生意。
- 這個 repo 使用 SHA-1 格式。GitHub 的 SHA-256 repo 仍在公開預覽，而且未確認 Pages 是否支援。

## 資料來源

2026-12-23 實測可用。

| 來源 | 內容 | 瀏覽器可直接呼叫 |
|---|---|---|
| `https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL` | 全部上市股票最新一日成交 | 否（沒有 CORS） |
| `https://openapi.twse.com.tw/v1/exchangeReport/BWIBBU_ALL` | 上市股票本益比、殖利率、股價淨值比 | 否 |
| `https://www.tpex.org.tw/openapi/v1/tpex_mainboard_daily_close_quotes` | 上櫃股票最新一日成交 | 否 |
| `https://api.finmindtrade.com/api/v4/data` | 歷史股價與基本面 | 是 |

- 證交所與櫃買中心的日期是民國年格式，例如 `1151222` 是 2026-12-22。數字欄位是字串。
- 證交所 OpenAPI 可能比櫃買中心晚一天更新，要以資料裡的日期為準。
- FinMind 查詢範例：`?dataset=TaiwanStockPrice&data_id=2330&start_date=2021-12-23`
- FinMind 流量上限：沒有 token 每小時 300 次，有 token 每小時 600 次。開一檔股票會查詢 5 次，所以沒有 token 時每小時約可看 60 檔，重新整理頁面也會重新計算。
- 查詢次數用完時，FinMind 回應 402 但沒有 CORS 標頭，瀏覽器會當成連線失敗，程式無法區分這兩種情況。大量測試前要先估算次數。
- FinMind 不需 token 就能用的資料集：`TaiwanStockPrice`、`TaiwanStockPER`、`TaiwanStockMonthRevenue`、`TaiwanStockFinancialStatements`、`TaiwanStockInstitutionalInvestorsBuySell`、`TaiwanStockDividend`。
- `TaiwanStockPriceAdj`（還原股價）要付費，所以 K 線是未還原的價格，除權息日會出現跳空。
- `TaiwanStockPrice` 在沒有成交價的日子，開高低收都是 0，程式會略過這些日子。
- `TaiwanStockPrice` 的 `spread` 是和參考價相比的漲跌，但除權息日固定是 0。這時程式不計漲跌，避免誤當成平盤。前一天沒有成交價時，`spread` 也是 0，程式會和除權息日分開處理。
- `TaiwanStockPER` 在虧損時本益比是 0，證交所則留空，程式視為沒有本益比。2026-12-25 抽查 12 檔，本益比、股價淨值比和殖利率都與證交所 `BWIBBU_ALL` 相符。
- `TaiwanStockMonthRevenue` 的 `date` 是公布月份，所屬月份要看 `revenue_year` 和 `revenue_month`。金融業的月營收可能是負數。
- `TaiwanStockFinancialStatements` 的 EPS 是單季數值，第四季由全年推算。有些公司上市前只公布半年報（例如邁科 6831），標示為第二季或第四季的數值其實是半年合計，程式會排除。
- `TaiwanStockInstitutionalInvestorsBuySell` 的單位是股。冷門股只有部分日期有資料，所以期間合計用日曆天計算，不用資料筆數。
- ETF 沒有本益比、月營收和 EPS。
- 搜尋用的清單存在 `public/data/stocks.json`，來自證交所 `STOCK_DAY_ALL`，也包含 ETF。有新上市或改名時執行 `npm run update-stocks`。

## 資料授權

- **可以公開展示**：證交所「個股日成交資訊」採[政府資料開放授權條款第 1 版](https://data.gov.tw/dataset/11549)，要標明來源。
- **不能直接公開展示**：FinMind 的[條款](https://finmind.github.io/Disclaimer/)說明，公開展示或再散布須另取得來源機關授權。開發時只在本機使用。
- **證交所網站的其他資料**：[使用條款](https://www.twse.com.tw/zh/terms/use.html)要求事前書面同意，已授權政府資料開放平臺的資料除外。
- **待解決**：開放資料只有最新一日，沒有歷史股價。上線前要向證交所確認歷史資料能否公開展示，或從現在開始每天累積。
- 其他要公開的資料集，上線前要逐一確認授權。

## 程式架構

| 位置 | 內容 |
|---|---|
| `src/App.tsx` | 上方搜尋列、整體版面、資料來源說明 |
| `src/components/StockPage.tsx` | 三欄：`SideMenu`、中間視窗、`Assistant`（問 AI） |
| `src/components/*Section.tsx` | 中間視窗，每個功能一個檔案，都使用 `SectionFrame` 切換圖表和表格 |
| `src/components` 共用元件 | `LoadedData` 載入與錯誤訊息、`MiniChart` 長條圖和折線圖、`DataTable` 表格、`Readout` 讀數列、`Stats` 重點數字、`ChoiceButtons` 按鈕、`Icon` 圖示 |
| `src/lib/route.ts` | 功能清單和網址格式，例如 `#2330/revenue` |
| `src/lib/useStock.ts` | 載入一檔股票的所有資料，選單、視窗和重點數字共用 |
| `src/lib/finmind.ts` | FinMind 的查詢、快取、欄位名稱和資料特例，其他檔案不碰 FinMind 的格式 |
| `src/lib/history.ts` | 每種資料的查詢範圍。畫面和 `promptData.ts` 要用相同範圍，才能共用查詢結果 |
| `src/lib/questions.ts` | 「問 AI」的建議問題，依目前功能不同 |
| `src/lib/aiPrompt.ts` | 產生要貼給 AI 的文字 |
| `src/lib` 其他檔案 | 計算、搜尋和顯示格式 |
| `scripts` | 在電腦上執行的資料更新，不會進到網頁 |
| `tests` | 測試 |

- 新增功能時：在 `finmind.ts` 加查詢和格式轉換，在 `history.ts` 和 `useStock.ts` 加資料，在 `route.ts` 加選單項目，再做一個 `*Section.tsx` 放進 `StockPage`。要讓 AI 也看到，就一併加進 `promptData.ts` 和 `aiPrompt.ts`。
- 版面有三種寬度：1180 px 以上是三欄；以下「問 AI」改成從右側滑出；760 px 以下選單變成上方分頁，整頁一起捲動。改版面後，1366×641 的筆電畫面也要確認不必捲動。
- `scripts` 和 `tests` 是 `.mjs`，沒有型別檢查。開始產生更多資料檔時改成 TypeScript。
- `finmind.ts` 超過約 300 行時，依資料種類拆開。加入選股篩選或策略回測時，再依功能分資料夾並加入路由套件。

## 圖表

- K 線圖使用 Lightweight Charts，其他圖表使用自製的 `MiniChart`。
- Lightweight Charts 的授權要求標示 TradingView：圖上的標誌，以及左下角的版權文字和連結都不能移除。
- 依台股慣例紅漲綠跌。上漲用空心、下跌用實心，漲跌另加箭頭和正負號，不靠顏色也能分辨。

## AI 分析

1. 第一版（已完成）：「問 AI」欄，把該股票的數據和提問整理好，由訪客貼到自己的 AI 工具。第一個問題會附上數據，追問時預設只複製問題。某一項資料載入失敗時，會在文字裡寫明，請 AI 不要推測。
2. 之後：由 GitHub Actions 每天產生一次分析，把結果存成靜態檔。使用 Gemini 免費額度，或 Claude Max、Ultra、Team 方案附的每月 API 額度。

原則：

- API 金鑰只放在 GitHub Secrets 或本機的 `.env`，不能出現在網頁程式碼或 commit 裡。
- 均線、漲跌幅、年增率等數字一律由程式計算，AI 只負責寫成文字。
- 只整理和說明數據，不提供買賣建議，並註明不構成投資建議。
- GitHub Models 已在 2026-07-30 停用，不要採用。

## 開發環境

Node.js 版本記在 `.nvmrc`。免安裝版的設定方式：

1. 從 `https://nodejs.org/dist/v26.15.1/` 下載 `node-v26.15.1-win-x64.zip`，用同一頁的 `SHASUMS256.txt` 核對檢查碼。
2. 解壓縮到和 `stock-lens` 同一層的 `tools` 資料夾，也就是 `..\tools\node-v26.15.1-win-x64\`。
3. 點兩下 `start.cmd` 就會啟動本機網站並開啟瀏覽器。第一次執行會自動安裝套件，關閉視窗就會停止。

要執行其他 npm 指令時，先在 `stock-lens` 資料夾的 PowerShell 執行：

```powershell
$tools = (Resolve-Path ..\tools).Path
$env:Path = "$tools\node-v$((Get-Content .nvmrc).Trim())-win-x64;$env:Path"
$env:npm_config_cache = "$tools\npm-cache"
$env:npm_config_update_notifier = 'false'
$env:NODE_COMPILE_CACHE = "$tools\node-compile-cache"
```

這些設定只在該視窗有效，快取會留在 `tools`，不寫進使用者資料夾。PowerShell 若擋下 `npm`，改用 `npm.cmd`。

| 指令 | 用途 |
|---|---|
| `npm test` | 執行測試 |
| `npm run typecheck` | 檢查型別 |
| `npm run build` | 檢查型別並建置到 `dist` |
| `npm run update-stocks` | 更新搜尋用的股票清單 |

## 兩台電腦輪流開發

- 開始前：`git pull --ff-only`，再開新的對話，讓工具讀到最新的交接內容。如果 `package-lock.json` 有變動，再執行 `npm install`。
- 離開前：更新「目前進度」，提交並推送，做到一半也可以。
- `package-lock.json` 要提交；`node_modules` 和 `.env` 不提交。
- 兩台電腦可能使用不同的開發工具，對話紀錄不會互通，重要決定都要寫進這份文件。

## Commit 規則

- commit 訊息和 PR 說明只寫變更內容，不加共同作者（`Co-authored-by`）或工具產生的附註。
- 不更改 git 的作者名稱和 email 設定。
- 推送前先檢查最近的 commit：`git log -3 --format="%h %an <%ae>%n%B"`
