import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from './env.js';

// The connection promise is cached globally so serverless / warm invocations reuse it.
let connectionPromise = globalThis.__greenbasketDb || null;

const LOOPBACK_DNS = new Set(['127.0.0.1', '::1']);

/**
 * Node's resolver (c-ares) reads nameservers from the OS, and on Windows that
 * means GetAdaptersAddresses() exclusively — resolv.conf is never consulted.
 * When that discovery yields nothing usable, c-ares silently falls back to
 * 127.0.0.1 where no resolver is listening, and the SRV/TXT lookups behind
 * mongodb+srv:// die with `querySrv ECONNREFUSED`.
 *
 * DNS_SERVERS is opt-in and only applied when discovery produced no usable
 * server, so a healthy machine behaves exactly as before.
 */
function applyDnsServers() {
  const discovered = dns.getServers();
  const usable = discovered.filter((server) => !LOOPBACK_DNS.has(server));
  if (usable.length > 0) return;

  const found = discovered.join(', ') || 'no servers';
  if (env.dnsServers.length > 0) {
    dns.setServers(env.dnsServers);
    console.warn(`[db] system DNS discovery returned ${found}; using DNS_SERVERS=${env.dnsServers.join(',')}`);
  } else {
    console.warn(
      `[db] system DNS discovery returned ${found}; set DNS_SERVERS to override (SRV lookups for mongodb+srv:// fail otherwise)`,
    );
  }
}

export function connectDB() {
  if (!env.mongodbUri) {
    return Promise.reject(new Error('MONGODB_URI environment variable is not set'));
  }

  if (!connectionPromise) {
    applyDnsServers();
    mongoose.set('strictQuery', true);
    connectionPromise = mongoose
      .connect(env.mongodbUri, {
        bufferCommands: false,
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 10000,
        autoIndex: true,
      })
      .then((instance) => instance.connection);

    // Allow a fresh attempt after a failed connection (cold start, DB restart).
    connectionPromise.catch(() => {
      connectionPromise = null;
      globalThis.__greenbasketDb = null;
    });
    globalThis.__greenbasketDb = connectionPromise;
  }
  return connectionPromise;
}

export async function disconnectDB() {
  await mongoose.disconnect();
  connectionPromise = null;
  globalThis.__greenbasketDb = null;
}

export function isDbConnected() {
  return mongoose.connection.readyState === 1;
}
