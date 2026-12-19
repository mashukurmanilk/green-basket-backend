import { z } from 'zod';
import { str, passwordField } from './helpers.js';

const emailField = str(z.string().trim().email('Enter a valid email address').max(120));

// Accepts "manager" / "manager" / "Store Manager" and always normalises to a
// safe role — a client sending "admin" is downgraded to a normal user.
const roleField = z
  .string()
  .transform((value) => (value.toLowerCase().includes('manager') ? 'manager' : 'user'))
  .default('user');

const photoUrlField = str(
  z
    .string()
    .trim()
    .max(500)
    .refine((value) => value === '' || /^https?:\/\//.test(value), 'Photo URL must start with http:// or https://')
    .optional()
    .default(''),
);

export const registerSchema = z.object({
  name: str(z.string().trim().min(2, 'Name is too short').max(80)),
  email: emailField,
  photoURL: photoUrlField,
  password: passwordField,
  role: roleField,
});

export const loginSchema = z.object({
  email: emailField,
  password: str(z.string().min(1, 'Password is required').max(100)),
});

export const googleSchema = z.object({
  idToken: str(z.string().min(20, 'Invalid Google token').max(4000)),
  role: roleField,
});

export const forgotSchema = z.object({ email: emailField });

export const resetSchema = z.object({
  token: str(z.string().min(20, 'Invalid reset token').max(200)),
  password: passwordField,
});

export const updateMeSchema = z
  .object({
    name: str(z.string().trim().min(2, 'Name is too short').max(80)).optional(),
    photoURL: str(
      z
        .string()
        .trim()
        .max(500)
        .refine((value) => value === '' || /^https?:\/\//.test(value), 'Photo URL must start with http:// or https://')
        .optional(),
    ),
    password: passwordField.optional(),
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: 'Provide at least one field to update',
  });
