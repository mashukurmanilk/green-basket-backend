import { z } from 'zod';
import { str, objectId, idParams, boolish, pagination } from './helpers.js';
import { ORDER_STATUSES } from '../utils/constants.js';

const priceField = z.coerce.number().min(0.01, 'Price must be greater than 0');

const productFields = {
  name: str(z.string().trim().min(2, 'Product name is too short').max(120)),
  description: str(z.string().trim().max(2000).optional().default('')),
  categoryId: objectId,
  imageUrl: str(z.string().trim().max(1000).optional().default('')),
  unit: str(z.string().trim().min(1, 'Unit is required').max(40)),
  price: priceField,
  discountPrice: z.coerce.number().min(0).nullable().optional(),
  stock: z.coerce.number().int().min(0, 'Stock cannot be negative').default(0),
  isActive: boolish(true),
};

export const productCreateSchema = z.object(productFields);

export const productUpdateSchema = z
  .object({
    name: str(z.string().trim().min(2, 'Product name is too short').max(120)).optional(),
    description: str(z.string().trim().max(2000)).optional(),
    categoryId: objectId.optional(),
    imageUrl: str(z.string().trim().max(1000)).optional(),
    unit: str(z.string().trim().min(1).max(40)).optional(),
    price: priceField.optional(),
    discountPrice: z.coerce.number().min(0).nullable().optional(),
    stock: z.coerce.number().int().min(0, 'Stock cannot be negative').optional(),
    isActive: boolish(),
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: 'Provide at least one field to update',
  });

export const managerProductQuerySchema = pagination({ page: 1, limit: 12, maxLimit: 50 }).extend({
  q: str(z.string().trim().max(100).optional()),
  category: str(z.string().trim().max(60).optional()),
  stock: str(z.enum(['available', 'low', 'out']).optional()),
});

export const managerOrdersQuerySchema = pagination({ page: 1, limit: 20, maxLimit: 50 }).extend({
  status: str(z.enum(ORDER_STATUSES).optional()),
});

export const orderStatusSchema = z.object({
  status: str(z.enum(ORDER_STATUSES)),
});

export const storeUpdateSchema = z
  .object({
    name: str(z.string().trim().min(2, 'Store name is too short').max(100)).optional(),
    address: str(z.string().trim().max(300)).optional(),
    logo: str(z.string().trim().max(1000)).optional(),
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: 'Provide at least one field to update',
  });

export { idParams as productParams };
