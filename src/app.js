import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { corsOptions } from './config/cors.js';
import { connectDB, isDbConnected } from './config/db.js';
import { env } from './config/env.js';
import routes from './routes/index.js';
import notFound from './middleware/notFound.js';
import errorHandler from './middleware/errorHandler.js';
import { health } from './controllers/health.controller.js';

const app = express();

// Render / Vercel sit behind a proxy: trust the first hop for rate limiting.
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors(corsOptions));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Serverless runtimes (e.g. Vercel) import `src/app.js` directly without
// running `index.js`, so ensure the cached MongoDB connection is established
// before handling API or health requests.
app.use(async (req, res, next) => {
  if (req.path === '/') return next();
  if (!isDbConnected() && env.mongodbUri) {
    try {
      await connectDB();
    } catch (error) {
      console.error('[db] Connection failed:', error.message);
    }
  }
  return next();
});

app.get('/', (req, res) => {
  res.json({ success: true, name: 'GreenBasket API', version: '1.0.0', docs: '/api/health' });
});

// Hosting platforms often ping /health directly.
app.get('/health', health);

app.use('/api', routes);
app.use('/api', notFound);
app.use(errorHandler);

export default app;
