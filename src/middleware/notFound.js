import ApiError from '../utils/ApiError.js';

/** Unknown /api routes end here so clients always get JSON, never HTML. */
export default function notFound(req, res, next) {
  next(ApiError.notFound(`Cannot ${req.method} ${req.originalUrl}`));
}
