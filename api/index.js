/**
 * Vercel serverless entry point for the GreenBasket Express API.
 *
 * Vercel imports `src/app.js` directly (not `index.js`, which calls
 * `app.listen()` and is incompatible with serverless). The Express instance
 * is exported as the default handler so Vercel can route requests to it.
 *
 * The MongoDB connection is established lazily on the first request via the
 * middleware in `src/app.js`, and cached globally for warm starts.
 */
import app from "../src/app.js";

export default app;
