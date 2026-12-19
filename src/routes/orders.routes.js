import { Router } from 'express';
import * as orders from '../controllers/order.controller.js';
import verifyToken from '../middleware/verifyToken.js';
import { validateBody, validateQuery, validateParams } from '../middleware/validate.js';
import { checkoutSchema, orderListQuerySchema, cancelParams } from '../validation/order.schema.js';

const router = Router();

router.use(verifyToken);

router.post('/checkout', validateBody(checkoutSchema), orders.checkout);
router.get('/my', validateQuery(orderListQuerySchema), orders.myOrders);
router.patch('/:id/cancel', validateParams(cancelParams), orders.cancelOrder);

export default router;
