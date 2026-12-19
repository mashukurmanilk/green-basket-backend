import mongoose from 'mongoose';
import { env } from './env.js';

// The connection promise is cached globally so serverless / warm invocations reuse it.
let connectionPromise = globalThis.__greenbasketDb || null;

export function connectDB() {
  if (!connectionPromise) {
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
