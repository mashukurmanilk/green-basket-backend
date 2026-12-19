import { Router } from 'express';
import * as uploads from '../controllers/upload.controller.js';
import verifyToken from '../middleware/verifyToken.js';
import { validateBody } from '../middleware/validate.js';
import { uploadImageSchema } from '../validation/upload.schema.js';

const router = Router();

router.post('/image', verifyToken, validateBody(uploadImageSchema), uploads.image);

export default router;
