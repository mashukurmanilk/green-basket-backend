import crypto from 'node:crypto';
import asyncHandler from '../utils/asyncHandler.js';
import ApiError from '../utils/ApiError.js';
import User from '../models/User.js';
import Store from '../models/Store.js';
import { signToken } from '../utils/jwt.js';
import { hashPassword, comparePassword } from '../utils/password.js';
import { sendMail, isConfigured as isMailConfigured } from '../services/mail.js';
import { verifyGoogleIdToken } from '../services/googleAuth.js';
import { env } from '../config/env.js';

const normaliseEmail = (email) => String(email).toLowerCase().trim();

/** AUTH-1: register with name, email, photo URL, password and role. */
export const register = asyncHandler(async (req, res) => {
  const { name, email, photoURL = '', password, role } = req.body;
  const normalisedEmail = normaliseEmail(email);

  const existing = await User.findOne({ email: normalisedEmail });
  if (existing) throw ApiError.conflict('An account with this email already exists');

  const user = await User.create({
    name,
    email: normalisedEmail,
    photoURL,
    passwordHash: await hashPassword(password),
    role,
    provider: 'local',
  });

  // Decision #1: a Store Manager automatically receives their own store.
  if (role === 'manager') {
    await Store.create({ managerId: user._id, name: `${name}'s Store` });
  }

  res.status(201).json({
    success: true,
    message: 'Registration successful. Please log in to continue.',
    user: user.toPublicJSON(),
  });
});

/** AUTH-3: login issues a JWT; AUTH-8: deactivated accounts are rejected. */
export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email: normaliseEmail(email) }).select('+passwordHash');

  if (!user || !(await comparePassword(password, user.passwordHash))) {
    throw ApiError.unauthorized('Invalid email or password');
  }
  if (!user.isActive) {
    throw ApiError.forbidden('Your account has been deactivated. Please contact the administrator.');
  }

  res.json({
    success: true,
    message: 'Logged in successfully',
    token: signToken(user),
    user: user.toPublicJSON(),
  });
});

/** AUTH-4: verify a Google ID token and issue our own JWT. */
export const googleLogin = asyncHandler(async (req, res) => {
  const { idToken, role } = req.body;
  const profile = await verifyGoogleIdToken(idToken);
  if (!profile.email) throw ApiError.unauthorized('The Google account has no email address');

  const email = normaliseEmail(profile.email);
  let user = await User.findOne({ email });

  if (!user) {
    user = await User.create({
      name: profile.name || email.split('@')[0],
      email,
      photoURL: profile.picture || '',
      role: role || 'user',
      provider: 'google',
    });
    if (user.role === 'manager') {
      await Store.create({ managerId: user._id, name: `${user.name}'s Store` });
    }
  } else if (!user.isActive) {
    throw ApiError.forbidden('Your account has been deactivated. Please contact the administrator.');
  }

  res.json({
    success: true,
    message: 'Logged in with Google',
    token: signToken(user),
    user: user.toPublicJSON(),
  });
});

/**
 * AUTH-4b: the public Google OAuth client ID so the browser can load
 * Google Identity Services. No secrets cross this boundary — the client
 * ID is public by design (it ships in every page that uses GIS).
 */
export const googleConfig = asyncHandler(async (req, res) => {
  res.json({ success: true, clientId: env.google.clientId || null });
});

/** AUTH-5: emailed single-use reset token, hashed and short-lived. */
export const forgotPassword = asyncHandler(async (req, res) => {
  const user = await User.findOne({ email: normaliseEmail(req.body.email) });
  const message = 'If an account exists for that email, a password reset link has been sent.';

  if (user) {
    const rawToken = crypto.randomBytes(32).toString('hex');
    user.resetTokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    user.resetExpires = new Date(Date.now() + 15 * 60 * 1000);
    await user.save({ validateBeforeSave: false });

    const resetUrl = `${env.clientUrl}/reset-password?token=${rawToken}`;
    const text = `GreenBasket password reset\n\nReset your password within 15 minutes:\n${resetUrl}\n\nIf you did not request this, you can safely ignore this email.`;
    const html = `<p>Hi ${user.name},</p><p>Reset your GreenBasket password within 15 minutes:</p><p><a href="${resetUrl}">Reset my password</a></p><p>If you did not request this, you can safely ignore this email.</p>`;

    try {
      await sendMail({ to: user.email, subject: 'Reset your GreenBasket password', text, html });
    } catch (error) {
      console.error('[auth] Failed to send reset email:', error.message);
    }

    // Local dev without SMTP: surface the link so the flow stays testable.
    if (!env.isProd && !isMailConfigured()) {
      return res.json({ success: true, message, devResetUrl: resetUrl });
    }
  }

  res.json({ success: true, message });
});

/** AUTH-5b: consume the single-use token and set the new password. */
export const resetPassword = asyncHandler(async (req, res) => {
  const { token, password } = req.body;
  const hashed = crypto.createHash('sha256').update(String(token)).digest('hex');
  const user = await User.findOne({ resetTokenHash: hashed, resetExpires: { $gt: new Date() } });

  if (!user) {
    throw ApiError.badRequest('This reset link is invalid or has expired. Please request a new one.');
  }

  user.passwordHash = await hashPassword(password);
  user.resetTokenHash = null;
  user.resetExpires = null;
  await user.save({ validateBeforeSave: false });

  res.json({ success: true, message: 'Password updated. You can now log in.' });
});

/** AUTH-7: the client restores the session with this on every reload. */
export const me = asyncHandler(async (req, res) => {
  res.json({ success: true, user: req.user.toPublicJSON() });
});
