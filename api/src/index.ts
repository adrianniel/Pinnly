import 'dotenv/config'
import { app } from './app.js'
import { db } from './db.js'

const port = Number(process.env.PORT) || 4000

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
