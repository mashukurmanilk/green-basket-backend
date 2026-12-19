import { Router } from 'express';
import * as users from '../controllers/user.controller.js';
import { validateBody } from '../middleware/validate.js';
import verifyToken from '../middleware/verifyToken.js';
import { updateMeSchema } from '../validation/auth.schema.js';

const router = Router();

router.patch('/me', verifyToken, validateBody(updateMeSchema), users.updateMe);

export default router;
