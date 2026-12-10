# Pinnly

**Your Personal Wall for Everyone's Words**

Everyone gets their own wall where others can pin notes. Grew out of the pinboard on
[nieladrian.vercel.app/board](https://nieladrian.vercel.app/board).

## Structure

| Folder | What | Deploys to |
| ------ | ---- | ---------- |
| `web/` | Next.js (TypeScript, Tailwind, App Router) | Vercel |
| `api/` | Express 5 + Prisma 7 (MySQL/MariaDB) | Hostinger web app |

## Local development

```bash
# API (http://localhost:4000)
cd api
cp .env.example .env   # then fill in DATABASE_URL
npm install
npm run dev

# Web (http://localhost:3000)
cd web
npm install
npm run dev
```
