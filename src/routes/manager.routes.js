import { Router } from 'express';
import * as manager from '../controllers/manager.controller.js';
import verifyToken from '../middleware/verifyToken.js';
import requireRole from '../middleware/requireRole.js';
import { validateBody, validateQuery, validateParams } from '../middleware/validate.js';
import {
  productCreateSchema,
  productUpdateSchema,
  productParams,
  managerProductQuerySchema,
  managerOrdersQuerySchema,
  orderStatusSchema,
  storeUpdateSchema,
} from '../validation/manager.schema.js';

const router = Router();

// BR-3: everything below is scoped to the manager's own store on the server.
router.use(verifyToken, requireRole('manager'));

router.get('/store', manager.getStore);
router.patch('/store', validateBody(storeUpdateSchema), manager.updateStore);

router.get('/products', validateQuery(managerProductQuerySchema), manager.listProducts);
router.post('/products', validateBody(productCreateSchema), manager.createProduct);
router.patch('/products/:id', validateParams(productParams), validateBody(productUpdateSchema), manager.updateProduct);
router.delete('/products/:id', validateParams(productParams), manager.deleteProduct);

router.get('/stats', manager.stats);
router.get('/orders', validateQuery(managerOrdersQuerySchema), manager.listOrders);
router.patch('/orders/:id/status', validateParams(productParams), validateBody(orderStatusSchema), manager.updateOrderStatus);

export default router;
