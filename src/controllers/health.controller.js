import asyncHandler from '../utils/asyncHandler.js';
import { isDbConnected } from '../config/db.js';

/** Liveness/readiness probe for the hosting platform and deployment checks. */
export const health = asyncHandler(async (req, res) => {
  res.json({
    success: true,
    status: 'ok',
    service: 'greenbasket-api',
    db: isDbConnected() ? 'connected' : 'disconnected',
    uptimeSeconds: Math.round(process.uptime()),
    time: new Date().toISOString(),
  });
});
