import { env } from '../config/env.js';

/**
 * Central error handler. Every error leaves the API as:
 * { success: false, message, details? }
 */
export default function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  let statusCode = error.statusCode || error.status || 500;
  let message = error.message || 'Something went wrong on our end';
  let details = error.details;

  if (error.name === 'ZodError') {
    statusCode = 400;
    message = 'Validation failed';
    details = error.issues?.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
  } else if (error.name === 'ValidationError') {
    statusCode = 400;
    message = Object.values(error.errors).map((entry) => entry.message).join(', ');
  } else if (error.name === 'CastError') {
    statusCode = 400;
    message = `Invalid value for ${error.path}`;
  } else if (error.code === 11000) {
    statusCode = 409;
    const field = Object.keys(error.keyValue || {})[0] || 'field';
    message = `A record with that ${field} already exists`;
  } else if (
    ['MongoNetworkError', 'MongoServerSelectionError', 'MongooseServerSelectionError'].includes(error.name)
  ) {
    statusCode = 503;
    message = 'Database unavailable, please try again shortly';
  } else if (error.type === 'entity.parse.failed') {
    statusCode = 400;
    message = 'Malformed JSON in request body';
  } else if (error.type === 'entity.too.large') {
    statusCode = 413;
    message = 'Request body is too large';
  }

  if (statusCode >= 500) {
    console.error(`[error] ${req.method} ${req.originalUrl}`, error);
  } else if (!env.isProd) {
    console.warn(`[warn] ${req.method} ${req.originalUrl} -> ${statusCode}: ${message}`);
  }

  res.status(statusCode).json({
    success: false,
    message,
    ...(details ? { details } : {}),
  });
}
