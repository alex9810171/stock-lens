// 本機資料服務，附在開發伺服器裡，網址是 /api。只在本機版使用，不會進到公開版。
// 只接受這台電腦的連線和固定的資料種類。
import type { IncomingMessage, ServerResponse } from 'node:http'
import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'
import { asRecord } from '../src/lib/json.ts'
import { createUsData, US_DATA_FOLDER } from './alpha-vantage.ts'
import { buildSiteData, DATA_FOLDERS } from './build-stock-files.ts'
import { readKeys } from './env.ts'
import { createEtfFacts, ETF_FOLDER } from './etf-funds.ts'
import { CACHE_FOLDER, createFinmindCache, ServiceError } from './finmind-cache.ts'
import { createUsage, USAGE_FOLDER } from './finmind-usage.ts'
import { askGemini } from './gemini.ts'
import { updateOpenData } from './open-data.ts'
import { BACKUP_FOLDER, readBackup, writeBackup } from './portfolio-backup.ts'

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/

/** 連線來自這台電腦，而且不是其他網站的網頁發出的 */
export function isLocalRequest(request: Pick<IncomingMessage, 'headers' | 'socket'>): boolean {
  const { host = '', 'sec-fetch-site': site } = request.headers
  return (
    LOOPBACK.has(request.socket.remoteAddress ?? '') &&
    LOCAL_HOST.test(host) &&
    (site === undefined || site === 'same-origin' || site === 'none')
  )
}

function send(response: ServerResponse, status: number, body: unknown) {
  response.statusCode = status
  response.setHeader('Content-Type', 'application/json; charset=utf-8')
  response.setHeader('Cache-Control', 'no-store')
  response.end(JSON.stringify(body))
}

const BODY_LIMIT = 5_000_000

async function readJson(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length
    if (size > BODY_LIMIT) throw new ServiceError(413, '內容太大。')
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new ServiceError(400, '內容不是 JSON。')
  }
}

type Handler = (url: URL, request: IncomingMessage) => Promise<unknown>

export function createLocalService(handlers: Record<string, Handler>) {
  return async (request: IncomingMessage, response: ServerResponse) => {
    try {
      if (!isLocalRequest(request)) throw new ServiceError(403, '只接受這台電腦的連線。')
      const url = new URL(request.url ?? '/', 'http://localhost')
      const handler = handlers[`${request.method} ${url.pathname}`]
      if (!handler) throw new ServiceError(404, '沒有這項服務。')
      send(response, 200, await handler(url, request))
    } catch (error) {
      const status = error instanceof ServiceError ? error.status : 500
      const message = error instanceof Error ? error.message : String(error)
      if (status === 500) console.error(error)
      send(response, status, { error: message })
    }
  }
}

const HISTORY_FOLDER = fileURLToPath(new URL('../history', import.meta.url))

/** 資料夾裡有哪些代號的檔案 */
const listCodes = async (folder: string) =>
  (await readdir(folder).catch(() => []))
    .filter((name) => name.endsWith('.json'))
    .map((name) => name.slice(0, -'.json'.length))

/** 已經存在這台電腦、不必花查詢次數就能看的股票 */
const listSaved = async () => ({
  tw: await listCodes(HISTORY_FOLDER),
  us: await listCodes(join(CACHE_FOLDER, 'USStockPrice')),
})

const REFRESH_HOURS = 3

/**
 * 在背景下載最新的開放資料，存在 local/data。
 * 不用計時器：啟動時和讀取報價時才檢查，距離上次不到 3 小時就略過。
 */
function createRefresher() {
  const file = join(DATA_FOLDERS[1]!, 'market.json')
  let running = false
  let checkedAt = 0
  return async () => {
    if (running || Date.now() - checkedAt < REFRESH_HOURS * 3_600_000) return
    running = true
    checkedAt = Date.now()
    try {
      const saved = await stat(file).then(({ mtimeMs }) => mtimeMs, () => 0)
      if (Date.now() - saved < REFRESH_HOURS * 3_600_000) return
      await updateOpenData(DATA_FOLDERS[1]!, { log: () => {}, warn: console.warn })
      await buildSiteData()
    } catch (error) {
      console.warn('更新開放資料失敗，使用原有的資料：', error)
    } finally {
      running = false
    }
  }
}

export function localService(): Plugin {
  return {
    name: 'stock-lens-local-service',
    // 只有 npm run dev 會執行
    apply: 'serve',
    configureServer(server) {
      const readFinmind = createFinmindCache({
        folder: CACHE_FOLDER,
        usage: createUsage(USAGE_FOLDER, 'site'),
      })
      const readUsData = createUsData({
        folder: US_DATA_FOLDER,
        key: async () => (await readKeys()).alphaVantage,
      })
      const etfFacts = createEtfFacts({ folder: ETF_FOLDER })
      const service = createLocalService({
        // 只回報有沒有設定，不傳出 key
        'GET /services': async () => {
          const { gemini, alphaVantage } = await readKeys()
          return { gemini: gemini !== undefined, usData: alphaVantage !== undefined }
        },
        'POST /ask': async (_, request) => {
          const { gemini, geminiModel } = await readKeys()
          const { input } = asRecord(await readJson(request))
          return askGemini(input, { key: gemini, model: geminiModel })
        },
        'GET /us': ({ searchParams }) =>
          readUsData(searchParams.get('function') ?? '', searchParams.get('symbol') ?? ''),
        'GET /etf': ({ searchParams }) => etfFacts.nav(searchParams.get('code') ?? ''),
        'GET /etf-details': ({ searchParams }) => etfFacts.details(searchParams.get('code') ?? ''),
        'GET /etf-table': () => etfFacts.table(),
        'GET /finmind': ({ searchParams }) =>
          readFinmind(
            searchParams.get('dataset') ?? '',
            searchParams.get('data_id') ?? '',
            searchParams.get('start_date') ?? '',
          ),
        'GET /saved': listSaved,
        'GET /portfolio': () => readBackup(BACKUP_FOLDER),
        'PUT /portfolio': async (_, request) => {
          await writeBackup(BACKUP_FOLDER, await readJson(request))
          return { saved: true }
        },
      })
      server.middlewares.use('/api', (request, response) => void service(request, response))

      const refresh = createRefresher()
      void refresh()
      server.middlewares.use('/data/quotes.json', (_request, _response, next) => {
        void refresh()
        next()
      })
    },
  }
}
