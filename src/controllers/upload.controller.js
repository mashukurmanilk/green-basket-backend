import asyncHandler from '../utils/asyncHandler.js';
import { uploadImage } from '../services/upload.js';

/** POST /api/uploads/image — server-side upload keeps the host key private. */
export const image = asyncHandler(async (req, res) => {
  const result = await uploadImage(req.body.image);
  res.status(201).json({ success: true, message: 'Image uploaded', ...result });
});
