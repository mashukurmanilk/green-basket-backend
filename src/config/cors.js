import { env } from './env.js';

const devOrigins = [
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
