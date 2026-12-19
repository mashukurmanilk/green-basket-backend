import { Router } from 'express';
import * as products from '../controllers/product.controller.js';
import { validateQuery, validateParams } from '../middleware/validate.js';
import { productListQuerySchema } from '../validation/product.schema.js';
import { idParams } from '../validation/helpers.js';

const router = Router();

router.get('/', validateQuery(productListQuerySchema), products.list);
router.get('/featured', validateQuery(productListQuerySchema), products.featured);
router.get('/offers', validateQuery(productListQuerySchema), products.offers);
router.get('/:id', validateParams(idParams), products.getById);

export default router;
