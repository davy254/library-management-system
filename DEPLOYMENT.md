# Deployment

| Part | Host | URL |
|---|---|---|
| API (NestJS) | Render web service | https://library-management-system-4l4k.onrender.com |
| Client (React + Vite) | Render static site | https://library-management-system-frontend-l5xa.onrender.com |
| Database | Supabase PostgreSQL | session pooler, port 5432 |

## How it is deployed

### API
- Root directory `api`; build `npm ci && npx prisma generate && npm run build`; start `npm run start:prod`.
- Health check path `/health`: a public route that answers `{"status":"ok"}` and never queries the database.
- Environment variables: `NODE_VERSION`, `DATABASE_URL`, `JWT_SECRET`, `MPESA_ENV`, `MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET`, `MPESA_SHORTCODE`, `MPESA_PASSKEY`, `MPESA_CALLBACK_BASE_URL`, `MPESA_CALLBACK_SECRET`. Real values live only in the Render dashboard; `api/.env.example` lists the names.

### Client
- Root directory `client`; build `npm ci && npm run build`; publish directory `dist`.
- `VITE_API_URL` points at the API and is read at build time.
- A rewrite rule `/*` → `/index.html` lets the router handle deep links.

### Database
- Migrations are applied from a developer machine with `npx prisma migrate deploy` (the pre-deploy command is not available on free instances). The seed is `npx tsx prisma/seed.ts` and is safe to repeat.
- A librarian account is created by registering and changing `role` to `LIBRARIAN` in the Supabase table editor.

### Releasing
Pushes to `main` redeploy both services. CI (unit tests, e2e tests, builds) runs on every push, and `main` requires a pull request with passing checks.

## Issues resolved

| Problem | Cause | Fix |
|---|---|---|
| Tests failed with `Must use import to load ES Module` | Nest 12 is ES-module only; Jest can load it only on Node 24.9+ | Declared `engines.node >= 24.9.0`, pinned `NODE_VERSION=24` on Render and in CI |
| Render's health check would fail | `GET /` is behind the login guard and answers 401 | Added a public `GET /health` with its own tests, and set it as the health check path |
| Database requests timed out under load | Connection pool and transaction limits were too tight | Pool settings, longer transaction limits, `Promise.all` for list queries and shutdown hooks (PR `fix/api-db-connection-timeouts`) |
| Refreshing a client page gave 404 | A static host only knows real files | Added the `/* → /index.html` rewrite rule |
| Client called the wrong API after deploy | `VITE_API_URL` is baked in at build time | Set it in the static site's environment and redeploy |


## Known limitations
- Free instances spin down when idle, so the first request after a quiet period is slow. A payment callback can arrive while the API is waking up.
- The database connection uses `ssl: { rejectUnauthorized: false }`, which skips certificate verification.
- CORS allows every origin.
- The M-Pesa callback secret is part of the URL, so it can appear in hosting logs.
- A token stays valid until it expires (one hour) even if the account is deleted or its role changes.
- Two simultaneous bookings or approvals are serialised by a database row lock. That was checked manually with concurrent requests, not by the automated tests.