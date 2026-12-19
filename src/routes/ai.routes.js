import { Router } from 'express';
import * as ai from '../controllers/ai.controller.js';
import verifyToken from '../middleware/verifyToken.js';
import { aiLimiter } from '../middleware/rateLimit.js';
import { validateBody } from '../middleware/validate.js';
import { chatSchema } from '../validation/ai.schema.js';

const router = Router();

router.use(verifyToken);
router.post('/chat', aiLimiter, validateBody(chatSchema), ai.chat);

export default router;
