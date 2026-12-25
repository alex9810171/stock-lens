# stock-lens 交接說明

台股個股分析網站。這份文件記錄已經決定的事、查證過的限制和目前進度，讓不同電腦上的開發可以直接接續。

**換電腦前，請更新「目前進度」再推送。**

## 目前進度

更新日期：2026-12-25

- 已完成：專案骨架、股票搜尋、日 K 線、5／20／60 日均線、成交量、本益比、月營收、EPS、三大法人買賣超、右側「問 AI」欄。第一版規劃的功能都已完成。
- 已完成：每天下載並累積證交所開放資料，網站也能讀取。累積從 2026-12-23 的資料開始。
- 已完成：累積的資料已推送到 `data` 分支，GitHub Actions 每個交易日自動更新。執行結果看 GitHub 的 Actions 頁面。2026-12-25 手動執行成功，GitHub 連得到證交所。
- 已完成：「每股盈餘」算不出單季時，先顯示證交所公告的累計數字。
- 已完成：FinMind 的完整歷史資料可以存進專案的 `history` 資料夾，本機網站優先讀取。走勢圖增加「10 年」和「全部」。
- 進行中：下載全部上市股票的歷史資料，2026-12-25 12:28 開始，約需 24 小時。中斷後執行 `npm run save-history` 會接著下載。
- 已寫好、預設關閉：公開版由訪客的瀏覽器向 FinMind 查詢歷史資料，開關是 `PUBLIC_FINMIND`。等 FinMind 回信同意後才能打開，見「公開網站的歷史資料」。
- 待確認：自動把新資料存進 `data` 分支還沒有實際發生過。2026-12-28（週一）21:23 之後，看 `data` 分支有沒有新的「Update market data」commit。
- 已寫好、尚未啟用：部署流程 `.github/workflows/deploy.yml`。在乾淨的 clone 照同樣步驟建置過，還沒有在 GitHub 上實際發布過。
- 下一步：等上一項確認後，由使用者決定是否公開 repo，再照「啟用部署」的步驟上線。

## 已決定

- 先做台股，第一版只做**上市**股票。上櫃股票的資料授權還沒查。
- 第一版功能是**個股分析頁**：搜尋股票，顯示 K 線、均線、成交量、本益比、月營收、EPS、三大法人買賣超。
- 網站公開放在 GitHub Pages。
- 技術：React + TypeScript + Vite，K 線圖使用 Lightweight Charts。
- 版面參考 Google 財經和 Yahoo 股市：左側功能選單、中間視窗、右側「問 AI」欄。用按鈕切換內容，電腦上不需要上下捲動。
- AI 分析不使用付費 API。「問 AI」欄只整理問題和數據並複製，由使用者自己的 AI 工具回答，不在網頁裡顯示回答。
- 累積的資料放在同一個 repo 的 `data` 分支，`main` 只放程式。
- 三大法人買賣超沒有開放資料，公開的網站不顯示這一項，本機繼續用 FinMind。
- 本機優先使用 `history` 資料夾的歷史資料，點開某個功能時，只向 FinMind 查詢存檔之後的新資料。還沒存檔的股票才查詢完整歷史。
- Node.js 使用免安裝版，不改系統 PATH，不裝全域套件。
- 盡量不使用會在使用者資料夾留下檔案的套件，真的需要時先詢問。

## 建議中，尚未確認

- 選股篩選器和策略回測留到之後的版本。

## 部署限制

- GitHub Pages 只放靜態檔，不執行 Node.js。Node.js 只用於開發，以及在 GitHub Actions 裡建置。
- GitHub 免費帳號的 repo 必須是公開的，才能使用 Pages。
- Pages 網站上限 1 GB，每月流量軟性上限 100 GB，不能用來經營線上生意。
- 這個 repo 使用 SHA-1 格式。GitHub 的 SHA-256 repo 仍在公開預覽，而且未確認 Pages 是否支援。

### 部署流程

`.github/workflows/deploy.yml` 依序安裝套件、執行測試、建置公開版，再發布到 Pages。以下情況會執行：

- 程式推送到 `main`，只改 `.md` 檔時除外。
- 「Update market data」執行完畢，不論成功或失敗。更新流程推送到 `data` 分支的 commit 不會觸發其他流程，所以接在它後面執行。
- 在 Actions 頁面手動執行。

repo 變數 `DEPLOY_PAGES` 不是 `true` 時，整個流程會略過，Actions 頁面會顯示灰色的 Skipped，這是正常的。

### 啟用部署

以下都在 GitHub 網頁上操作，要由使用者決定並執行：

1. 把 repo 改成公開：Settings → General → Danger Zone → Change visibility。公開後，所有 commit 的作者 email 也會公開。
2. 選擇發布方式：Settings → Pages → Build and deployment → Source 選「GitHub Actions」。
3. 打開開關：Settings → Secrets and variables → Actions → Variables 分頁，新增 `DEPLOY_PAGES`，值是 `true`。
4. 發布第一次：Actions → Deploy site → Run workflow。完成後網址是 `https://alex9810171.github.io/stock-lens/`。

要暫停自動發布時，把 `DEPLOY_PAGES` 改成 `false`。已經發布的網站會留著，要下架請到 Settings → Pages 取消發布。

## 資料來源

| 來源 | 用途 |
|---|---|
| 證交所開放資料 | 每天累積，本機和公開的網站都使用 |
| FinMind（`https://api.finmindtrade.com/api/v4/data`） | 歷史資料和三大法人。本機使用，公開版的開關預設關閉 |

### 證交所開放資料

2026-12-25 實測可用。CSV 是政府資料開放平臺登記的下載網址，寫在 `scripts/update-data.ts`。

| 資料 | 開放平臺編號 | OpenAPI 的同一份資料 | 內容 |
|---|---|---|---|
| 每日股價 | [11549](https://data.gov.tw/dataset/11549) | `exchangeReport/STOCK_DAY_ALL` | 最新一日，包含 ETF |
| 本益比、股價淨值比、殖利率 | [11764](https://data.gov.tw/dataset/11764) | `exchangeReport/BWIBBU_ALL` | 最新一日 |
| 月營收 | [18420](https://data.gov.tw/dataset/18420) | `opendata/t187ap05_L` | 最新一個月，附上月和去年同月，單位是千元 |
| EPS | [20756](https://data.gov.tw/dataset/20756) | `opendata/t187ap14_L` | 最新一季，從年初累計到該季 |
| 三大法人買賣超 | 沒有 | 沒有 | — |

- 這些資料都沒有 CORS，瀏覽器不能直接呼叫，也都只有最新一期，歷史只能從開始累積那天算起。
- 每日股價和本益比的 CSV 比 OpenAPI 早一天更新：2026-12-25 凌晨，CSV 是 12-24，OpenAPI 還是 12-23。腳本以 CSV 為主，OpenAPI 用來補前一天漏掉的資料。
- 日期有民國年（`1151224`）和西元年（`20261224`）兩種寫法。數字欄位是字串，沒有數值時留空或是 `--`。
- 一律以資料裡的日期為準，不用執行日期。
- 漲跌欄位在除權息日，以及前一天沒有成交價時是 0，和 FinMind 相同。
- EPS 是累計數，單季要和前一季相減。目前只有 2026 年第三季，最早要等第四季財報公布後，才算得出第一個單季數值。算不出單季的季度，畫面和「問 AI」都改列累計，並標明不是單季。
- 兩個來源合併後，才由 `fundamentals.ts` 的 `toQuarterlyEps` 計算單季：FinMind 有單季就直接採用，沒有才用累計減去前幾季。第四季的累計就是全年，直接當成近四季合計。
- `https://openapi.twse.com.tw/v1/holidaySchedule/holidaySchedule` 只有下一年度的開休市日期，日期是民國年。2026-12-25 查到的是 2027 年，沒有 2026 年。目前用不到。
- 上櫃股票的來源是 `https://www.tpex.org.tw/openapi/v1/tpex_mainboard_daily_close_quotes`，尚未使用。

### FinMind

- 查詢範例：`?dataset=TaiwanStockPrice&data_id=2330&start_date=2021-12-23`
- 流量上限：沒有 token 每小時 300 次，有 token 每小時 600 次。開一檔股票會查詢 2 次（股價和 EPS），沒有 token 時每小時約可看 150 檔。本益比、月營收、三大法人點開時各多查 1 次，「問 AI」附上數據時會查詢還沒載入的項目。重新整理頁面也會重新計算。
- 短時間內累積大量 4xx（包含超額的 402）會被[封鎖 IP](https://finmind.github.io/BanIPPolicy/) 30 分鐘，所以失敗時不能一直重試。每週日 00:00 到 03:00 是維護時間。
- 查詢次數用完時，FinMind 回應 402 但沒有 CORS 標頭，瀏覽器會當成連線失敗，程式無法區分這兩種情況。這時畫面改為顯示專案裡已有的資料，並說明原因。大量測試前要先估算次數。
- FinMind 不需 token 就能用的資料集：`TaiwanStockPrice`、`TaiwanStockPER`、`TaiwanStockMonthRevenue`、`TaiwanStockFinancialStatements`、`TaiwanStockInstitutionalInvestorsBuySell`、`TaiwanStockDividend`。
- `TaiwanStockPriceAdj`（還原股價）要付費，所以 K 線是未還原的價格，除權息日會出現跳空。
- `TaiwanStockPrice` 在沒有成交價的日子，開高低收都是 0，程式會略過這些日子。
- `TaiwanStockPrice` 的 `spread` 是和參考價相比的漲跌，但除權息日固定是 0。這時程式不計漲跌，避免誤當成平盤。前一天沒有成交價時，`spread` 也是 0，程式會和除權息日分開處理。
- `TaiwanStockPER` 在虧損時本益比是 0，證交所則留空，程式視為沒有本益比。2026-12-25 抽查 12 檔，本益比、股價淨值比和殖利率都與證交所 `BWIBBU_ALL` 相符。
- `TaiwanStockMonthRevenue` 的 `date` 是公布月份，所屬月份要看 `revenue_year` 和 `revenue_month`。金融業的月營收可能是負數。
- 去年同月營收以證交所公告為準。公司重編過時，FinMind 仍是當時公布的數字：2026 年 11 月的資料中，富邦金、國泰金、中信金都不同，國泰金的年增率會從 −73.85% 變成約 −52%。
- `TaiwanStockFinancialStatements` 的 EPS 是單季數值，第四季由全年推算。有些公司上市前只公布半年報（例如邁科 6831），標示為第二季或第四季的數值其實是半年合計，程式會排除。
- `TaiwanStockInstitutionalInvestorsBuySell` 的單位是股。冷門股只有部分日期有資料，所以期間合計用日曆天計算，不用資料筆數。
- ETF 沒有本益比、月營收和 EPS。
- 搜尋用的清單存在 `public/data/stocks.json`，來自證交所 `STOCK_DAY_ALL`，也包含 ETF。有新上市或改名時執行 `npm run update-stocks`。

## 資料授權

- **可以公開展示**：每日股價、本益比、月營收、EPS 四種證交所開放資料，都採[政府資料開放授權條款第 1 版](https://data.gov.tw/license)。條款要求標明來源，沒有標明就視為沒有取得授權，所以網頁左下角和 `data` 分支的說明都不能移除。
- **不能公開展示**：上市股票的三大法人買賣超。證交所 2026-02-03 [回覆](https://data.gov.tw/suggests/137032)，這是對外販售的資料，沒有授權開放。
- **不能直接公開展示**：FinMind 的[條款](https://finmind.github.io/Disclaimer/)說明，公開展示或再散布須另取得來源機關授權。目前只在本機使用，也不能用它的歷史資料補進 `data` 分支。`history` 資料夾同樣不能提交到 git，也不能放進 `public`，否則會跟著公開版發布。
- **證交所網站的其他資料**：[使用條款](https://www.twse.com.tw/zh/terms/use.html)要求事前書面同意，已授權政府資料開放平臺的資料除外。
- **尚未確認**：開始累積之前的歷史資料能否公開展示，要問證交所。沒有取得授權前，公開的網站只有累積的部分。
- 其他要公開的資料集，上線前要逐一確認授權。

### 公開網站的歷史資料

使用者希望公開網站也能看到完整歷史。2026-12-25 查證的結果：

- **最可行，等 FinMind 確認**：由訪客的瀏覽器直接向 FinMind 查詢，網站不存檔也不轉送。FinMind 的[商業使用 Q&A](https://finmind.github.io/CommercialUse/)說明，個人沒有盈利的網站「Sponsor 即可」，[方案頁](https://finmind.github.io/Pricing/)則把非商業的 web／app 也列在免費方案。兩頁說法不同，而且免責聲明要求使用者自行確認來源機關的授權，所以要先寫信到 finmind.tw@gmail.com 確認。程式已經寫好，得到同意前開關要保持關閉。
- **不可行**：把 FinMind 的資料存成檔案放上網站或 `data` 分支。不論哪個方案，都禁止再散布原始資料。
- **不可行**：購買證交所 [Data E-Shop](https://eshop.twse.com.tw/zh/) 的「每日收盤行情」。「外部使用」只能傳給自己的資訊用戶，公開或放上網路要事前書面同意，違約金 20 萬元。
- **不可行**：TradingView 的免費嵌入圖表不支援台股，實測 `TWSE:2330` 顯示無法使用。
- **沒有歷史**：證交所 OpenAPI 的個股資料都只有最新一期。政府資料開放平臺的「歷史資料專區」是已下架的資料集，不是舊資料。

FinMind 回信同意後，打開開關的步驟：

1. 把回信內容的重點和日期記在這裡。
2. Settings → Secrets and variables → Actions → Variables 分頁，新增 `PUBLIC_FINMIND`，值是 `true`。
3. Actions → Deploy site → Run workflow，重新建置。改了變數不會自動生效。

要關閉時改成 `false`，再重新建置一次。

- 打開後，公開版會查詢股價、本益比、月營收和 EPS，不會讀取 `history`，也不會顯示三大法人。
- 每位訪客用自己的 IP 計算每小時 300 次的額度。用完時改為顯示累積的資料，並說明原因。
- 如果 FinMind 要求使用 Sponsor 的 token，不能直接打開：公開網頁裡的 token 任何人都看得到，要另外設計。
- 在本機檢查打開後的樣子：設定環境變數 `VITE_PUBLIC_FINMIND=true` 再執行 `npm run build` 和 `npm run preview`。

## 累積資料的方式

1. `scripts/update-data.ts` 下載最新一期，存進 `data` 資料夾。每個交易日、每個月或每一季一個檔，舊檔案通常不再改寫，git 才不會快速變大。
2. `scripts/build-stock-files.ts` 把 `data` 轉成 `public/data/twse/代號.json`，一檔股票一個檔，瀏覽器只載入正在看的那一檔。這些檔案不提交到 git。
3. 網站由 `src/lib/market.ts` 決定使用哪個來源。

- `data` 資料夾就是 `data` 分支（git worktree），不屬於 `main`。`start.cmd` 啟動時會自動更新，也可以執行 `npm run sync-data`。
- `.github/workflows/update-data.yml` 在台灣時間週一到週五 21:23 執行，隔天 06:47 再補一次。平常不要在本機執行 `npm run update-data`，否則 `data` 資料夾會有未提交的變動，之後可能無法自動更新。
- 重複執行不會產生重複資料。下載失敗、日期不合理，或有數值的股票比前一次少一成以上時，保留原本的資料。月營收和 EPS 是各公司陸續公布，所以逐檔合併，不刪除已經存好的公司。
- CSV 可以更正已經存好的資料，OpenAPI 只補缺少的部分。
- 每個交易日約增加 90 KB，一年約 22 MB。
- `npm run build` 建置的是公開版，沒有三大法人，預設也不會查詢 FinMind。`npm run dev` 和 `start.cmd` 是本機版。由 `src/lib/source.ts` 控制。

## 本機的歷史資料

`npm run save-history` 從 FinMind 下載每檔股票的完整歷史，存成 `history/代號.json`，包含股價、本益比、月營收、單季 EPS 和三大法人。

- 全部約 1,400 檔、6,100 次查詢。程式每小時最多查 260 次，留一些額度給網頁，所以約需 24 小時。下載期間電腦不能休眠。
- 從成交金額最大的股票開始，已經存好的會略過，所以可以隨時中斷再接著下載。額度用完時會自動等待。
- 指定代號會重新下載，例如 `npm run save-history 2330 0050`。急著看的股票可以先這樣下載。
- 存檔之後的新資料由累積的證交所資料和 FinMind 補上，不必定期重新下載。
- 這個資料夾不會透過 git 同步。另一台電腦要重新下載，或直接複製整個資料夾。

## 程式架構

| 位置 | 內容 |
|---|---|
| `src/App.tsx` | 上方搜尋列、整體版面、資料來源說明 |
| `src/components/StockPage.tsx` | 三欄：`SideMenu`、中間視窗、`Assistant`（問 AI） |
| `src/components/*Section.tsx` | 中間視窗，每個功能一個檔案，都使用 `SectionFrame` 切換圖表和表格 |
| `src/components` 共用元件 | `LoadedData` 載入與錯誤訊息、`MiniChart` 長條圖和折線圖、`DataTable` 表格、`Readout` 讀數列、`Stats` 重點數字、`ChoiceButtons` 按鈕、`Icon` 圖示 |
| `src/lib/route.ts` | 功能清單和網址格式，例如 `#2330/revenue` |
| `src/lib/useStock.ts` | 載入一檔股票的所有資料，選單、視窗和重點數字共用 |
| `src/lib/market.ts` | 決定每種資料從哪裡來，並合併兩個來源。畫面和 `promptData.ts` 都從這裡載入 |
| `src/lib/source.ts` | 區分本機版和公開版、是否使用 FinMind，以及因此不同的說明文字 |
| `src/lib/finmind.ts` | FinMind 的查詢、快取、欄位名稱和資料特例，其他檔案不碰 FinMind 的格式 |
| `src/lib/twse.ts` | 載入專案裡的檔案：累積的資料和 `history` 的歷史資料 |
| `src/lib/stockFile.ts`、`src/lib/historyFile.ts` | 這兩種檔案的格式和轉換。`scripts` 也使用同一份格式定義 |
| `src/lib/history.ts` | 每種資料的查詢範圍。畫面和 `promptData.ts` 要用相同範圍，才能共用查詢結果 |
| `src/lib/questions.ts` | 「問 AI」的建議問題，依目前功能不同 |
| `src/lib/aiPrompt.ts` | 產生要貼給 AI 的文字 |
| `src/lib` 其他檔案 | 計算、搜尋和顯示格式 |
| `.github/workflows` | `update-data.yml` 每天更新資料，`deploy.yml` 建置並發布網站 |
| `scripts` | 在電腦或 GitHub Actions 上執行的資料更新，不會進到網頁。`parse-twse.ts` 是證交所的欄位和格式，`store.ts` 是存檔規則 |
| `tests` | 測試 |

- 新增功能時：在 `finmind.ts` 加查詢和格式轉換，並加進 `historyFile.ts` 和 `save-history.ts`，有開放資料時也加進 `stockFile.ts`，再到 `market.ts`、`history.ts` 和 `useStock.ts` 加資料，在 `route.ts` 加選單項目，再做一個 `*Section.tsx` 放進 `StockPage`。要讓 AI 也看到，就一併加進 `promptData.ts` 和 `aiPrompt.ts`。
- 版面有三種寬度：1180 px 以上是三欄；以下「問 AI」改成從右側滑出；760 px 以下選單變成上方分頁，整頁一起捲動。改版面後，1366×641 的筆電畫面也要確認不必捲動。
- `scripts` 是 TypeScript，由 Node.js 直接執行，不必編譯，也不使用任何套件。`tests` 是 `.mjs`，沒有型別檢查。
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
| `npm run build` | 檢查型別、轉換累積的資料，並建置公開版到 `dist` |
| `npm run sync-data` | 從 `data` 分支取得最新資料，並轉成網站的格式 |
| `npm run build-data` | 只把 `data` 資料夾轉成網站的格式 |
| `npm run update-data` | 下載證交所最新資料到 `data` 資料夾，平常由 GitHub Actions 執行 |
| `npm run update-stocks` | 更新搜尋用的股票清單 |
| `npm run save-history` | 從 FinMind 下載歷史資料到 `history` 資料夾，可以指定代號 |

## 兩台電腦輪流開發

- 開始前：`git pull --ff-only`，再開新的對話，讓工具讀到最新的交接內容。如果 `package-lock.json` 有變動，再執行 `npm install`。
- 離開前：更新「目前進度」，提交並推送，做到一半也可以。
- `package-lock.json` 要提交；`node_modules` 和 `.env` 不提交。
- 兩台電腦可能使用不同的開發工具，對話紀錄不會互通，重要決定都要寫進這份文件。

## Commit 規則

- commit 訊息和 PR 說明只寫變更內容，不加共同作者（`Co-authored-by`）或工具產生的附註。
- 不更改 git 的作者名稱和 email 設定。
- 推送前先檢查最近的 commit：`git log -3 --format="%h %an <%ae>%n%B"`
