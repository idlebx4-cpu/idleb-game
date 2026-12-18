import crypto from 'node:crypto';

export const BOOTSTRAP_ADMIN_EMAIL = 'idlebx4@gmail.com';

export function resolveFirebaseAccountRole(
  email: string,
  emailVerified: boolean,
  existingRole?: 'admin' | 'customer' | null
): 'admin' | 'customer' {
  if (emailVerified && email.trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL) {
    return 'admin';
  }
  if (existingRole === 'admin') {
    return 'admin';
  }
  return 'customer';
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex || !/^[0-9a-f]+$/i.test(keyHex)) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}
