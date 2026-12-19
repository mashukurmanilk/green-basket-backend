import 'dotenv/config';
import app from './src/app.js';
import { connectDB } from './src/config/db.js';
import { env, assertProductionEnv } from './src/config/env.js';

async function start() {
  try {
    assertProductionEnv();
    await connectDB();
    console.log('MongoDB connected');

    app.listen(env.port, () => {
      console.log(`GreenBasket API listening on ${env.serverUrl} [${env.nodeEnv}]`);
    });
  } catch (error) {
    console.error('Failed to start server:', error.message);
    process.exit(1);
  }
}

start();

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason);
});

process.on('uncaughtException', (error) => {
  console.error('Uncaught exception:', error);
  process.exit(1);
});
