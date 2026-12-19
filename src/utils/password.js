import bcrypt from 'bcryptjs';

const BCRYPT_ROUNDS = 10;

export const PASSWORD_RULES = [
  { test: (value) => value.length >= 6, message: 'Must be at least 6 characters long' },
  { test: (value) => /[A-Z]/.test(value), message: 'Must contain at least one uppercase letter' },
  { test: (value) => /[a-z]/.test(value), message: 'Must contain at least one lowercase letter' },
];

/** Returns a list of unmet password rules (empty list means the password is valid). */
export function validatePassword(password) {
  const value = String(password ?? '');
  return PASSWORD_RULES.filter((rule) => !rule.test(value)).map((rule) => rule.message);
}

export async function hashPassword(password) {
  return bcrypt.hash(String(password), BCRYPT_ROUNDS);
}

export async function comparePassword(password, hash) {
  if (!hash) return false;
  return bcrypt.compare(String(password), hash);
}
