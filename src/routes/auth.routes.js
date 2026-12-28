import { Router } from 'express';
import * as auth from '../controllers/auth.controller.js';
import { validateBody } from '../middleware/validate.js';
import { authLimiter } from '../middleware/rateLimit.js';
import verifyToken from '../middleware/verifyToken.js';
import {
  registerSchema,
  loginSchema,
  googleSchema,
  forgotSchema,
  resetSchema,
} from '../validation/auth.schema.js';

const router = Router();

router.post('/register', authLimiter, validateBody(registerSchema), auth.register);
router.post('/login', authLimiter, validateBody(loginSchema), auth.login);
router.get('/google/config', auth.googleConfig);
router.post('/google', authLimiter, validateBody(googleSchema), auth.googleLogin);
router.post('/forgot-password', authLimiter, validateBody(forgotSchema), auth.forgotPassword);
router.post('/reset-password', authLimiter, validateBody(resetSchema), auth.resetPassword);
router.get('/me', verifyToken, auth.me);

export default router;
