import { env } from './env.js';

const devOrigins = [
  // Next.js dev/prod servers (green-basket-frontend): `next dev` falls back to
  // the next free port when 3000 is taken, so allow the small range.
  'http://localhost:3000',
  'http://localhost:3001',
  'http://localhost:3002',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:3001',
  'http://127.0.0.1:3002',
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:4173',
  'http://127.0.0.1:5173',
];

const allowedOrigins = new Set([
  env.clientUrl,
  ...env.extraClientUrls,
  ...(env.isProd ? [] : devOrigins),
]);

export function isOriginAllowed(origin) {
  // No Origin header means same-origin tooling (curl, Postman, server-to-server).
  return !origin || allowedOrigins.has(origin);
}

export const corsOptions = {
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  origin(origin, callback) {
    callback(null, isOriginAllowed(origin));
  },
};
