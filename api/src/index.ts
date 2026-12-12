import 'dotenv/config'
import cors from 'cors'
import express from 'express'
import { db } from './db.js'

const app = express()
const port = Number(process.env.PORT) || 4000
const origins = (process.env.CORS_ORIGINS ?? 'http://localhost:3000')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean)

app.use(cors({ origin: origins }))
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

app.listen(port, () => {
  console.log(`pinnly-api listening on http://localhost:${port}`)
})
