// 下載開放資料的最新一期，累積到 data 資料夾（data 分支）。平常由 GitHub Actions 執行。
// 加上 --local 時改存到 local/data，只給這台電腦使用，不會動到 data 分支。
import { DATA_FOLDERS } from './build-stock-files.ts'
import { updateOpenData } from './open-data.ts'

const [branch, local] = DATA_FOLDERS as [string, string]
const failed = await updateOpenData(process.argv.includes('--local') ? local : branch)

// 兩個來源都失敗時回報錯誤，GitHub Actions 才會通知
if (failed.length > 0) process.exitCode = 1
