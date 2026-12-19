import { Router } from 'express';
import * as categories from '../controllers/category.controller.js';

const router = Router();

router.get('/', categories.list);

export default router;
