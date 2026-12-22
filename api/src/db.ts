import { PrismaMariaDb } from '@prisma/adapter-mariadb'
import { Prisma, PrismaClient } from './generated/prisma/client.js'

/*
 * The database: MariaDB, locally on 127.0.0.1:3307 (see .env.example) and on
 * Hostinger in production. One client for the whole app.
 */
const url = process.env.DATABASE_URL
if (!url) throw new Error('DATABASE_URL is not set: copy .env.example to .env')

export const db = new PrismaClient({ adapter: new PrismaMariaDb(url) })

const TRIES = 6

/**
 * Several changes together, or none. When two of these block each other, the
 * database stops one and undoes it: that one is run again, after a short wait.
 * So `run` may run more than once: only the database should change in it.
 */
export async function transact<T>(run: (tx: Prisma.TransactionClient) => Promise<T>, isolationLevel?: Prisma.TransactionIsolationLevel): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await db.$transaction(run, { isolationLevel })
    } catch (err) {
      if (i === TRIES || !(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== 'P2034') throw err
      await new Promise((r) => setTimeout(r, Math.random() * 25 * 2 ** i))
    }
  }
}
