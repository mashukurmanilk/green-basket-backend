# AGENTS.md

GreenBasket backend: single-package Express 5 + MongoDB (Mongoose 9) API, ESM (`"type": "module"`), Node. No monorepo, no CI, no linter/formatter/typechecker, no test framework.

## Commands

```bash
npm run dev              # nodemon index.js (port 8000, override with PORT)
npm start                # production start
npm run seed             # idempotent demo data — needs a reachable MONGODB_URI
npm run smoke            # the only test: full E2E against in-memory MongoDB
node scripts/schema-check.mjs   # Zod schema sanity checks (NOT an npm script)
```

- Verification order: `node scripts/schema-check.mjs` → `npm run smoke`. There is no per-test or per-file filter; `smoke` is all-or-nothing and takes the whole journey (auth → RBAC → CRUD → cart → checkout → order flow → admin stats).
- `smoke` is self-contained: it starts `MongoMemoryServer` and sets `MONGODB_URI`, `JWT_SECRET`, `NODE_ENV=test`, etc. **before** importing any app module, so it needs no `.env`. Do not reorder those assignments above the `await import('../src/app.js')` line — `src/config/env.js` freezes `process.env` at first import. Optional-integration keys are blanked with `''` (never `delete`) — `dotenv` only fills keys that are absent, so deleting would let a local `.env` repopulate them and turn the 503 assertions into live calls.
- `scripts/schema-check.mjs` has a stale header saying it's "deleted after running"; it is committed and referenced by the README. Keep it.
- `seed` creates demo logins (see README "Seeded credentials"), e.g. `admin@greenbasket.test` / `Admin1234`.

## Architecture

- Entry: `index.js` → `src/app.js` (exports the Express instance; `index.js` only adds `connectDB` + `listen`). `src/app.js` mounts everything under `/api` plus `/` and `/health`.
- Request flow: `src/routes/*` (one file per feature, mounted in `src/routes/index.js`; routes wire middleware chains) → `src/controllers/*` (thin) → `src/services/*` (business logic: pricing, stock, checkout, SSLCommerz, aggregations, Gemini, mail, uploads).
- Cross-cutting: `src/middleware/` (`verifyToken`, `requireRole`, `validate`, rate limits, `errorHandler`, `notFound`), Zod schemas in `src/validation/`, helpers in `src/utils/` (`ApiError`, `asyncHandler`, `jwt`, password policy).
- New endpoint checklist: route file + register in `src/routes/index.js` → validation schema → controller → service. Wrap async handlers with `asyncHandler`; throw `ApiError`.

## Conventions (differ from defaults)

- **Response envelope everywhere**: errors are `{ success: false, message, details? }` via `errorHandler`; successes include `success: true`. Match this in new code.
- **Query params are strings**: Zod schemas coerce (`page`, `limit`, prices, booleans). Validate through `validate` middleware rather than reading `req.query` raw.
- **Role strings are exact**: `Admin` / `Store Manager` / `Customer` (also accepted from clients as lowercase/`user` and downgraded by schema — check `src/validation/auth.schema.js` before changing). Order status enum lives in `src/validation/manager.schema.js`; `Cancelled` is only reachable from permitted prior states.
- **Business rules enforced server-side**: single-store cart, server-computed pricing (subtotal → discount → flat `DELIVERY_CHARGE` → total), atomic stock that can't go negative. Don't move pricing/stock math into controllers or the client.
- `src/app.js` sets `trust proxy: 1` (Render/Vercel) — required for `express-rate-limit` to work behind a proxy.

## Environment & ops gotchas

- `.env` is gitignored; `.env.example` documents every var. `assertProductionEnv()` only hard-fails on missing `JWT_SECRET`/`MONGODB_URI` when `NODE_ENV=production`.
- Optional integrations (SSLCommerz, Gemini, ImgBB, SMTP, Firebase) are unset by default and must degrade to a clear `503` — never make them hard requirements.
- `SERVER_URL` drives SSLCommerz callback URLs; `CLIENT_URL`/`CLIENT_URLS` form the CORS allow-list (`src/config/cors.js`). Redirects land on `{CLIENT_URL}/payment/{success|failed|cancelled}`.
- Mongoose connection is cached on `globalThis` (`src/config/db.js`) for serverless warm starts; failed attempts reset the cache. Use `disconnectDB()` in teardown.
- On Windows Node's resolver (c-ares) reads nameservers **only** from `GetAdaptersAddresses()` — `resolv.conf` is never consulted. When discovery yields nothing it silently falls back to `127.0.0.1`, so `mongodb+srv://` dies with `querySrv ECONNREFUSED`. `connectDB()` applies `DNS_SERVERS` (comma-separated, documented in `.env.example`) only when the discovered list is loopback-only; leave it unset on a healthy machine.
- Never commit `.env`. Full API surface, feature list and deployment notes: `README.md`.
