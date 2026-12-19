import { Router } from 'express';
import * as stores from '../controllers/store.controller.js';

const router = Router();

router.get('/', stores.list);

export default router;
