import { z } from 'zod';
import { objectId, cartItemParams } from './helpers.js';

export const addToCartSchema = z.object({
  productId: objectId,
  qty: z.coerce.number().int().min(1, 'Quantity must be at least 1').max(999).default(1),
});

export const updateCartItemSchema = z.object({
  qty: z.coerce.number().int().min(1, 'Quantity must be at least 1').max(999),
});

export { cartItemParams };
