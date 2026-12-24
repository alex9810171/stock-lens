# 累積的證交所開放資料

這個分支只放資料，由 `main` 分支的 `scripts/update-data.ts` 產生，請不要手動修改。每個檔案是一個交易日、一個月或一季，一檔股票一行。

| 檔案 | 每一行的欄位 |
|---|---|
| `prices/年/日期.json` | 代號、開盤、最高、最低、收盤（元）、成交量（股）、漲跌（元）。沒有成交價時是 `null` |
| `valuations/年/日期.json` | 代號、本益比、股價淨值比、殖利率（%）。沒有本益比時是 `null` |
| `revenue/月份.json` | 代號、當月營收、去年同月營收（千元） |
| `eps/季度.json` | 代號、從年初累計到該季的基本每股盈餘（元） |

`revenue` 的第一個月取自下一個月資料裡的「上月營收」，所以沒有去年同月營收。

## 資料來源與授權

金融監督管理委員會證券期貨局（臺灣證券交易所）2026 年起：

- [個股日成交資訊](https://data.gov.tw/dataset/11549)
- [個股日本益比、殖利率及股價淨值比](https://data.gov.tw/dataset/11764)
- [上市公司每月營業收入彙總表](https://data.gov.tw/dataset/18420)
- [上市公司各產業EPS統計資訊](https://data.gov.tw/dataset/20756)

此開放資料依政府資料開放授權條款 (Open Government Data License) 進行公眾釋出，使用者於遵守本條款各項規定之前提下，得利用之。

政府資料開放授權條款：https://data.gov.tw/license
