import ApiError from '../utils/ApiError.js';

function toApiError(error) {
  const details = error.issues?.map((issue) => ({
    path: issue.path.join('.'),
    message: issue.message,
  }));
  return ApiError.badRequest('Validation failed', details);
}

export function validateBody(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body ?? {});
    if (!result.success) return next(toApiError(result.error));
    req.body = result.data;
    return next();
  };
}

// Express 5 exposes req.query as a read-only getter, so parsed values live on req.validatedQuery.
export function validateQuery(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.query ?? {});
    if (!result.success) return next(toApiError(result.error));
    req.validatedQuery = result.data;
    return next();
  };
}

export function validateParams(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.params ?? {});
    if (!result.success) return next(toApiError(result.error));
    req.validatedParams = result.data;
    return next();
  };
}
