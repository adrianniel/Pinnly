import { PrismaMariaDb } from '@prisma/adapter-mariadb'
import { PrismaClient } from './generated/prisma/client.js'

/*
 * The database: MariaDB, locally on 127.0.0.1:3307 (see .env.example) and on
 * Hostinger in production. One client for the whole app.
 */
const url = process.env.DATABASE_URL
if (!url) throw new Error('DATABASE_URL is not set: copy .env.example to .env')

export const db = new PrismaClient({ adapter: new PrismaMariaDb(url) })
