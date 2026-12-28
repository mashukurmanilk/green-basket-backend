// Loads .env before anything else reads process.env (safe to import anywhere).
import 'dotenv/config';

const readNumber = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const readBool = (value, fallback = false) => {
  if (value === undefined || value === '') return fallback;
  return ['true', '1', 'yes'].includes(String(value).toLowerCase());
};

const trimTrailingSlash = (value) => String(value).replace(/\/+$/, '');

const nodeEnv = process.env.NODE_ENV || 'development';
const port = readNumber(process.env.PORT, 8000);

export const env = Object.freeze({
  nodeEnv,
  isProd: nodeEnv === 'production',
  port,
  mongodbUri: process.env.MONGODB_URI,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  clientUrl: trimTrailingSlash(process.env.CLIENT_URL),
  extraClientUrls: (process.env.CLIENT_URLS || '')
    .split(',')
    .map((entry) => trimTrailingSlash(entry.trim()))
    .filter(Boolean),
  serverUrl: trimTrailingSlash(process.env.SERVER_URL || `http://localhost:${port}`),
  // Comma-separated nameservers, honoured only when system DNS discovery fails.
  dnsServers: (process.env.DNS_SERVERS || '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean),
  deliveryCharge: readNumber(process.env.DELIVERY_CHARGE, 60),
  lowStockThreshold: readNumber(process.env.LOW_STOCK_THRESHOLD, 5),
  sslcommerz: {
    storeId: process.env.SSLCOMMERZ_STORE_ID || '',
    storePassword: process.env.SSLCOMMERZ_STORE_PASSWORD || '',
    isLive: readBool(process.env.SSLCOMMERZ_IS_LIVE, false),
  },
  gemini: {
    apiKey: process.env.GEMINI_API_KEY || '',
    model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
  },
  imgbbApiKey: process.env.IMGBB_API_KEY || '',
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: readNumber(process.env.SMTP_PORT, 587),
    secure: readBool(process.env.SMTP_SECURE, false),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.MAIL_FROM || 'GreenBasket <no-reply@greenbasket.local>',
  },
  // Google OAuth web client (Google Identity Services → ID token verification).
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID || '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
  },
  firebase: {
    serviceAccountJson: process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '',
    projectId: process.env.FIREBASE_PROJECT_ID || '',
  },
});

/** Fails fast in production when critical secrets were not provided. */
export function assertProductionEnv() {
  if (!env.isProd) return;
  const missing = [];
  if (!process.env.JWT_SECRET) missing.push('JWT_SECRET');
  if (!process.env.MONGODB_URI) missing.push('MONGODB_URI');
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }
}
