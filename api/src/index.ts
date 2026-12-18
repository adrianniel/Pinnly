import 'dotenv/config'
import cors from 'cors'
import express, { type NextFunction, type Request, type Response } from 'express'
import { db } from './db.js'

const app = express()
const port = Number(process.env.PORT) || 4000
const origins = (process.env.CORS_ORIGINS ?? 'http://localhost:3000')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean)

// Behind Hostinger's reverse proxy: the client's address and https come from it (one hop).
app.set('trust proxy', 1)
// Only the listed web origins, and with cookies: sign-in sessions ride on them.
app.use(cors({ origin: origins, credentials: true }))
app.use(express.json())

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'pinnly-api' })
})

// Whether the database answers, for checking the setup.
app.get('/health/db', async (_req, res) => {
  try {
    const [row] = await db.$queryRaw<{ name: string; version: string }[]>`SELECT DATABASE() AS name, VERSION() AS version`
    res.json({ ok: true, database: row?.name, version: row?.version })
  } catch (err) {
    console.error('database check failed:', err)
    res.status(503).json({ ok: false, error: 'database unavailable' })
  }
})

// Anything else: JSON, not Express's HTML page.
app.use((_req: Request, res: Response) => {
  res.status(404).json({ ok: false, error: 'not found' })
})

// A handler that threw: logged here, never sent to the client.
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error('request failed:', err)
  if (res.headersSent) return
  res.status(500).json({ ok: false, error: 'server error' })
})

const server = app.listen(port, () => {
  console.log(`pinnly-api listening on http://localhost:${port}`)
})

// Restarts and redeploys: finish the requests in flight, then let the database go.
let stopping = false
const stop = (signal: string) => {
  if (stopping) return
  stopping = true
  console.log(`${signal}: shutting down`)
  // If something hangs, don't wait forever.
  setTimeout(() => process.exit(1), 10_000).unref()
  server.close(() => {
    db.$disconnect().finally(() => process.exit(0))
  })
}
process.on('SIGTERM', () => stop('SIGTERM'))
process.on('SIGINT', () => stop('SIGINT'))
