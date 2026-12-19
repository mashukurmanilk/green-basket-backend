import { z } from 'zod';
import { str, objectId, boolish, pagination } from './helpers.js';

/** Public shop query: combinable filters + sorting + pagination (Challenge 2 & 4). */
export const productListQuerySchema = pagination({ page: 1, limit: 12, maxLimit: 50 }).extend({
  q: str(z.string().trim().max(100).optional()),
  category: str(z.string().trim().max(60).optional()),
  store: str(objectId.optional()),
  minPrice: z.coerce.number().min(0).optional(),
  maxPrice: z.coerce.number().min(0).optional(),
  inStock: boolish(),
  onOffer: boolish(),
  sort: str(z.enum(['newest', 'price_asc', 'price_desc', 'discount']).default('newest')),
});
