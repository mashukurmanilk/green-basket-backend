import { z } from 'zod';
import { str, idParams, pagination } from './helpers.js';
import { ORDER_STATUSES } from '../utils/constants.js';

const phoneField = str(
  z
    .string()
    .trim()
    .regex(/^\+?[0-9][0-9\s-]{6,18}$/, 'Enter a valid contact number'),
);

export const checkoutSchema = z.object({
  delivery: z.object({
    name: str(z.string().trim().min(2, 'Name is too short').max(80)),
    phone: phoneField,
    address: str(z.string().trim().min(8, 'Delivery address is too short').max(300)),
  }),
  paymentMethod: str(
    z
      .string()
      .trim()
      .transform((value) => value.toUpperCase())
      .refine((value) => value === 'COD' || value === 'SSLCOMMERZ', 'Payment method must be COD or SSLCommerz')
      .transform((value) => (value === 'SSLCOMMERZ' ? 'SSLCommerz' : 'COD')),
  ),
});

export const orderListQuerySchema = pagination({ page: 1, limit: 10, maxLimit: 50 }).extend({
  status: str(z.enum(ORDER_STATUSES).optional()),
});

export { idParams as cancelParams };
