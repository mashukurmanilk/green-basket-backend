import { z } from 'zod';
import mongoose from 'mongoose';
import { validatePassword } from '../utils/password.js';

/** Query/body values may arrive as arrays when repeated (?q=a&q=b). */
export const str = (schema) =>
  z.preprocess((value) => (Array.isArray(value) ? value[0] : value), schema);

export const objectId = z
  .string()
  .refine((value) => mongoose.Types.ObjectId.isValid(value), 'Invalid id');

export const idParams = z.object({ id: objectId });
export const cartItemParams = z.object({ productId: objectId });

/**
 * Boolean query/body flag that accepts true/false, "true"/"false", 1/0.
 * @param {boolean} [defaultValue] returned when the value is absent
 */
export const boolish = (defaultValue) =>
  z.preprocess(
    (value) => {
      if (value === undefined || value === null || value === '') {
        return defaultValue === undefined ? undefined : defaultValue;
      }
      const raw = Array.isArray(value) ? value[0] : value;
      if (typeof raw === 'boolean') return raw;
      return ['true', '1', 'yes'].includes(String(raw).toLowerCase());
    },
    defaultValue === undefined ? z.boolean().optional() : z.boolean(),
  );

/** Password field with the assignment's policy (≥6 chars, 1 upper, 1 lower). */
export const passwordField = z
  .string()
  .max(100, 'Password is too long')
  .superRefine((value, ctx) => {
    for (const message of validatePassword(value)) {
      ctx.addIssue({ code: 'custom', message });
    }
  });

export const pagination = (defaults = { page: 1, limit: 12, maxLimit: 50 }) =>
  z.object({
    page: z.coerce.number().int().min(1).default(defaults.page),
    limit: z.coerce.number().int().min(1).max(defaults.maxLimit).default(defaults.limit),
  });
