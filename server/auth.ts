import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { createNotification, db } from './db.ts';
import { verifyFirebaseIdToken, type VerifiedFirebaseUser } from './firebaseAdmin.ts';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  hashPassword,
  hashToken,
  resolveFirebaseAccountRole,
  verifyPassword,
} from './authUtils.ts';

export {
  BOOTSTRAP_ADMIN_EMAIL,
  hashPassword,
  hashToken,
  resolveFirebaseAccountRole,
  verifyPassword,
};

export interface AuthUser {
  id: number;
  full_name: string;
  email: string;
  phone: string;
  role: 'admin' | 'customer';
  is_active: number;
  email_verified: number;
  wallet_balance: number;
  firebase_uid?: string | null;
  auth_provider?: string;
  created_at: string;
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
  firebaseUser?: VerifiedFirebaseUser;
  sessionTokenHash?: string;
  authViaCookie?: boolean;
}

const SESSION_COOKIE_NAME = 'idleb_session';
const SESSION_TTL_DAYS = 30;

export function createSession(userId: number): { token: string; expiresAt: string } {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const expiresAtDate = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
  const expiresAt = expiresAtDate.toISOString();

  db.prepare(`
    INSERT INTO sessions (token_hash, user_id, expires_at)
    VALUES (?, ?, ?)
  `).run(tokenHash, userId, expiresAt);

  return { token, expiresAt };
}

export function deleteSession(tokenHash: string): void {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}

function isHttpsRequest(req?: Request): boolean {
  if (!req) return true;
  if (req.secure) return true;
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') {
    return true;
  }
  return false;
}

export function setSessionCookie(res: Response, token: string, req?: Request): void {
  const maxAgeSeconds = SESSION_TTL_DAYS * 24 * 60 * 60;
  const secureAttrs = isHttpsRequest(req)
    ? '; Secure; SameSite=None; Partitioned'
    : '; SameSite=Lax';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly${secureAttrs}`
  );
}

export function clearSessionCookie(res: Response, req?: Request): void {
  const secureAttrs = isHttpsRequest(req)
    ? '; Secure; SameSite=None; Partitioned'
    : '; SameSite=Lax';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly${secureAttrs}`
  );
}

function parseCookie(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const k = pair.slice(0, idx).trim();
    const v = pair.slice(idx + 1).trim();
    if (k === name) {
      try {
        return decodeURIComponent(v);
      } catch {
        return v;
      }
    }
  }
  return null;
}

type DbUserRow = AuthUser & { firebase_uid?: string | null; auth_provider?: string };

function mapUserRow(row: DbUserRow): AuthUser {
  return {
    id: row.id,
    full_name: row.full_name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    is_active: row.is_active,
    email_verified: row.email_verified,
    wallet_balance: Number(row.wallet_balance ?? 0),
    firebase_uid: row.firebase_uid ?? null,
    auth_provider: row.auth_provider || 'local',
    created_at: row.created_at,
  };
}

export function resolveOrCreateUserFromFirebase(
  decoded: VerifiedFirebaseUser,
  overrides?: { full_name?: string; phone?: string }
): { user: AuthUser | null; disabled?: boolean; conflict?: string } {
  const cleanEmail = decoded.email.trim().toLowerCase();
  const cleanName = (overrides?.full_name || decoded.name || cleanEmail.split('@')[0] || 'مستخدم')
    .trim()
    .slice(0, 120);
  const cleanPhone = (overrides?.phone || '').trim().slice(0, 40);

  let row = db.prepare(`
    SELECT id, full_name, email, phone, role, is_active, email_verified, wallet_balance, firebase_uid, auth_provider, created_at
    FROM users
    WHERE firebase_uid = ?
  `).get(decoded.uid) as DbUserRow | undefined;

  if (!row) {
    const byEmail = db.prepare(`
      SELECT id, full_name, email, phone, role, is_active, email_verified, wallet_balance, firebase_uid, auth_provider, created_at
      FROM users
      WHERE LOWER(email) = ?
    `).get(cleanEmail) as DbUserRow | undefined;

    if (byEmail) {
      // Prevent account takeover: only link existing account by email if email is verified in Firebase
      if (!decoded.emailVerified && byEmail.firebase_uid !== decoded.uid) {
        return {
          user: null,
          conflict: 'يرجى تأكيد البريد الإلكتروني أولاً لربط الحساب المسجل مسبقاً.',
        };
      }
      row = byEmail;
    }
  }

  if (row) {
    if (!row.is_active) {
      return { user: null, disabled: true };
    }

    const nextRole = resolveFirebaseAccountRole(cleanEmail, decoded.emailVerified, row.role);
    const nextEmailVerified = row.email_verified || (decoded.emailVerified ? 1 : 0);
    const nextProvider =
      row.auth_provider && row.auth_provider !== 'local' && row.auth_provider !== decoded.providerId
        ? 'mixed'
        : decoded.providerId;
    const nextPhone = !row.phone && cleanPhone ? cleanPhone : row.phone;
    const nextName =
      overrides?.full_name && overrides.full_name.trim().length >= 2
        ? cleanName
        : row.full_name || cleanName;

    db.prepare(`
      UPDATE users SET
        firebase_uid = COALESCE(firebase_uid, ?),
        role = ?,
        email_verified = ?,
        auth_provider = ?,
        phone = ?,
        full_name = ?,
        updated_at = datetime('now')
      WHERE id = ?
    `).run(decoded.uid, nextRole, nextEmailVerified, nextProvider, nextPhone, nextName, row.id);

    const updated = db.prepare(`
      SELECT id, full_name, email, phone, role, is_active, email_verified, wallet_balance, firebase_uid, auth_provider, created_at
      FROM users WHERE id = ?
    `).get(row.id) as DbUserRow;
    return { user: mapUserRow(updated) };
  }

  const initialRole = resolveFirebaseAccountRole(cleanEmail, decoded.emailVerified, null);
  const info = db.prepare(`
    INSERT INTO users (
      full_name, email, phone, password_hash, role, is_active, email_verified,
      wallet_balance, firebase_uid, auth_provider
    )
    VALUES (?, ?, ?, 'firebase-managed', ?, 1, ?, 0, ?, ?)
  `).run(
    cleanName,
    cleanEmail,
    cleanPhone,
    initialRole,
    decoded.emailVerified ? 1 : 0,
    decoded.uid,
    decoded.providerId
  );

  const newUserId = Number(info.lastInsertRowid);
  if (initialRole === 'customer') {
    createNotification({
      targetRole: 'admin',
      type: 'customer',
      title: 'تسجيل عميل جديد',
      message: `انضم العميل ${cleanName} (${cleanEmail}) عبر ${decoded.providerId === 'google.com' ? 'Google' : 'البريد الإلكتروني'}.`,
    });
  }

  const inserted = db.prepare(`
    SELECT id, full_name, email, phone, role, is_active, email_verified, wallet_balance, firebase_uid, auth_provider, created_at
    FROM users WHERE id = ?
  `).get(newUserId) as DbUserRow;
  return { user: mapUserRow(inserted) };
}

export function attachAuth(req: AuthedRequest, _res: Response, next: NextFunction): void {
  void (async () => {
    const authHeader = req.headers.authorization;
    let token: string | null = null;
    let viaCookie = false;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    } else {
      const cookieToken = parseCookie(req.headers.cookie, SESSION_COOKIE_NAME);
      if (cookieToken) {
        token = cookieToken;
        viaCookie = true;
      }
    }

    if (!token) {
      next();
      return;
    }

    // 1) Try local SQLite session token first
    const tokenHash = hashToken(token);
    const row = db.prepare(`
      SELECT u.id, u.full_name, u.email, u.phone, u.role, u.is_active, u.email_verified,
             u.wallet_balance, u.firebase_uid, u.auth_provider, u.created_at, s.expires_at
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?
    `).get(tokenHash) as (DbUserRow & { expires_at: string }) | undefined;

    if (row) {
      if (new Date(row.expires_at).getTime() < Date.now() || !row.is_active) {
        db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
        next();
        return;
      }

      req.user = mapUserRow(row);
      req.sessionTokenHash = tokenHash;
      req.authViaCookie = viaCookie;
      next();
      return;
    }

    // 2) Try Firebase ID token from Authorization: Bearer <jwt>
    if (!viaCookie && token.split('.').length === 3) {
      const decoded = await verifyFirebaseIdToken(token);
      if (decoded) {
        const resolved = resolveOrCreateUserFromFirebase(decoded);
        if (resolved.user) {
          req.user = resolved.user;
          req.firebaseUser = decoded;
        }
      }
    }

    next();
  })().catch(() => {
    next();
  });
}

export function verifyCsrfForCookieMutations(req: AuthedRequest, res: Response, next: NextFunction): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return next();
  }
  if (!req.authViaCookie) {
    return next();
  }
  const hasCustomHeader = req.headers['x-requested-with'] === 'IDLEB-GAMS-SPA';
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;

  let originMatchesHost = false;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      originMatchesHost = originHost === host;
    } catch {
      originMatchesHost = false;
    }
  }

  if (!hasCustomHeader && !originMatchesHost) {
    res.status(403).json({ error: 'طلب غير مصرح به (تحقق الحماية من التزوير)' });
    return;
  }
  next();
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'يرجى تسجيل الدخول للمتابعة' });
    return;
  }
  next();
}

export function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'يرجى تسجيل الدخول للمتابعة' });
    return;
  }
  if (req.user.role !== 'admin') {
    res.status(403).json({ error: 'غير مصرح لك بالوصول إلى لوحة التحكم الإدارية' });
    return;
  }
  next();
}
