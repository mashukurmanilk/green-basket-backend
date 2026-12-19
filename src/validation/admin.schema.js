import { z } from 'zod';
import { str, idParams, pagination } from './helpers.js';

export const managerStatusSchema = z.object({
  isActive: z.preprocess(
    (value) => (typeof value === 'string' ? ['true', '1'].includes(value.toLowerCase()) : value),
    z.boolean(),
  ),
});

export const managerListQuerySchema = z.object({
  q: str(z.string().trim().max(100).optional()),
});

export const transactionQuerySchema = pagination({ page: 1, limit: 20, maxLimit: 100 }).extend({
  status: str(z.enum(['Paid', 'Unpaid']).optional()),
});

export { idParams as managerParams };
