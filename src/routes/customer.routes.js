import { Router } from 'express';
import * as orders from '../controllers/order.controller.js';
import verifyToken from '../middleware/verifyToken.js';

const router = Router();

router.get('/stats', verifyToken, orders.customerStats);

export default router;
