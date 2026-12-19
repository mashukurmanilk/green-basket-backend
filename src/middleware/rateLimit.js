import rateLimit, { ipKeyGenerator } from 'express-rate-limit';

const jsonHandler = (req, res, next, options) =>
  res.status(429).json({ success: false, message: options.message });

// E2E tests make many auth calls from one IP — keep the limiter active but
// effectively unbounded so repeated test runs never trip it.
const isTest = process.env.NODE_ENV === 'test';

/** Brute-force protection for register / login / password reset routes. */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: isTest ? 10_000 : 30,
  legacyHeaders: false,
  message: 'Too many attempts, please try again after 15 minutes',
  handler: jsonHandler,
});

/** Keeps a single user from burning the Gemini quota. */
export const aiLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: isTest ? 10_000 : 20,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?._id?.toString() || ipKeyGenerator(req.ip),
  message: 'The assistant is receiving too many requests. Please slow down and try again shortly.',
  handler: jsonHandler,
});
