import asyncHandler from '../utils/asyncHandler.js';
import User from '../models/User.js';
import { hashPassword } from '../utils/password.js';

/** ADM-4 / MGR-5 / profile: whitelisted self-update only. */
export const updateMe = asyncHandler(async (req, res) => {
  const { name, photoURL, password } = req.body;
  const user = await User.findById(req.user._id).select('+passwordHash');

  if (name !== undefined) user.name = name;
  if (photoURL !== undefined) user.photoURL = photoURL;
  if (password !== undefined) user.passwordHash = await hashPassword(password);

  await user.save();

  res.json({ success: true, message: 'Profile updated', user: user.toPublicJSON() });
});
