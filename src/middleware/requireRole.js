import ApiError from '../utils/ApiError.js';

/** Role guard used after verifyToken: requireRole('admin', 'manager'). */
export default function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!roles.includes(req.user.role)) {
      return next(ApiError.forbidden('You do not have permission to perform this action'));
    }
    return next();
  };
}
