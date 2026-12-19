import { Router } from 'express';
import * as payments from '../controllers/payment.controller.js';
import verifyToken from '../middleware/verifyToken.js';
import { validateBody } from '../middleware/validate.js';
import { z } from 'zod';
import { objectId } from '../validation/helpers.js';

const router = Router();

const initSchema = z.object({ orderId: objectId });

router.post('/init', verifyToken, validateBody(initSchema), payments.init);

// SSLCommerz posts AND redirects to these URLs — handle both verbs.
router.get('/success', payments.success);
router.post('/success', payments.success);
router.get('/fail', payments.fail);
router.post('/fail', payments.fail);
router.get('/cancel', payments.cancel);
router.post('/cancel', payments.cancel);
router.post('/ipn', payments.ipn);

export default router;
