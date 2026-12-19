import { Router } from 'express';
import * as admin from '../controllers/admin.controller.js';
import verifyToken from '../middleware/verifyToken.js';
import requireRole from '../middleware/requireRole.js';
import { validateBody, validateQuery, validateParams } from '../middleware/validate.js';
import {
  managerStatusSchema,
  managerListQuerySchema,
  transactionQuerySchema,
  managerParams,
} from '../validation/admin.schema.js';

const router = Router();

router.use(verifyToken, requireRole('admin'));

router.get('/stats', admin.stats);
router.get('/managers', validateQuery(managerListQuerySchema), admin.listManagers);
router.patch('/managers/:id/status', validateParams(managerParams), validateBody(managerStatusSchema), admin.setManagerStatus);
router.get('/transactions', validateQuery(transactionQuerySchema), admin.listTransactions);

export default router;
