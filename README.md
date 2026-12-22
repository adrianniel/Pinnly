# Pinnly

**Your Personal Wall for Everyone's Words**

Everyone gets their own wall where others can pin notes. Grew out of the pinboard on
[nieladrian.vercel.app/board](https://nieladrian.vercel.app/board).

## Structure

| Folder | What |
| ------ | ---- |
| `web/` | Next.js (TypeScript, Tailwind, App Router) |
| `api/` | Express 5 + Prisma 7 (MySQL/MariaDB) |

In development; not deployed yet.

## Local development

```bash
# API (http://localhost:4000)
cd api
cp .env.example .env   # then fill in DATABASE_URL
npm install
npm run prisma:generate
npm run prisma:deploy  # makes the tables
npm run dev
npm test               # uses the local database, and cleans up after itself

# Web (http://localhost:3000)
cd web
npm install
npm run dev
```

The web needs the API running: it reaches it at `/api` on its own address
(`API_URL` says where the API really is; the default is `http://localhost:4000`).

No email provider is set up yet, so sign-up and password codes are printed in
the terminal where the API runs.
