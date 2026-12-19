import ApiError from '../utils/ApiError.js';
import { verifyJwt } from '../utils/jwt.js';
import User from '../models/User.js';

/**
 * Verifies the Bearer JWT, loads the fresh user record and rejects
 * deactivated accounts on every protected request (AUTH-8).
 */
export default async function verifyToken(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const [scheme, token] = header.split(' ');

    if (!token || scheme.toLowerCase() !== 'bearer') {
      throw ApiError.unauthorized('Authentication token missing');
    }

    let payload;
    try {
      payload = verifyJwt(token);
    } catch (error) {
      throw ApiError.unauthorized(
        error.name === 'TokenExpiredError'
          ? 'Session expired, please log in again'
          : 'Invalid or expired token',
      );
    }

    const user = await User.findById(payload.id);
    if (!user) throw ApiError.unauthorized('Account no longer exists');
    if (!user.isActive) throw ApiError.forbidden('This account has been deactivated');

    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
}
