import cors from 'cors'
import express, { type NextFunction, type Request, type Response } from 'express'
import { admin } from './admin/routes.js'
import { auth } from './auth/routes.js'
import { db } from './db.js'
import { friends } from './friends/routes.js'
import { HttpError, ownOrigin } from './http.js'
import { pay, payHook } from './pay/routes.js'
import { feedback, site } from './site/routes.js'
import { openForAll } from './site/settings.js'
import { photos } from './walls/photos.js'
import { mine } from './walls/mine.js'
import { visits } from './walls/visits.js'

/* The API itself, without listening: index.ts starts it, and the tests use it directly. */
export const app = express()
const origins = (process.env.CORS_ORIGINS ?? 'http://localhost:3000')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean)

// Behind Hostinger's reverse proxy: the client's address and https come from it (one hop).
app.set('trust proxy', 1)
// Only the listed web origins, and with cookies: sign-in sessions ride on them.
app.use(cors({ origin: origins, credentials: true }))
app.use(ownOrigin(origins))
// Reads its own body, and still listens during maintenance: money may be on its way.
app.use('/pay/webhook', payHook)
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

app.use('/admin', admin)
app.use('/photos', photos)
app.use('/site', site)
// From here on, maintenance lets only the team through.
app.use(openForAll)
app.use('/auth', auth)
app.use('/feedback', feedback)
app.use('/friends', friends)
app.use('/pay', pay)
app.use('/wall', mine)
app.use('/walls', visits)

// Anything else: JSON, not Express's HTML page.
app.use((_req: Request, res: Response) => {
  res.status(404).json({ ok: false, error: 'not found' })
})

// A handler that threw. An answer meant for the client goes out as is;
// anything else is logged here and never sent.
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (res.headersSent) return
  if (err instanceof HttpError) {
    res.status(err.status).json({ ok: false, error: err.code, message: err.message })
    return
  }
  // The body wasn't JSON, or was too big.
  const status = (err as { status?: unknown }).status
  if (typeof status === 'number' && status >= 400 && status < 500) {
    res.status(status).json({ ok: false, error: 'bad request' })
    return
  }
  console.error('request failed:', err)
  res.status(500).json({ ok: false, error: 'server error' })
})
