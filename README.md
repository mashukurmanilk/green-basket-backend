# GreenBasket — Backend API

Server repository of **GreenBasket**, a smart grocery marketplace and delivery platform that connects customers with neighbourhood grocery stores. This Express + MongoDB API serves the React client with authentication, a product catalogue, server-side carts, checkout with Cash on Delivery or SSLCommerz, order fulfilment workflows, aggregation-driven dashboards and a Gemini-powered shopping assistant.

**Purpose:** Assignment-10 · Category 07 — GreenBasket (Smart Grocery Marketplace & Delivery System).

- **Client repo:** _(add your client repository link)_
- **Live API:** _(add your deployed API URL — e.g. `https://green-basket-api.onrender.com`)_
- **Live site:** _(add your deployed client URL)_

---

## Key Features

- **Authentication & RBAC (Challenge 1)** — custom JWT auth with register / login / Google sign-in / forgot-password reset flow, plus `verifyToken` + `requireRole` middleware for Admin, Store Manager and Customer roles.
- **Catalogue** — advanced search & filtering (Challenge 2): combinable text query, category, store, price range, in-stock and on-offer filters, sorting and pagination (Challenge 4), all server-side in one MongoDB aggregation.
- **Manager workspace** — auto-created store per manager, product CRUD scoped to their own store, image upload through the backend (host key never reaches the client), store profile.
- **Cart & checkout** — server-side per-user cart (single-store per business rule), server-computed pricing (subtotal → discount → flat delivery → total), atomic stock reservation that can never go negative.
- **Payments** — Cash on Delivery and SSLCommerz (sandbox/live) with `init`, `/success`, `/fail`, `/cancel` and IPN callbacks, gateway validation before marking Paid, idempotent finalisation, stock restoration on failure.
- **Order lifecycle** — Pending → Confirmed → Processing → Ready for Delivery → Out for Delivery → Delivered, with Cancelled allowed only from permitted states; full status history.
- **Dashboards (Challenge 3)** — Admin, Store Manager and Customer statistics entirely from MongoDB aggregation pipelines (counters, revenue, orders-per-day series, stock buckets, top products, recent orders).
- **AI grocery assistant** — Gemini endpoint with a grocery-only system prompt, a keyword-matched catalogue injected into the prompt, validated product recommendations and automatic same-category alternatives for out-of-stock suggestions.
- **Hardening** — Helmet, CORS allow-list, rate limiting on auth and AI routes, Zod validation on every payload, hashed single-use reset tokens, consistent JSON error shape, health probe.

## Tech Stack

| Layer | Choice |
| --- | --- |
| Runtime | Node.js (ESM) |
| Web | Express 5 |
| Database | MongoDB + Mongoose 9 |
| Auth | bcryptjs + jsonwebtoken, google-auth-library + firebase-admin (Google ID token verification) |
| Validation | Zod 4 |
| Payments | SSLCommerz gateway API |
| AI | Google Gemini (`@google/genai`) |
| Email | Nodemailer (SMTP) |
| Images | ImgBB (server-side upload) |

### npm Packages

| Package | Role |
| --- | --- |
| `express` | HTTP server, routing and middleware |
| `mongoose` | MongoDB ODM — schemas, indexes, aggregation pipelines |
| `zod` | Validates every request body/query and produces `details[]` |
| `bcryptjs` | Password hashing |
| `jsonwebtoken` | Issues and verifies JWTs |
| `google-auth-library` | Verifies Google ID tokens on `/api/auth/google` (signature + audience) |
| `firebase-admin` | Fallback Google token verification when Firebase is configured |
| `@google/genai` | Google Gemini client for the AI grocery assistant |
| `nodemailer` | Sends forgot-password emails over SMTP |
| `helmet` | Security headers |
| `cors` | Origin allow-list |
| `express-rate-limit` | Brute-force protection on auth and AI routes |
| `dotenv` | Loads `.env` secrets into `process.env` |
| `mongodb-memory-server` _(dev)_ | Ephemeral MongoDB for `npm run smoke` |

## API Surface

| Area | Endpoints |
| --- | --- |
| Ops | `GET /api/health`, `GET /health` |
| Auth | `POST /api/auth/register`, `/login`, `/google`, `/forgot-password`, `/reset-password` · `GET /api/auth/google/config` · `GET /api/auth/me` |
| Users | `PATCH /api/users/me` |
| Catalogue | `GET /api/products` (`q`, `category`, `store`, `minPrice`, `maxPrice`, `inStock`, `onOffer`, `sort`, `page`, `limit`) · `GET /api/products/featured`, `/offers`, `/:id` · `GET /api/categories` · `GET /api/stores` |
| Manager | `GET/PATCH /api/manager/store` · `GET/POST /api/manager/products` · `PATCH/DELETE /api/manager/products/:id` · `GET /api/manager/stats` · `GET /api/manager/orders` · `PATCH /api/manager/orders/:id/status` |
| Uploads | `POST /api/uploads/image` |
| Cart | `GET /api/cart` · `POST /api/cart/items` · `PATCH/DELETE /api/cart/items/:productId` · `DELETE /api/cart` |
| Orders | `POST /api/orders/checkout` · `GET /api/orders/my` · `PATCH /api/orders/:id/cancel` · `GET /api/customer/stats` |
| Payments | `POST /api/payments/init` · `GET/POST /api/payments/success`, `/fail`, `/cancel` · `POST /api/payments/ipn` |
| Admin | `GET /api/admin/stats` · `GET /api/admin/managers` · `PATCH /api/admin/managers/:id/status` · `GET /api/admin/transactions?status=` |
| AI | `POST /api/ai/chat` |

Every error responds as `{ "success": false, "message": "...", "details"?: [...] }`; successful responses include `"success": true`.

## Project Structure

```
src/
  config/        env, cached DB connection, CORS allow-list
  models/        User Store Category Product Cart Order Payment
  routes/        one file per feature, mounts middleware chains
  controllers/   thin request handlers
  services/      pricing, stock, checkout, SSLCommerz, payments, catalogue,
                 stats (aggregations), Gemini, mail, uploads, Google auth
  middleware/    verifyToken, requireRole, validate (Zod), rate limits,
                 errorHandler, notFound
  validation/    Zod schemas per feature
  utils/         ApiError, asyncHandler, jwt, password policy, constants
scripts/
  seed.js        idempotent demo data (admin, managers, stores, categories, products)
  smoke.js       end-to-end API test against an in-memory MongoDB
  schema-check.mjs  Zod schema sanity checks
```

## Getting Started

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
copy .env.example .env        # then edit values

# 3. Seed demo data (needs a reachable MongoDB)
npm run seed

# 4. Start the API (watch mode)
npm run dev                   # or: npm start
```

The server starts on `http://localhost:8000` (override with `PORT`).

### Seeded credentials

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@greenbasket.test` | `Admin1234` |
| Store Manager | `manager@greenbasket.test` | `Manager123` |
| Store Manager 2 | `manager2@greenbasket.test` | `Manager123` |
| Customer | `customer@greenbasket.test` | `Customer123` |

(Override via `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `MANAGER_PASSWORD`, `CUSTOMER_PASSWORD` in `.env`.)

### Environment variables

See [`.env.example`](.env.example) for the full, commented list. Required for production: `MONGODB_URI`, `JWT_SECRET`, `CLIENT_URL`, `SERVER_URL`. Optional integrations (SSLCommerz, Gemini, ImgBB, SMTP, Firebase) degrade gracefully with a clear `503` message when unset.

## npm Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Start with file watching |
| `npm start` | Start for production |
| `npm run seed` | Seed/refresh demo data (idempotent) |
| `npm run smoke` | Run the end-to-end API smoke test (in-memory MongoDB) |
| `node scripts/schema-check.mjs` | Validate all Zod schemas |

## Testing

`npm run smoke` boots an ephemeral in-memory MongoDB, starts the API on a test port and exercises the full journey: register → login → manager product CRUD → catalogue filters → cart → checkout (COD) → order status flow → admin stats → transaction listing → role scoping (a manager cannot touch another store's data).

## Deployment Notes

- Set `CLIENT_URL` to the exact frontend origin and `SERVER_URL` to the public API origin — SSLCommerz callbacks (`/api/payments/success|fail|cancel|ipn`) are built from `SERVER_URL`, and browser redirects land on `{CLIENT_URL}/payment/{success|failed|cancelled}`.
- Keep `SSLCOMMERZ_IS_LIVE=false` until the sandbox flow passes on the deployed URL, then switch to live credentials.
- The app exports the Express instance from `src/app.js` and caches the Mongoose connection globally, so it can be mounted serverless (e.g. a Vercel/Render Node entry) without connection churn.
- Never commit `.env` — it is gitignored; use your host's environment settings in production.

## License

MIT
