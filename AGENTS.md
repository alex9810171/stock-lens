# stock-lens 交接說明

台股、美股看盤和投資組合網站。這份文件記錄已經決定的事、查證過的限制和目前進度，讓不同電腦上的開發可以直接接續。

**換電腦前，請更新「目前進度」再推送。**

有些工具只會自動載入這份文件的前半段（例如 Antigravity 上限是 24 KB），接手時請用讀檔的方式看完整份。

## 工作方式

- 用繁體中文（台灣）和使用者溝通，文字簡短白話。
- 合併到 `main`、改 GitHub 設定、把 repo 公開、加入新套件之前，先得到使用者同意。
- 使用者平常用 `start.cmd` 開著 `localhost:5173`，不要結束它。需要自己測試時，另外用別的埠和獨立的 Vite `cacheDir` 啟動，測完關掉。
- 測試時不要建立投資組合，除非先攔截 `/api/portfolio`，否則會寫進使用者的 `local/backup`。
- 做不到或沒有測到的項目要直接說明，不要用假資料代替。
- 每次修改後，測試、型別檢查和建置都要通過，並在瀏覽器實際操作過電腦和手機寬度，才能提交。

## Commit 規則

- commit 訊息和 PR 說明只寫變更內容，不加共同作者（`Co-authored-by`）或工具產生的附註。
- 不更改 git 的作者名稱和 email 設定。
- 推送前先檢查最近的 commit：`git log -3 --format="%h %an <%ae>%n%B"`

## 目前進度

更新日期：2026-12-27

### 分支

- **`main`**：直接在這裡開發。包含上櫃、美股、ETF、投資組合、市場總覽和詳情頁、選股、定期定額、股利行事曆、深色模式，以及「問 AI」直接回答。推送到 `main` 會自動更新公開網站（只改 `.md` 檔時除外），測試或建置失敗時不會發布。
- **`data`**：累積的開放資料，由 GitHub Actions 寫入，不要手動修改。

### 公開網站

2026-12-27 上線：<https://alex9810171.github.io/stock-lens/>。已檢查過首頁和個股（電腦和手機寬度）、選股（電腦）和即將除權息（手機）。累積的股價從 2026-12-23 開始，更早的由訪客的瀏覽器向 FinMind 查詢。

### 接手後先做

1. **確認 Gemini 能正常回答**。程式依官方文件寫好，但只用假的 key 確認過連線和錯誤訊息，還沒有真的問答過。要等使用者把 key 貼進 `.env`，不要請使用者把 key 貼在對話裡。
2. **確認美股財報**。只用官方示範 key 測過 IBM 和 QQQ。使用者貼上 `ALPHA_VANTAGE_KEY` 後，試一檔分割過的股票（例如 NVDA），確認分割前的 EPS 和本益比沒有突然跳動。

### 等待中

- 確認排程會存入新交易日的資料。2026-12-27 手動執行「Update market data」成功，`data` 分支已經有上櫃、指數和除權息預告。排程在這之前也成功跑過三次，沒有 commit 是因為 12-24 之後還沒有新的交易日。2026-12-29（週二）中午以後，看 `data` 分支有沒有 2026-12-28 的股價。
- 歷史資料下載已停止。約 2,400 檔中存了 439 檔，使用者要求時才重新開始，執行 `npm run save-history` 會接著下載。
- FinMind 還沒有確認公開版的用法。使用者在 2026-12-27 決定先打開 `PUBLIC_FINMIND`，之後又加上台股股利、財報、融資融券、美股股價和 ETF 走勢比較，知道規定還有不確定的地方。美股的授權在 FinMind 的說明裡沒有提到。詢問信的草稿在「公開網站的歷史資料」，不知道使用者寄出了沒有，要先問使用者。如果 FinMind 不同意，要立刻關閉。
- 用手機連到本機版還沒有開放，做法見「在手機上使用」。

### 只在原本那台電腦上

這些不在 git 裡，換電腦時要自己複製或重新產生：

- `.env`：API key
- `history`：439 檔歷史資料
- `local`：查詢結果、開放資料和投資組合備份
- 專案上一層的 `stock-lens-長任務計畫.md` 和 `stock-lens-成果報告.md`：開發過程和成果，接手不一定需要

## 已決定

- 完整功能在**本機版**。**公開版**有台股開放資料，另外由訪客的瀏覽器向 FinMind 查詢台股歷史、股利、財報、融資融券、美股股價和 ETF 走勢比較，這些是使用者在 2026-12-27 決定打開的。兩個版本的差別列在 `README.md`，改了功能要一起更新。
- 版面：左側四個按鈕（台股、美股、ETF 表現、投資組合）和對應的清單，中間用上方分頁切換內容，右側「問 AI」可以收合。電腦上不需要上下捲動，1366×641 也要符合。
- 手機也要能順暢使用而且省電：圖表用到才載入，不用計時器定時更新，減少動畫。
- 台股慣例紅漲綠跌，美股也預設相同，可以在「指標」選單切換。
- 外觀預設跟隨系統的深淺色，可以手動切換。圖表顏色另外挑選，不是直接反相。
- 定期定額試算只用過去的資料，股利行事曆的全年股利標明是估算，都不做預測。
- 投資組合存在瀏覽器，本機版另外備份到 `local/backup`，不提交、不上傳。換電腦用匯出、匯入。
- AI 分析不使用付費 API。本機版設定了 Gemini 的免費 key 時，「問 AI」直接回答；沒有設定、次數用完，以及公開版，則整理問題和數據並複製，由使用者自己的 AI 工具回答。投資組合一律不自動傳給 Gemini，因為免費版的內容會被 Google 用來改進產品。投資組合的數字要先列出來，使用者按下複製才會放到剪貼簿。
- 只描述事實，不提供買賣建議。
- 累積的資料放在同一個 repo 的 `data` 分支，`main` 只放程式。
- 網站公開放在 GitHub Pages。技術是 React + TypeScript + Vite，K 線圖使用 Lightweight Charts。
- Node.js 使用免安裝版，不改系統 PATH，不裝全域套件。
- 盡量不使用會在使用者資料夾留下檔案的套件，真的需要時先詢問。

## 尚未做的項目

- 美股財報：美國證管會（SEC）的 `companyfacts` 可用，但規定要在 User-Agent 附上聯絡 email，使用者還沒有提供。
- 策略回測。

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

### 部署設定

2026-12-27 已經啟用。以下設定都在 GitHub 網頁上，要改之前先得到使用者同意：

- repo 是公開的，所有 commit 的內容和作者 email 任何人都看得到。推送前要確認沒有不能公開的資料。
- Settings → Pages → Build and deployment → Source 是「GitHub Actions」。
- Settings → Secrets and variables → Actions → Variables 分頁的 `DEPLOY_PAGES` 和 `PUBLIC_FINMIND` 都是 `true`。

要暫停自動發布時，把 `DEPLOY_PAGES` 改成 `false`。已經發布的網站會留著，要下架請到 Settings → Pages 取消發布。

網站偶爾打不開、顯示連線中斷時，先重新整理。2026-12-27 在使用者的電腦上，用 IPv6 連到 GitHub Pages 約有一半會中斷，其他人的 GitHub Pages 網站也一樣，IPv4 則都正常，所以不是網站的問題。

## 資料來源

| 來源 | 用途 |
|---|---|
| 證交所、櫃買中心開放資料 | 每天累積，本機和公開的網站都使用 |
| FinMind（`https://api.finmindtrade.com/api/v4/data`） | 歷史資料、美股、匯率，以及沒有開放資料的項目。公開版由訪客的瀏覽器查詢，沒有匯率和指數 |
| 投信投顧公會（`https://www.sitca.org.tw/ROC/Industry`） | 台股 ETF 的淨值、費用率和前十大持股，只在本機使用 |
| Alpha Vantage（`https://www.alphavantage.co/query`） | 美股財報、EPS、除息預告和美股 ETF 資料，要設定 key，只在本機使用 |

### 開放資料

都是政府資料開放平臺登記的下載網址，寫在 `scripts/open-data.ts`。2026-12-25 逐一查過，全部採用政府資料開放授權條款第 1 版。

| 資料 | 上市編號 | 上櫃編號 | 內容 |
|---|---|---|---|
| 每日股價 | [11549](https://data.gov.tw/dataset/11549) | [11371](https://data.gov.tw/dataset/11371) | 最新一日，包含 ETF |
| 本益比、股價淨值比、殖利率 | [11764](https://data.gov.tw/dataset/11764) | [11373](https://data.gov.tw/dataset/11373) | 最新一日 |
| 月營收 | [18420](https://data.gov.tw/dataset/18420) | [56510](https://data.gov.tw/dataset/56510) | 最新一個月，附上月和去年同月，單位是千元 |
| EPS | [20756](https://data.gov.tw/dataset/20756) | [20757](https://data.gov.tw/dataset/20757) | 最新一季，從年初累計到該季 |
| 三大法人買賣超 | 沒有 | [11856](https://data.gov.tw/dataset/11856) | 最新一日 |
| 公司基本資料 | [18419](https://data.gov.tw/dataset/18419) | [25036](https://data.gov.tw/dataset/25036) | 只使用代號和產業代碼 |
| 大盤指數 | [11755](https://data.gov.tw/dataset/11755) | [11391](https://data.gov.tw/dataset/11391) | 當月每天的開高低收 |
| 類股指數 | [11555](https://data.gov.tw/dataset/11555) | — | 最新一日 |
| 除權息預告 | [89748](https://data.gov.tw/dataset/89748) | [11634](https://data.gov.tw/dataset/11634) | 接下來的除權息日，金額可能「尚未公告」 |

- 這些資料都沒有 CORS，瀏覽器不能直接呼叫，也都只有最新一期，歷史只能從開始累積那天算起。
- 上市以 CSV 為主：2026-12-25 凌晨，CSV 是 12-24，OpenAPI 還是 12-23。OpenAPI 用來補前一天漏掉的資料。
- 上櫃每日股價以 OpenAPI 為主：CSV 的成交量不含零股和盤後交易，信驊 12-24 是 779,000 股，OpenAPI 和 FinMind 都是 869,120 股。
- 上櫃的收盤行情包含一萬多檔權證，只保留股票、特別股和 ETF，規則在 `scripts/parse-tpex.ts`。
- 日期有民國年（`1151224`）和西元年（`20261224`）兩種寫法。數字欄位是字串，沒有數值時是空的、`--`、`N/A` 或 `尚未公告`。
- 一律以資料裡的日期為準，不用執行日期。
- 漲跌欄位在除權息日是 0（上櫃寫「除息」「除權」，程式轉成 0），前一天沒有成交價時也是 0，和 FinMind 相同。
- EPS 是累計數，單季要和前一季相減。目前只有 2026 年第三季，最早要等第四季財報公布後，才算得出第一個單季數值。算不出單季的季度，畫面和「問 AI」都改列累計，並標明不是單季。
- 兩個來源合併後，才由 `fundamentals.ts` 的 `toQuarterlyEps` 計算單季：FinMind 有單季就直接採用，沒有才用累計減去前幾季。第四季的累計就是全年，直接當成近四季合計。
- 剛變更面額的股票，官方公布的殖利率可能還沒調整，例如世紀*（5314）顯示 165%。
- 證交所網站另有 `holidaySchedule`，只有下一年度的開休市日期，目前用不到。

### FinMind

- 查詢範例：`?dataset=TaiwanStockPrice&data_id=2330&start_date=2021-12-23`
- 流量上限：沒有 token 每小時 300 次，以 IP 計算。背景下載和本機網站合起來最多用 292 次，由 `scripts/finmind-usage.ts` 記錄在 `local/usage`。背景下載自己最多 260 次。
- 本機網站不直接向 FinMind 查詢，由開發伺服器的本機資料服務代為查詢並存在 `local/finmind`，見「本機資料服務」。
- 短時間內累積大量 4xx（包含超額的 402）會被[封鎖 IP](https://finmind.github.io/BanIPPolicy/) 30 分鐘。收到 402 或 403 後，兩個程式都至少停 30 分鐘，畫面上方會說明原因並顯示已存檔的資料。每週日 00:00 到 03:00 是維護時間。
- 不需 token 的台股資料集：`TaiwanStockPrice`、`TaiwanStockPER`、`TaiwanStockMonthRevenue`、`TaiwanStockFinancialStatements`、`TaiwanStockBalanceSheet`、`TaiwanStockInstitutionalInvestorsBuySell`、`TaiwanStockMarginPurchaseShortSale`、`TaiwanStockDividendResult`、`TaiwanStockSplitPrice`、`TaiwanExchangeRate`。
- `TaiwanStockPriceAdj`（還原股價）要付費，所以還原價由 `dividends.ts` 用除權息、分割和減資紀錄計算。
- `TaiwanStockDividendResult` 的種類，上市寫「息」「權」「權息」，上櫃寫「除息」「除權」「除權息」，由 `toDividendKind` 統一。
- `TaiwanStockSplitPrice` 包含分割、反分割和面額變更，一次查全市場。ETF 分割日的 `spread` 是和參考價相比，個股面額變更則是 0。
- `TaiwanStockCapitalReductionReferencePrice`（減資）沒有 token 只能逐檔查。股價停牌 6 天以上、恢復後沒有參考價、也沒有其他紀錄可以解釋時才查詢。
- 損益表的稅後淨利，一般業是 `IncomeAfterTaxes`，金融業是 `IncomeAfterTax`。金融業沒有毛利和營業利益。
- 除權息紀錄從 2003 年 5 月開始，上櫃從 2008 年 8 月開始，減資更晚。更早的股價，以及查不到紀錄的減資之前，都不提供還原價，由 `dividends.ts` 的 `adjustedSince` 判斷。
- 除息日遇到颱風休市時，紀錄仍然是原本的日期，要算在下一個交易日。
- 興櫃期間沒有開盤價，`open` 填的是前一日均價。`markEmerging` 找出這段期間，畫面上的開盤價顯示「—」。
- 同一天除權又除息（權息）時只有合計金額，分不出現金和配股，所以不計算殖利率。
- `USStockPrice` 的 `Close` 已依股票分割調整，`Adj_Close` 另外還原配息，兩者 1 美元以上只有 2 位小數。有新的配息或分割時，過去的數字會整段重算，所以接著更新時要比對重疊的日期，不同就重新下載整段。
- 不同股別（例如波克夏 B 股）在清單是 `BRK/B`，查股價要用 `BRK-B`。網站一律用 `BRK.B`。
- 美股沒有配息資料，由收盤價和還原價推算，是近似值。每股 0.02 美元以下的配息分辨不出來。來源可能晚幾天才反映，例如 2026-12-25 時 VYM 和 VT 還沒有 12 月的配息。
- `USStockInfo` 混有已經下市的代號，只採用最近 30 天更新過的。
- 台股大盤和類股指數在 `TaiwanStockPrice`，代號是 `TAIEX`（1999 年起）、`TPEx`（2005 年起）和 `Semiconductor` 等英文名稱，列在 `src/lib/marketIndexes.ts`。2023 年新增的綠能環保、數位雲端、運動休閒和居家生活沒有歷史資料。
- 類股指數每檔約有 20 天的價格是錯的，例如 2025-06-11 半導體寫成 1531.87，證交所是 643.65。`parseIndexPrices` 用前後兩天的漲跌核對後略過。大盤指數沒有這個問題。
- 漲跌家數只算有產業分類的普通股，不含存託憑證，2026-12-24 和證交所公布的家數完全相同。
- 美股指數的代號是 `^GSPC`、`^IXIC`。匯率使用 `TaiwanExchangeRate` 的即期買賣中間價，2006 年起。
- `TaiwanStockPrice` 在沒有成交價的日子，開高低收都是 0，程式會略過這些日子。
- `TaiwanStockPrice` 的 `spread` 是和參考價相比的漲跌，但除權息日固定是 0。這時程式不計漲跌，避免誤當成平盤。前一天沒有成交價時，`spread` 也是 0，程式會和除權息日分開處理。
- `TaiwanStockPER` 在虧損時本益比是 0，證交所則留空，程式視為沒有本益比。2026-12-25 抽查 12 檔，本益比、股價淨值比和殖利率都與證交所 `BWIBBU_ALL` 相符。
- `TaiwanStockMonthRevenue` 的 `date` 是公布月份，所屬月份要看 `revenue_year` 和 `revenue_month`。金融業的月營收可能是負數。
- 去年同月營收以證交所公告為準。公司重編過時，FinMind 仍是當時公布的數字：2026 年 11 月的資料中，富邦金、國泰金、中信金都不同，國泰金的年增率會從 −73.85% 變成約 −52%。
- `TaiwanStockFinancialStatements` 的 EPS 是單季數值，第四季由全年推算。有些公司上市前只公布半年報（例如邁科 6831），標示為第二季或第四季的數值其實是半年合計，程式會排除。
- `TaiwanStockInstitutionalInvestorsBuySell` 的單位是股。冷門股只有部分日期有資料，所以期間合計用日曆天計算，不用資料筆數。
- ETF 沒有本益比、月營收和 EPS。
- 搜尋用的台股清單存在 `public/data/stocks.json`，來自證交所和櫃買中心的每日行情和公司基本資料，也包含 ETF，一檔一行。有新上市或改名時執行 `npm run update-stocks`。

## 資料授權

- **可以公開展示**：上面「開放資料」表格列出的項目，都採[政府資料開放授權條款第 1 版](https://data.gov.tw/license)。條款要求標明來源，沒有標明就視為沒有取得授權，所以網頁左下角和 `data` 分支的說明都不能移除。
- **不能公開展示**：上市股票的三大法人買賣超。證交所 2026-02-03 [回覆](https://data.gov.tw/suggests/137032)，這是對外販售的資料，沒有授權開放。
- **不能直接公開展示**：FinMind 的[條款](https://finmind.github.io/Disclaimer/)說明，公開展示或再散布須另取得來源機關授權。公開版由訪客的瀏覽器直接查詢，網站不存檔也不轉送，所以不能用它的歷史資料補進 `data` 分支。`history` 資料夾同樣不能提交到 git，也不能放進 `public`，否則會跟著公開版發布。
- **證交所網站的其他資料**：[使用條款](https://www.twse.com.tw/zh/terms/use.html)要求事前書面同意，已授權政府資料開放平臺的資料除外。
- **不能用程式抓取**：證交所基本市況報導的 ETF 即時淨值（`mis.twse.com.tw`）。使用條款禁止用自動程式下載，所以只放連結。
- **只在本機使用**：投信投顧公會的淨值、費用和持股。網站只標示「版權所有」，沒有說明能否再利用，所以不能放進公開版，查詢也要維持很低的次數。
- **尚未確認**：開始累積之前的歷史資料能否公開展示，要問證交所。沒有取得授權前，公開的網站只有累積的部分。
- 其他要公開的資料集，上線前要逐一確認授權。查詢方式：`https://data.gov.tw/api/v2/rest/dataset/編號`，`license` 是 1 代表第 1 版。
- `tests/public-build.test.mjs` 會實際建置公開版，確認任何公開版都沒有投資組合、本機資料服務和需要 key 的程式，而且 FinMind 的開關沒有打開時，也沒有美股、股利、財報、融資融券和 ETF 比較。不是每個版本都有的畫面要從 `localPages.tsx` 或 `localOnly.ts` 載入，並把 `import.meta.env` 的條件直接寫在 `import()` 前面，建置時才會整個移除。

### 公開網站的歷史資料

使用者希望公開網站也能看到完整歷史。2026-12-25 查證的結果：

- **目前的做法，還沒有得到 FinMind 確認**：由訪客的瀏覽器直接向 FinMind 查詢，網站不存檔也不轉送。FinMind 的[商業使用 Q&A](https://finmind.github.io/CommercialUse/)說明，個人沒有盈利的網站「Sponsor 即可」，[方案頁](https://finmind.github.io/Pricing/)則把非商業的 web／app 也列在免費方案。兩頁說法不同，而且免責聲明要求使用者自行確認來源機關的授權，所以要先寫信到 finmind.tw@gmail.com 確認。2026-12-27 重新查過，規定沒有改變。使用者了解後決定先打開。
- **不可行**：把 FinMind 的資料存成檔案放上網站或 `data` 分支。不論哪個方案，都禁止再散布原始資料。
- **不可行**：購買證交所 [Data E-Shop](https://eshop.twse.com.tw/zh/) 的「每日收盤行情」。「外部使用」只能傳給自己的資訊用戶，公開或放上網路要事前書面同意，違約金 20 萬元。
- **不可行**：TradingView 的免費嵌入圖表不支援台股，實測 `TWSE:2330` 顯示無法使用。
- **沒有歷史**：證交所 OpenAPI 的個股資料都只有最新一期。政府資料開放平臺的「歷史資料專區」是已下架的資料集，不是舊資料。

詢問信的草稿，由使用者自己寄到 finmind.tw@gmail.com：

> 您好，我正在製作一個個人、非營利的台股資訊網站，沒有收費和廣告。想請問：
>
> 1. 可否由訪客的瀏覽器直接呼叫 FinMind API，查詢歷史股價、本益比、月營收和 EPS 並畫成圖表？網站不儲存也不轉送資料，會標示來源為 FinMind，不使用即時和分點資料。
> 2. 這種用途使用免費方案即可，還是需要 Sponsor？如果需要，token 該如何設定才不會公開？
> 3. 是否還需要另外取得臺灣證券交易所的授權？
>
> 謝謝！

技術上可行：2026-12-25 用 github.io 的網址實測，FinMind 的回應是 `Access-Control-Allow-Origin: *`，不限制從哪個網站查詢。

收到 FinMind 回信後，把重點和日期記在這裡。

打開開關的步驟（2026-12-27 已完成）：

1. Settings → Secrets and variables → Actions → Variables 分頁，新增 `PUBLIC_FINMIND`，值是 `true`。
2. Actions → Deploy site → Run workflow，重新建置。改了變數不會自動生效。

要關閉時改成 `false`，再重新建置一次。

- 公開版會查詢台股的股價、分割和減資、除權息、本益比、月營收、財報、融資融券，以及美股股價，不會讀取 `history`，也不會顯示上市股票的三大法人、美股指數和投資組合。上櫃的三大法人只用開放資料。
- 公開版的股價、漲跌和成交量都換算成分割後的單位（`dividends.ts` 的 `toSplitAdjusted`），股利的金額也一起換算（`toSplitAdjustedDividends`）。分割紀錄整個市場一次查完，查不到時股價和股利都維持原本的單位，圖下方的說明會跟著改變。本機版預設顯示原價。兩個版本都可以在「指標」選還原價，2026-12-27 用 439 檔歷史資料比對過，算出來完全相同。
- 分割、股利、資產負債表、融資融券和美股，原本都列為公開版不能有的資料。使用者決定打開後，只在開關打開時放行。
- 美股清單壓縮後約 310 KB，在搜尋框輸入英文字母，或打開內建名稱以外的美股時才下載。
- ETF 比較只載入勾選的 3 檔。50 檔排行一次要查約 100 次，所以只在本機版提供。
- 首頁不查詢。打開一檔台股 3 次，點開本益比、月營收、融資融券、財報各多 1 次，少數減過資的再多 1 次；分割紀錄整個網站只查 1 次。每位訪客用自己的 IP 計算每小時 300 次的額度。用完時改為顯示累積的資料，並說明原因。
- 如果 FinMind 要求使用 Sponsor 的 token，要先關閉開關：公開網頁裡的 token 任何人都看得到，要另外設計。
- 在本機檢查打開後的樣子：設定環境變數 `VITE_PUBLIC_FINMIND=true` 再執行 `npm run build` 和 `npm run preview`。

## 累積資料的方式

1. `scripts/update-data.ts` 下載最新一期，存進 `data` 資料夾。每個交易日、每個月或每一季一個檔，舊檔案通常不再改寫，git 才不會快速變大。
2. `scripts/build-stock-files.ts` 把 `data` 轉成 `public/data/twse/代號.json`，一檔股票一個檔，瀏覽器只載入正在看的那一檔。這些檔案不提交到 git。
   另外產生 `quotes.json`（全市場最新報價）、`market.json`（大盤、類股、除權息預告）和 `screener.json`（選股）。
3. 網站由 `src/lib/market.ts` 決定使用哪個來源。

本機版啟動時，以及之後每隔 3 小時以上重新打開網頁時，會自己下載最新的開放資料到 `local/data`，補上 `data` 分支還沒有的部分。兩邊都有的日期以 `data` 分支為準。

- `data` 資料夾就是 `data` 分支（git worktree），不屬於 `main`。`start.cmd` 啟動時會自動更新，也可以執行 `npm run sync-data`。
- `.github/workflows/update-data.yml` 在台灣時間週一到週五 21:23 執行，隔天 06:47 再補一次。GitHub 的排程常常延遲幾個小時，例如 2026-12-25 21:23 那次到隔天 03:22 才執行。平常不要在本機執行 `npm run update-data`，否則 `data` 資料夾會有未提交的變動，之後可能無法自動更新。
- 重複執行不會產生重複資料。下載失敗、日期不合理，或有數值的股票比前一次少一成以上時，保留原本的資料。月營收和 EPS 是各公司陸續公布，所以逐檔合併，不刪除已經存好的公司。
- CSV 可以更正已經存好的資料，OpenAPI 只補缺少的部分。
- 上櫃的資料放在 `data/tpex`，和上市分開，日期和筆數才能各自檢查。
- 每個交易日約增加 170 KB，一年約 42 MB。
- 資料檔都是一筆一行，方便閱讀和比對，查詢次數和投資組合備份除外。`data` 分支的表格由 `store.ts` 的 `serialize` 產生，其他檔案用 `toText`。
- `npm run build` 建置的是公開版，沒有上市股票的三大法人。在本機建置時預設不會查詢 FinMind，GitHub 上由 `PUBLIC_FINMIND` 決定。`npm run dev` 和 `start.cmd` 是本機版。三種版本（`local`、`open`、`public`）由 `src/lib/source.ts` 控制，哪些分頁和網址可以打開寫在 `route.ts`。

## 本機的歷史資料

`npm run save-history` 從 FinMind 下載每檔股票的完整歷史，存成 `history/代號.json`，包含股價、本益比、月營收、單季 EPS、損益表、三大法人、除權息和減資。

- 全部約 2,400 檔、13,000 次查詢，約需 50 小時。下載期間電腦不能休眠。
- 順序是成交金額較大的 30 檔上市 ETF、其他上市股票、上櫃股票。已經存好的會略過，所以可以隨時中斷再接著下載。額度用完時會自動等待。
- 舊檔案缺少後來新增的項目時，只補缺少的部分。
- 指定代號會重新下載，例如 `npm run save-history 2330 0050`。急著看的股票可以先這樣下載。
- 存檔之後的新資料由累積的證交所資料和 FinMind 補上，不必定期重新下載。
- `history` 和 `local` 都不會透過 git 同步。另一台電腦要重新下載，或直接複製整個資料夾。

## 本機資料服務

`npm run dev` 時，`vite.config.ts` 會載入 `scripts/local-service.ts`，在開發伺服器加上 `/api`：

| 網址 | 用途 |
|---|---|
| `GET /api/finmind` | 查詢 FinMind 並存檔。只接受 `finmind-cache.ts` 列出的資料種類 |
| `GET /api/saved` | 已經存檔的代號，用在 ETF 清單 |
| `GET`、`PUT /api/portfolio` | 讀取和寫入投資組合的本機備份 |
| `GET /api/services` | 設定了哪些 key。只回答有或沒有，不傳出 key |
| `POST /api/ask` | 向 Gemini 提問，見 `gemini.ts` |
| `GET /api/us` | 美股財報、EPS、除息日和 ETF 資料，見 `alpha-vantage.ts` |
| `GET /api/etf`、`/api/etf-details`、`/api/etf-table` | 台股 ETF 的淨值、費用和持股，見 `etf-funds.ts` |

- 只接受這台電腦、同一個網站發出的連線。用手機連線時會被拒絕，原因和做法見下面的「在手機上使用」。
- 每日資料已經有應有的最後一天時，不會再查詢。
- 改了 `scripts` 或它用到的 `src/lib` 檔案，開發伺服器會自動重新啟動。

`local` 資料夾只存在這台電腦，不提交：`finmind`（查詢結果）、`usage`（查詢次數）、`data`（開放資料）、`etf`（公會資料）、`alphavantage`（美股資料和查詢次數）、`backup`（投資組合備份）。除了 `backup` 都可以刪除，會重新下載；`backup` 不要刪。

### API key

放在專案資料夾的 `.env`，格式見 `.env.example`。這個檔案不提交，key 由 `scripts/env.ts` 讀取，只在本機資料服務使用，網頁讀不到。改好後重新整理網頁就會生效。

- **Gemini**（`GEMINI_API_KEY`）：用 Interactions API，`store: false` 不把對話存在 Google。先用 `gemini-helium`，次數用完時改用 `gemini-3.5-flash-lite`。
- **Alpha Vantage**（`ALPHA_VANTAGE_KEY`）：免費方案每天 25 次、每秒 1 次。沒有設定時，美股不顯示本益比、每股盈餘、財報和 ETF 資料的分頁。`OVERVIEW` 是付費項目，不要使用。

### 台股 ETF 的公會資料

- 查詢頁是 ASP.NET 表單，要先打開頁面取得隱藏欄位再送出，格式見 `etf-funds.ts`。一次回傳所有基金，所以同一天或同一個月只查一次。
- `IN2106` 每日淨值，附有 ETF 代號和基金統編。投資國外的 ETF 晚一天公布。
- `IN2211` 費用率。選「全年」時，第一次送出只會切換年份，要用回傳的頁面再送一次，才是全年合計。
- `IN2629` 每月前十大持股。只有基金名稱，用去掉警語的名稱對應到 `IN2106`。
- 投資國外的 ETF 不計算折溢價：台股收盤時當天的美股還沒開盤，直接相比會把之後的漲跌當成折溢價。

### 在手機上使用

第一種已經可以使用，第二種還沒有啟用，要由使用者決定：

1. **公開版**：手機打開公開網站的網址就能看。沒有投資組合，其他差別見 `README.md`。
2. **同一個 Wi-Fi**：要讓開發伺服器接受區域網路的連線，並放寬本機資料服務的限制。同一個網路上的任何人都能看到網站和投資組合備份，所以要先加上密碼之類的保護。

## 程式架構

| 位置 | 內容 |
|---|---|
| `src/App.tsx` | 上方搜尋列、整體版面，依網址決定顯示哪個畫面 |
| `src/components/*Page.tsx` | 中間視窗的主要畫面：`HomePage`、`StockPage`、`EtfPage`、`PortfolioPage`、`ScreenerPage`、`RecurringPage`（定期定額）、`DividendPage`（股利行事曆） |
| `src/components/MarketDetail.tsx` | 從首頁各區塊點進來的詳細內容：`IndexPage`（指數和匯率）、`RankingPage`、`SectorPage`、`UpcomingPage`、`WatchlistPage`。新的區塊也要能點開 |
| `src/components/SidePanel.tsx` | 左側。清單分別是 `WatchlistPanel`、`EtfPanel`、`PortfolioPanel`，授權文字在 `About` |
| `src/components/*Section.tsx` | 個股頁的分頁，大多使用 `SectionFrame` 切換圖表和表格 |
| `src/components` 圖表 | `PriceChart`（K 線，Lightweight Charts）、`LineChart`（多條折線）、`MiniChart`（長條圖和單一折線） |
| `src/lib/route.ts` | 網址格式和個股頁有哪些分頁，例如 `#2330/revenue`、`#AAPL`、`#/etf`、`#/index/twse`、`#/sectors/半導體` |
| `src/lib/markets.ts` | 市場、幣別和交易單位。台股代號以數字開頭，美股以英文開頭 |
| `src/lib/directory.ts` | 所有股票的名稱和市場。美股清單用到時才載入 |
| `src/lib/market.ts` | 決定每種資料從哪裡來，並合併來源。畫面和「問 AI」都從這裡載入 |
| `src/lib/useStock.ts`、`useSeries.ts`、`usePortfolio.ts` | 載入一檔股票、幾檔股票的還原價、投資組合的損益 |
| `src/lib/source.ts`、`localPages.tsx`、`localOnly.ts` | 區分本機版，以及有沒有打開 FinMind 開關的公開版 |
| `src/lib/finmind.ts`、`finmindUs.ts` | FinMind 的欄位名稱和資料特例，其他檔案不碰 FinMind 的格式 |
| `src/lib/stockFile.ts`、`historyFile.ts`、`siteFiles.ts` | 專案裡各種檔案的格式，`scripts` 也使用同一份定義 |
| `src/lib/dividends.ts`、`performance.ts`、`etf.ts` | 還原價、區間報酬、回落和 ETF 比較 |
| `src/lib/portfolio*.ts`、`fees.ts`、`tradeCsv.ts` | 損益和 XIRR、市值走勢、補登建議、占比分析、手續費和稅、CSV 匯入 |
| `src/lib/recurring.ts`、`dividendPlan.ts` | 定期定額試算、全年股利估算 |
| `src/lib/storage.ts`、`settings.ts`、`watchlists.ts`、`portfolioStore.ts` | 存在瀏覽器的設定和資料 |
| `src/lib/aiTopics.ts`、`aiPrompt.ts`、`questions.ts`、`askAi.ts` | 「問 AI」的內容、文字、建議問題，以及向 Gemini 提問 |
| `src/lib/usFundamentals.ts`、`etfFacts.ts`、`services.ts` | 美股財報和 ETF 資料的格式，以及設定了哪些 key |
| `.github/workflows` | `update-data.yml` 每天更新資料，`deploy.yml` 建置並發布網站 |
| `scripts` | 在電腦或 GitHub Actions 上執行的程式，不會進到網頁。`open-data.ts` 是要下載哪些開放資料，`parse-*.ts` 是欄位格式，`store.ts` 是存檔規則 |
| `tests` | 測試 |

- 個股頁新增分頁時：在 `finmind.ts` 加查詢和格式轉換，並在 `finmind-cache.ts` 允許這個資料集，再到 `market.ts`、`history.ts` 和 `useStock.ts` 加資料，在 `route.ts` 加分頁，最後做一個 `*Section.tsx` 放進 `StockPage`。要讓 AI 也看到，就一併加進 `promptData.ts` 和 `aiPrompt.ts`。
- 版面有三種寬度：1180 px 以上是三欄；以下「問 AI」改成從右側滑出；760 px 以下左側清單變成橫向一列，整頁一起捲動。改版面後，1366×641 的筆電畫面也要確認不必捲動。
- `scripts` 是 TypeScript，由 Node.js 直接執行，不必編譯，也不使用任何套件。`tests` 是 `.mjs`，沒有型別檢查。
- 顏色都定義在 `styles.css` 的變數，新增顏色時要同時加深色版，測試會檢查。畫在 canvas 的 K 線圖用 `colors.ts` 的 `resolveColor` 讀取。

## 圖表

- K 線圖使用 Lightweight Charts，其他圖表使用自製的 `MiniChart` 和 `LineChart`。
- Lightweight Charts 的授權要求標示 TradingView：圖上的標誌，以及左下角的版權文字和連結都不能移除。
- 比較用的五個顏色檢查過色盲也能分辨。線尾都標出名稱，並附表格，不只靠顏色。
- 依台股慣例紅漲綠跌。上漲用空心、下跌用實心，漲跌另加箭頭和正負號，不靠顏色也能分辨。

## AI 分析

1. 第一版（已完成）：「問 AI」欄，把股票、ETF 比較或投資組合的數據和提問整理好，由訪客貼到自己的 AI 工具。本機版設定 key 後由 Gemini 直接回答，每次提問都附上數據和最近三次問答。第一個問題會附上數據，追問時預設只複製問題。某一項資料載入失敗時，會在文字裡寫明，請 AI 不要推測。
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
| `npm run update-data` | 下載最新的開放資料到 `data` 資料夾，平常由 GitHub Actions 執行。加上 `-- --local` 改存到 `local/data` |
| `npm run update-stocks` | 更新搜尋用的股票清單 |
| `npm run save-history` | 從 FinMind 下載歷史資料到 `history` 資料夾，可以指定代號 |
| `npm run audit` | 抽查已存檔的資料，和官方開放資料比對，不查詢 FinMind。可以指定檔數和亂數種子 |

## 兩台電腦或兩個帳號輪流開發

- 開始前：`git pull --ff-only`，再開新的對話，讓工具讀到最新的交接內容。如果 `package-lock.json` 有變動，再執行 `npm install`。
- 離開前：更新「目前進度」，提交並推送。推送到 `main` 會更新公開網站，所以做到一半的內容先推送到另外的分支。
- `package-lock.json` 要提交；`node_modules` 和 `.env` 不提交。
- 換電腦、換帳號或換開發工具時，對話紀錄都可能看不到，重要決定都要寫進這份文件。
