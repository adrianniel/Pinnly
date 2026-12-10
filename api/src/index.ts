import 'dotenv/config'
import cors from 'cors'
import express from 'express'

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

app.listen(port, () => {
  console.log(`pinnly-api listening on http://localhost:${port}`)
})
