import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { ZipArchive } from 'archiver';
import {
  db,
  DEFAULT_SHAM_CASH_QR_URL,
  UPLOAD_PATHS,
  generateOrderNumber,
  generateTopupNumber,
  getSettingsMap,
  createNotification,
  logAdminActivity,
} from './db.ts';
import {
  type AuthedRequest,
  hashPassword,
  verifyPassword,
  hashToken,
  createSession,
  deleteSession,
  setSessionCookie,
  clearSessionCookie,
  resolveOrCreateUserFromFirebase,
  requireAuth,
  requireAdmin,
} from './auth.ts';
import { verifyFirebaseIdToken } from './firebaseAdmin.ts';
import {
  isAlofoqConfigured,
  fetchAlofoqProfile,
  fetchAlofoqProducts,
  fetchAlofoqContent,
  createAlofoqOrder,
  checkAlofoqOrders,
} from './alofoq.ts';
import {
  computeSellingPrice,
  roundCurrency,
  validateProductQuantity,
  type PricingMode,
} from './pricing.ts';
import { runAlofoqSync, rescheduleAutoSync } from './sync.ts';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

function detectImageExtension(buffer: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return 'png';
  }
  // WEBP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

function saveValidatedImage(file: Express.Multer.File, targetDir: string, urlPrefix: string): string {
  const ext = detectImageExtension(file.buffer);
  if (!ext) {
    throw new Error('نوع الملف غير مدعوم. يُسمح فقط بصور JPG أو PNG أو WEBP.');
  }
  const safeName = `${crypto.randomUUID()}.${ext}`;
  const resolved = path.resolve(targetDir, safeName);
  if (!resolved.startsWith(path.resolve(targetDir) + path.sep)) {
    throw new Error('مسار ملف غير صالح');
  }
  fs.writeFileSync(resolved, file.buffer);
  return `${urlPrefix}/${safeName}`;
}

function slugify(text: string): string {
  const cleaned = text
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
  return cleaned || `cat-${Date.now()}`;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

async function executeAlofoqOrderFulfillment(order: {
  id: number;
  user_id: number;
  order_number: string;
  order_uuid: string;
  product_name: string;
  external_product_id: number | null;
  quantity: number;
  total_cost: number;
  total_price: number;
  customer_inputs_json: string;
}): Promise<void> {
  if (!order.external_product_id) return;

  let customerParams: Record<string, string> = {};
  try {
    customerParams = JSON.parse(order.customer_inputs_json || '{}');
  } catch {
    customerParams = {};
  }

  const apiResult = await createAlofoqOrder({
    externalProductId: order.external_product_id,
    qty: order.quantity,
    customerParams,
    orderUuid: order.order_uuid,
  });

  if (apiResult.ok) {
    const actualCost = apiResult.price !== undefined ? apiResult.price : order.total_cost;
    const profit = roundCurrency(order.total_price - actualCost, 4);

    if (apiResult.status === 'accept') {
      db.prepare(`
        UPDATE orders SET
          provider_order_id = ?, provider_status = 'accept',
          provider_response_json = ?, fulfillment_status = 'completed',
          order_status = 'مكتمل', total_cost = ?, profit_amount = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(apiResult.orderId || '', JSON.stringify(apiResult.raw ?? {}), actualCost, profit, order.id);

      createNotification({
        userId: order.user_id,
        targetRole: 'customer',
        type: 'order',
        title: 'اكتمل الشحن بنجاح',
        message: `تم شحن طلبك رقم ${order.order_number} (${order.product_name}) بنجاح!`,
        relatedOrderId: order.id,
      });
    } else if (apiResult.status === 'wait') {
      db.prepare(`
        UPDATE orders SET
          provider_order_id = ?, provider_status = 'wait',
          provider_response_json = ?, fulfillment_status = 'processing',
          order_status = 'جارٍ تنفيذ الشحن', total_cost = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(apiResult.orderId || '', JSON.stringify(apiResult.raw ?? {}), actualCost, order.id);
    } else {
      db.prepare(`
        UPDATE orders SET
          provider_order_id = ?, provider_status = 'reject',
          provider_response_json = ?, fulfillment_status = 'failed',
          order_status = 'فشل الشحن', provider_error = 'رفض مزود الخدمة تنفيذ الطلب', updated_at = datetime('now')
        WHERE id = ?
      `).run(apiResult.orderId || '', JSON.stringify(apiResult.raw ?? {}), order.id);

      createNotification({
        targetRole: 'admin',
        type: 'error',
        title: 'فشل عملية شحن',
        message: `فشل تنفيذ الشحن للطلب رقم ${order.order_number} لدى مزود الخدمة.`,
        relatedOrderId: order.id,
      });
    }
  } else {
    db.prepare(`
      UPDATE orders SET
        fulfillment_status = 'failed',
        order_status = 'فشل الشحن',
        provider_error = ?,
        provider_response_json = ?,
        updated_at = datetime('now')
      WHERE id = ?
    `).run(apiResult.errorMessage || 'تعذر تنفيذ الشحن عبر API', JSON.stringify(apiResult.raw ?? {}), order.id);

    createNotification({
      targetRole: 'admin',
      type: 'error',
      title: 'فشل عملية شحن',
      message: `تعذر شحن الطلب رقم ${order.order_number}: ${apiResult.errorMessage || ''}`,
      relatedOrderId: order.id,
    });
  }
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  // ========================
  // AUTH & BOOTSTRAP ROUTES
  // ========================

  router.get('/auth/bootstrap-status', (_req, res) => {
    const adminRow = db.prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'admin'").get() as { cnt: number };
    const envPasscodeConfigured = Boolean((process.env.ADMIN_BOOTSTRAP_PASSCODE || '').trim());
    res.json({
      needsAdminSetup: adminRow.cnt === 0,
      envPasscodeConfigured,
    });
  });

  router.post('/auth/bootstrap-admin', (req: AuthedRequest, res) => {
    const { full_name, email, phone, password, confirm_password, bootstrap_passcode } = req.body ?? {};

    const adminCountRow = db.prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'admin'").get() as { cnt: number };
    if (adminCountRow.cnt > 0) {
      res.status(403).json({ error: 'تم إعداد حساب المدير مسبقاً، يرجى تسجيل الدخول.' });
      return;
    }

    const envPasscode = (process.env.ADMIN_BOOTSTRAP_PASSCODE || '').trim();
    if (envPasscode) {
      const provided = String(bootstrap_passcode || '');
      const a = Buffer.from(provided);
      const b = Buffer.from(envPasscode);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        res.status(403).json({ error: 'رمز التفعيل الإداري غير صحيح.' });
        return;
      }
    }

    const cleanName = String(full_name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPhone = String(phone || '').trim();
    const rawPass = String(password || '');
    const rawConfirm = String(confirm_password || '');

    if (cleanName.length < 2) {
      res.status(400).json({ error: 'يرجى إدخال الاسم الكامل للمدير' });
      return;
    }
    if (!isValidEmail(cleanEmail)) {
      res.status(400).json({ error: 'يرجى إدخال بريد إلكتروني صحيح' });
      return;
    }
    if (rawPass.length < 8) {
      res.status(400).json({ error: 'كلمة المرور يجب أن تكون 8 أحرف على الأقل' });
      return;
    }
    if (rawPass !== rawConfirm) {
      res.status(400).json({ error: 'تأكيد كلمة المرور غير متطابق' });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail) as { id: number } | undefined;
    if (existing) {
      res.status(409).json({ error: 'البريد الإلكتروني مستخدم بالفعل' });
      return;
    }

    const passHash = hashPassword(rawPass);
    const createAdminTx = db.transaction(() => {
      const again = db.prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'admin'").get() as { cnt: number };
      if (again.cnt > 0) {
        throw new Error('ALREADY_CLAIMED');
      }
      const info = db.prepare(`
        INSERT INTO users (full_name, email, phone, password_hash, role, is_active, email_verified)
        VALUES (?, ?, ?, ?, 'admin', 1, 1)
      `).run(cleanName, cleanEmail, cleanPhone, passHash);
      return Number(info.lastInsertRowid);
    });

    let userId: number;
    try {
      userId = createAdminTx();
    } catch {
      res.status(403).json({ error: 'تم إعداد حساب المدير بالفعل.' });
      return;
    }

    const user = db.prepare(
      'SELECT id, full_name, email, phone, role, is_active, email_verified, wallet_balance, firebase_uid, auth_provider, created_at FROM users WHERE id = ?'
    ).get(userId);
    const session = createSession(userId);
    setSessionCookie(res, session.token, req);

    logAdminActivity({
      adminUserId: userId,
      adminName: cleanName,
      action: 'إنشاء حساب المدير الرئيسي',
      entityType: 'user',
      entityId: userId,
      ipAddress: req.ip,
    });

    res.status(201).json({ user, token: session.token });
  });

  router.post('/auth/firebase-session', async (req: AuthedRequest, res) => {
    const bodyToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
    const authHeader = req.headers.authorization;
    const headerToken = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const idToken = bodyToken || headerToken;

    if (!idToken) {
      res.status(400).json({ error: 'رمز التحقق من Firebase مفقود' });
      return;
    }

    const decoded = await verifyFirebaseIdToken(idToken);
    if (!decoded) {
      res.status(401).json({ error: 'تعذر التحقق من جلسة Google / Firebase، يرجى المحاولة مجدداً' });
      return;
    }

    const fullNameOverride = typeof req.body?.full_name === 'string' ? req.body.full_name.trim() : undefined;
    const phoneOverride = typeof req.body?.phone === 'string' ? req.body.phone.trim() : undefined;

    const resolved = resolveOrCreateUserFromFirebase(decoded, {
      full_name: fullNameOverride,
      phone: phoneOverride,
    });

    if (resolved.disabled) {
      res.status(403).json({ error: 'تم تعطيل هذا الحساب، يرجى التواصل مع الدعم الفني' });
      return;
    }
    if (resolved.conflict || !resolved.user) {
      res.status(409).json({ error: resolved.conflict || 'تعذر ربط الحساب' });
      return;
    }

    const session = createSession(resolved.user.id);
    setSessionCookie(res, session.token, req);

    let unreadCount = 0;
    if (resolved.user.role === 'admin') {
      const row = db.prepare(
        "SELECT COUNT(*) as cnt FROM notifications WHERE target_role = 'admin' AND is_read = 0"
      ).get() as { cnt: number };
      unreadCount = row.cnt;
    } else {
      const row = db.prepare(
        "SELECT COUNT(*) as cnt FROM notifications WHERE target_role = 'customer' AND user_id = ? AND is_read = 0"
      ).get(resolved.user.id) as { cnt: number };
      unreadCount = row.cnt;
    }

    res.json({
      user: resolved.user,
      token: session.token,
      unreadNotifications: unreadCount,
    });
  });

  router.post('/auth/register', (req: AuthedRequest, res) => {
    const { full_name, email, phone, password, confirm_password } = req.body ?? {};
    const cleanName = String(full_name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPhone = String(phone || '').trim();
    const rawPass = String(password || '');
    const rawConfirm = String(confirm_password || '');

    if (cleanName.length < 2) {
      res.status(400).json({ error: 'يرجى إدخال الاسم الكامل (حرفان على الأقل)' });
      return;
    }
    if (!isValidEmail(cleanEmail)) {
      res.status(400).json({ error: 'البريد الإلكتروني غير صالح' });
      return;
    }
    if (cleanPhone.length < 6) {
      res.status(400).json({ error: 'يرجى إدخال رقم هاتف صحيح' });
      return;
    }
    if (rawPass.length < 8) {
      res.status(400).json({ error: 'كلمة المرور يجب أن تكون 8 أحرف على الأقل' });
      return;
    }
    if (rawPass !== rawConfirm) {
      res.status(400).json({ error: 'كلمتا المرور غير متطابقتين' });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail) as { id: number } | undefined;
    if (existing) {
      res.status(409).json({ error: 'يوجد حساب مسجل بهذا البريد الإلكتروني بالفعل' });
      return;
    }

    const passHash = hashPassword(rawPass);
    const info = db.prepare(`
      INSERT INTO users (full_name, email, phone, password_hash, role, is_active, email_verified)
      VALUES (?, ?, ?, ?, 'customer', 1, 0)
    `).run(cleanName, cleanEmail, cleanPhone, passHash);
    const userId = Number(info.lastInsertRowid);

    const user = db.prepare(
      'SELECT id, full_name, email, phone, role, is_active, email_verified, wallet_balance, firebase_uid, auth_provider, created_at FROM users WHERE id = ?'
    ).get(userId);
    const session = createSession(userId);
    setSessionCookie(res, session.token, req);

    createNotification({
      targetRole: 'admin',
      type: 'customer',
      title: 'تسجيل عميل جديد',
      message: `انضم العميل ${cleanName} (${cleanEmail}) إلى المنصة.`,
    });

    res.status(201).json({ user, token: session.token });
  });

  router.post('/auth/login', (req: AuthedRequest, res) => {
    const { email, password } = req.body ?? {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    const rawPass = String(password || '');

    if (!isValidEmail(cleanEmail) || !rawPass) {
      res.status(400).json({ error: 'يرجى إدخال البريد الإلكتروني وكلمة المرور' });
      return;
    }

    const userRow = db.prepare(`
      SELECT id, full_name, email, phone, password_hash, role, is_active, email_verified, wallet_balance, created_at
      FROM users WHERE email = ?
    `).get(cleanEmail) as
      | ( {
          id: number;
          full_name: string;
          email: string;
          phone: string;
          password_hash: string;
          role: 'admin' | 'customer';
          is_active: number;
          email_verified: number;
          wallet_balance: number;
          created_at: string;
        } )
      | undefined;

    if (!userRow || !verifyPassword(rawPass, userRow.password_hash)) {
      res.status(401).json({ error: 'بيانات الدخول غير صحيحة' });
      return;
    }

    if (!userRow.is_active) {
      res.status(403).json({ error: 'تم تعطيل هذا الحساب، يرجى التواصل مع الدعم الفني' });
      return;
    }

    const session = createSession(userRow.id);
    setSessionCookie(res, session.token, req);

    res.json({
      user: {
        id: userRow.id,
        full_name: userRow.full_name,
        email: userRow.email,
        phone: userRow.phone,
        role: userRow.role,
        is_active: userRow.is_active,
        email_verified: userRow.email_verified,
        wallet_balance: Number(userRow.wallet_balance ?? 0),
        created_at: userRow.created_at,
      },
      token: session.token,
    });
  });

  router.post('/auth/logout', (req: AuthedRequest, res) => {
    if (req.sessionTokenHash) {
      deleteSession(req.sessionTokenHash);
    }
    clearSessionCookie(res, req);
    res.json({ ok: true });
  });

  router.get('/auth/me', (req: AuthedRequest, res) => {
    if (!req.user) {
      res.json({ user: null, unreadNotifications: 0 });
      return;
    }

    let unreadCount = 0;
    if (req.user.role === 'admin') {
      const row = db.prepare(
        "SELECT COUNT(*) as cnt FROM notifications WHERE target_role = 'admin' AND is_read = 0"
      ).get() as { cnt: number };
      unreadCount = row.cnt;
    } else {
      const row = db.prepare(
        "SELECT COUNT(*) as cnt FROM notifications WHERE target_role = 'customer' AND user_id = ? AND is_read = 0"
      ).get(req.user.id) as { cnt: number };
      unreadCount = row.cnt;
    }

    res.json({ user: req.user, unreadNotifications: unreadCount });
  });

  router.put('/auth/profile', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const { full_name, email, phone, current_password, new_password, confirm_new_password } = req.body ?? {};
    const cleanName = String(full_name || '').trim();
    const cleanEmail = req.user!.firebase_uid
      ? req.user!.email.toLowerCase()
      : String(email || '').trim().toLowerCase();
    const cleanPhone = String(phone || '').trim();

    if (cleanName.length < 2) {
      res.status(400).json({ error: 'الاسم الكامل مطلوب' });
      return;
    }
    if (!isValidEmail(cleanEmail)) {
      res.status(400).json({ error: 'البريد الإلكتروني غير صحيح' });
      return;
    }

    const dup = db.prepare('SELECT id FROM users WHERE email = ? AND id != ?').get(cleanEmail, userId) as
      | { id: number }
      | undefined;
    if (dup) {
      res.status(409).json({ error: 'البريد الإلكتروني مستخدم في حساب آخر' });
      return;
    }

    if (new_password) {
      const currRow = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId) as { password_hash: string };
      if (!current_password || !verifyPassword(String(current_password), currRow.password_hash)) {
        res.status(400).json({ error: 'كلمة المرور الحالية غير صحيحة' });
        return;
      }
      if (String(new_password).length < 8) {
        res.status(400).json({ error: 'كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل' });
        return;
      }
      if (String(new_password) !== String(confirm_new_password || '')) {
        res.status(400).json({ error: 'تأكيد كلمة المرور الجديدة غير متطابق' });
        return;
      }
      db.prepare(`
        UPDATE users SET full_name = ?, email = ?, phone = ?, password_hash = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(cleanName, cleanEmail, cleanPhone, hashPassword(String(new_password)), userId);
    } else {
      db.prepare(`
        UPDATE users SET full_name = ?, email = ?, phone = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(cleanName, cleanEmail, cleanPhone, userId);
    }

    const updated = db.prepare(
      'SELECT id, full_name, email, phone, role, is_active, email_verified, wallet_balance, firebase_uid, auth_provider, created_at FROM users WHERE id = ?'
    ).get(userId);
    res.json({ user: updated });
  });

  router.post('/auth/forgot-password', (req, res) => {
    const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
    if (!isValidEmail(cleanEmail)) {
      res.status(400).json({ error: 'يرجى إدخال بريد إلكتروني صحيح' });
      return;
    }

    const user = db.prepare('SELECT id, full_name, email FROM users WHERE email = ?').get(cleanEmail) as
      | { id: number; full_name: string; email: string }
      | undefined;

    if (user) {
      const rawToken = crypto.randomBytes(4).toString('hex').toUpperCase();
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
      db.prepare(`
        UPDATE users SET reset_token_hash = ?, reset_token_expires_at = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(hashToken(rawToken), expiresAt, user.id);

      createNotification({
        targetRole: 'admin',
        type: 'security',
        title: 'طلب استعادة كلمة مرور',
        message: `طلب المستخدم ${user.full_name} (${user.email}) استعادة كلمة المرور.`,
      });
    }

    res.json({
      ok: true,
      message:
        'تم تسجيل طلب استعادة كلمة المرور بنجاح. إذا كانت خدمة البريد مفعّلة سيصلك الرمز، كما يمكن للإدارة تزويدك برمز التفعيل المؤقت.',
    });
  });

  router.post('/auth/reset-password', (req, res) => {
    const { email, reset_code, new_password, confirm_password } = req.body ?? {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanCode = String(reset_code || '').trim().toUpperCase();
    const rawPass = String(new_password || '');
    const rawConfirm = String(confirm_password || '');

    if (!isValidEmail(cleanEmail) || !cleanCode) {
      res.status(400).json({ error: 'يرجى إدخال البريد الإلكتروني ورمز الاستعادة' });
      return;
    }
    if (rawPass.length < 8) {
      res.status(400).json({ error: 'كلمة المرور يجب أن تكون 8 أحرف على الأقل' });
      return;
    }
    if (rawPass !== rawConfirm) {
      res.status(400).json({ error: 'تأكيد كلمة المرور غير متطابق' });
      return;
    }

    const user = db.prepare(`
      SELECT id, reset_token_hash, reset_token_expires_at FROM users WHERE email = ?
    `).get(cleanEmail) as
      | { id: number; reset_token_hash: string | null; reset_token_expires_at: string | null }
      | undefined;

    if (
      !user ||
      !user.reset_token_hash ||
      !user.reset_token_expires_at ||
      new Date(user.reset_token_expires_at).getTime() < Date.now()
    ) {
      res.status(400).json({ error: 'رمز الاستعادة غير صالح أو منتهي الصلاحية' });
      return;
    }

    const expected = Buffer.from(user.reset_token_hash, 'hex');
    const actual = Buffer.from(hashToken(cleanCode), 'hex');
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
      res.status(400).json({ error: 'رمز الاستعادة غير صحيح' });
      return;
    }

    db.prepare(`
      UPDATE users
      SET password_hash = ?, reset_token_hash = NULL, reset_token_expires_at = NULL, updated_at = datetime('now')
      WHERE id = ?
    `).run(hashPassword(rawPass), user.id);

    // Revoke old sessions after password reset
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);

    res.json({ ok: true, message: 'تم تحديث كلمة المرور بنجاح، يمكنك تسجيل الدخول الآن.' });
  });

  // ========================
  // PUBLIC STOREFRONT ROUTES
  // ========================

  router.get('/store/bootstrap', (req: AuthedRequest, res) => {
    const settings = getSettingsMap();
    const isMaintenance = settings.maintenance_mode === 'true' && req.user?.role !== 'admin';

    const categories = db.prepare(`
      SELECT c.*, (
        SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.is_visible = 1
      ) as product_count
      FROM categories c
      WHERE c.is_active = 1
      ORDER BY c.sort_order ASC, c.id ASC
    `).all();

    const products = db.prepare(`
      SELECT p.id, p.name, p.name_en, p.description, p.category_id, p.source_type,
             p.product_type, p.qty_values_json, p.params_json, p.selling_price,
             p.compare_at_price, p.offer_badge, p.created_at,
             p.image_url, p.is_available, p.is_featured, p.is_bestseller, p.sort_order,
             c.name as category_name
      FROM products p
      LEFT JOIN categories c ON c.id = p.category_id
      WHERE p.is_visible = 1
      ORDER BY p.is_featured DESC, p.sort_order ASC, p.id ASC
    `).all();

    const paymentMethods = db.prepare(`
      SELECT id, name, code, account_number, account_holder, qr_image_url, instructions, sort_order
      FROM payment_methods
      WHERE is_active = 1
      ORDER BY sort_order ASC, id ASC
    `).all();

    const announcements = db.prepare(`
      SELECT id, title, badge_text, link_type, link_value, accent_style, sort_order, is_active
      FROM announcements
      WHERE is_active = 1
      ORDER BY sort_order ASC, id ASC
    `).all();

    res.json({
      maintenance: isMaintenance,
      settings,
      categories,
      products,
      paymentMethods,
      announcements,
    });
  });

  // Paginated & filtered storefront products endpoint for large catalogs
  router.get('/store/products', (req, res) => {
    const search = String(req.query.search || '').trim().toLowerCase();
    const categoryId = req.query.category_id ? Number(req.query.category_id) : null;
    const onlyOffers = req.query.only_offers === 'true' || req.query.only_offers === '1';
    const onlyAvailable = req.query.only_available === 'true' || req.query.only_available === '1';
    const minPrice = req.query.min_price !== undefined && req.query.min_price !== '' ? Number(req.query.min_price) : null;
    const maxPrice = req.query.max_price !== undefined && req.query.max_price !== '' ? Number(req.query.max_price) : null;
    const sort = String(req.query.sort || 'popular');
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.max(1, Math.min(100, Number(req.query.limit || 24)));
    const offset = (page - 1) * limit;

    const where: string[] = ['p.is_visible = 1'];
    const args: unknown[] = [];

    if (categoryId && Number.isFinite(categoryId)) {
      where.push('p.category_id = ?');
      args.push(categoryId);
    }
    if (onlyAvailable) {
      where.push('p.is_available = 1');
    }
    if (onlyOffers) {
      where.push("((p.compare_at_price > p.selling_price AND p.compare_at_price > 0) OR trim(p.offer_badge) != '')");
    }
    if (minPrice !== null && Number.isFinite(minPrice)) {
      where.push('p.selling_price >= ?');
      args.push(minPrice);
    }
    if (maxPrice !== null && Number.isFinite(maxPrice)) {
      where.push('p.selling_price <= ?');
      args.push(maxPrice);
    }
    if (search) {
      where.push('(lower(p.name) LIKE ? OR lower(p.name_en) LIKE ? OR lower(p.description) LIKE ? OR lower(COALESCE(c.name, \'\')) LIKE ?)');
      const pat = `%${search}%`;
      args.push(pat, pat, pat, pat);
    }

    const orderClause =
      sort === 'price_asc'
        ? 'p.selling_price ASC, p.id ASC'
        : sort === 'price_desc'
          ? 'p.selling_price DESC, p.id ASC'
          : sort === 'newest'
            ? 'p.created_at DESC, p.id DESC'
            : 'p.is_bestseller DESC, p.is_featured DESC, p.is_available DESC, p.sort_order ASC, p.id ASC';

    const whereSql = where.join(' AND ');
    const countRow = db
      .prepare(`SELECT COUNT(*) as total FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE ${whereSql}`)
      .get(...args) as { total: number };

    const items = db
      .prepare(`
        SELECT p.id, p.name, p.name_en, p.description, p.category_id, p.source_type,
               p.product_type, p.qty_values_json, p.params_json, p.selling_price,
               p.compare_at_price, p.offer_badge, p.created_at,
               p.image_url, p.is_available, p.is_featured, p.is_bestseller, p.sort_order,
               c.name as category_name
        FROM products p
        LEFT JOIN categories c ON c.id = p.category_id
        WHERE ${whereSql}
        ORDER BY ${orderClause}
        LIMIT ? OFFSET ?
      `)
      .all(...args, limit, offset);

    res.json({
      items,
      total: countRow.total,
      page,
      limit,
      hasMore: offset + items.length < countRow.total,
    });
  });

  router.get('/products/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: 'معرف المنتج غير صالح' });
      return;
    }

    const product = db.prepare(`
      SELECT p.id, p.name, p.name_en, p.description, p.category_id, p.source_type,
             p.product_type, p.qty_values_json, p.params_json, p.selling_price,
             p.compare_at_price, p.offer_badge, p.created_at,
             p.image_url, p.is_available, p.is_featured, p.is_bestseller, p.sort_order,
             c.name as category_name
      FROM products p
      LEFT JOIN categories c ON c.id = p.category_id
      WHERE p.id = ? AND p.is_visible = 1
    `).get(id) as { id: number; category_id: number | null } | undefined;

    if (!product) {
      res.status(404).json({ error: 'المنتج غير موجود' });
      return;
    }

    const relatedProducts = db.prepare(`
      SELECT p.id, p.name, p.name_en, p.description, p.category_id, p.source_type,
             p.product_type, p.qty_values_json, p.params_json, p.selling_price,
             p.compare_at_price, p.offer_badge, p.created_at,
             p.image_url, p.is_available, p.is_featured, p.is_bestseller, p.sort_order,
             c.name as category_name
      FROM products p
      LEFT JOIN categories c ON c.id = p.category_id
      WHERE p.is_visible = 1 AND p.id != ? AND (p.category_id = ? OR p.is_featured = 1)
      ORDER BY (p.category_id = ?) DESC, p.is_bestseller DESC, p.sort_order ASC
      LIMIT 4
    `).all(product.id, product.category_id, product.category_id);

    res.json({ product, relatedProducts });
  });

  router.get('/store/alofoq/content/:categoryId', async (req, res) => {
    if (!isAlofoqConfigured()) {
      res.json({ ok: false, configured: false, data: null });
      return;
    }
    const categoryId = req.params.categoryId || '0';
    const result = await fetchAlofoqContent(categoryId);
    res.json(result);
  });

  // ========================
  // PROTECTED UPLOADS SERVING
  // ========================

  router.get('/uploads/proofs/:filename', requireAuth, (req: AuthedRequest, res) => {
    const filename = path.basename(String(req.params.filename || ''));
    const resolved = path.resolve(UPLOAD_PATHS.proofs, filename);
    if (!resolved.startsWith(path.resolve(UPLOAD_PATHS.proofs) + path.sep)) {
      res.status(400).json({ error: 'اسم ملف غير صالح' });
      return;
    }

    const proofUrl = `/api/uploads/proofs/${filename}`;
    if (req.user!.role !== 'admin') {
      const paymentRow = db.prepare('SELECT user_id FROM payments WHERE proof_image_url = ?').get(proofUrl) as
        | { user_id: number }
        | undefined;
      const topupRow = db.prepare('SELECT user_id FROM wallet_topups WHERE proof_image_url = ?').get(proofUrl) as
        | { user_id: number }
        | undefined;

      const ownerId = paymentRow?.user_id ?? topupRow?.user_id;
      if (!ownerId || ownerId !== req.user!.id) {
        res.status(403).json({ error: 'غير مصرح لك بعرض هذا الملف' });
        return;
      }
    }

    if (!fs.existsSync(resolved)) {
      res.status(404).json({ error: 'الملف غير موجود' });
      return;
    }
    res.sendFile(resolved);
  });

  // ========================
  // CUSTOMER WALLET & SHAM CASH TOP-UP
  // ========================

  router.get('/wallet', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const settings = getSettingsMap();
    const userRow = db.prepare('SELECT wallet_balance FROM users WHERE id = ?').get(userId) as
      | { wallet_balance: number }
      | undefined;

    const shamCashRaw =
      (db.prepare("SELECT id, name, code, account_number, account_holder, qr_image_url, instructions FROM payment_methods WHERE code = 'sham_cash' AND is_active = 1 LIMIT 1").get() as
        | {
            id: number;
            name: string;
            code: string;
            account_number: string;
            account_holder: string;
            qr_image_url: string;
            instructions: string;
          }
        | undefined) ||
      (db.prepare('SELECT id, name, code, account_number, account_holder, qr_image_url, instructions FROM payment_methods WHERE is_active = 1 ORDER BY sort_order ASC, id ASC LIMIT 1').get() as
        | {
            id: number;
            name: string;
            code: string;
            account_number: string;
            account_holder: string;
            qr_image_url: string;
            instructions: string;
          }
        | undefined);

    const shamCashMethod = shamCashRaw
      ? {
          ...shamCashRaw,
          qr_image_url: shamCashRaw.qr_image_url || DEFAULT_SHAM_CASH_QR_URL,
        }
      : {
          id: 0,
          name: 'شام كاش - Sham Cash',
          code: 'sham_cash',
          account_number: 'SC-963-0048-2291',
          account_holder: 'MOOHAMED - IDLEB GAMS',
          qr_image_url: DEFAULT_SHAM_CASH_QR_URL,
          instructions: 'امسح باركود شام كاش وحوّل المبلغ المطلوب، ثم أرفق صورة الإيصال ليتم إضافة الرصيد لحسابك.',
        };

    const topups = db.prepare(`
      SELECT id, topup_number, payment_method_name, amount, currency, transfer_reference,
             proof_image_url, status, rejection_reason, admin_notes, reviewed_at, created_at
      FROM wallet_topups
      WHERE user_id = ?
      ORDER BY id DESC
      LIMIT 100
    `).all(userId);

    const transactions = db.prepare(`
      SELECT id, type, amount, balance_after, reference_type, reference_id, description, created_at
      FROM wallet_transactions
      WHERE user_id = ?
      ORDER BY id DESC
      LIMIT 100
    `).all(userId);

    res.json({
      wallet_balance: Number(userRow?.wallet_balance ?? 0),
      currency: settings.currency || 'USD',
      shamCashMethod,
      topups,
      transactions,
    });
  });

  router.post(
    '/wallet/topup',
    requireAuth,
    upload.single('proof_image'),
    (req: AuthedRequest, res) => {
      const userId = req.user!.id;
      const settings = getSettingsMap();
      const dp = Number(settings.decimal_places ?? 2);
      const currency = settings.currency || 'USD';

      const rawAmount = Number(req.body?.amount);
      if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > 100000) {
        res.status(400).json({ error: 'يرجى إدخال مبلغ صالح لإضافة الرصيد (أكبر من 0 وحتى 100,000)' });
        return;
      }
      const amount = roundCurrency(rawAmount, dp);
      if (amount <= 0) {
        res.status(400).json({ error: 'المبلغ المدخل غير صالح' });
        return;
      }

      if (!req.file) {
        res.status(400).json({ error: 'يرجى إرفاق صورة إثبات التحويل عبر شام كاش' });
        return;
      }

      let proofUrl: string;
      try {
        proofUrl = saveValidatedImage(req.file, UPLOAD_PATHS.proofs, '/api/uploads/proofs');
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'ملف الصورة غير صالح' });
        return;
      }

      const transferRef = String(req.body?.transfer_reference || '').trim().slice(0, 120);
      const pmRow =
        (db.prepare("SELECT id, name FROM payment_methods WHERE code = 'sham_cash' AND is_active = 1 LIMIT 1").get() as
          | { id: number; name: string }
          | undefined) ||
        (db.prepare('SELECT id, name FROM payment_methods WHERE is_active = 1 ORDER BY sort_order ASC, id ASC LIMIT 1').get() as
          | { id: number; name: string }
          | undefined);

      const topupNumber = generateTopupNumber();
      const info = db.prepare(`
        INSERT INTO wallet_topups (
          topup_number, user_id, payment_method_id, payment_method_name,
          amount, currency, transfer_reference, proof_image_url, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending_review')
      `).run(
        topupNumber,
        userId,
        pmRow?.id ?? null,
        pmRow?.name || 'شام كاش - Sham Cash',
        amount,
        currency,
        transferRef,
        proofUrl
      );

      const created = db.prepare('SELECT * FROM wallet_topups WHERE id = ?').get(info.lastInsertRowid);

      createNotification({
        userId,
        targetRole: 'customer',
        type: 'payment',
        title: 'تم استلام طلب إضافة الرصيد',
        message: `تم إرسال طلب شحن رصيد رقم ${topupNumber} بقيمة ${amount} ${currency} عبر شام كاش وهو قيد مراجعة الإدارة.`,
      });

      createNotification({
        targetRole: 'admin',
        type: 'payment',
        title: 'طلب شحن رصيد جديد (شام كاش)',
        message: `طلب العميل ${req.user!.full_name} شحن رصيد بقيمة ${amount} ${currency} (${topupNumber}) بانتظار المراجعة.`,
      });

      res.status(201).json({ topup: created });
    }
  );

  // ========================
  // CUSTOMER ORDER & PAYMENT
  // ========================

  router.post('/orders', requireAuth, async (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const { items, payment_method_id, pay_with_wallet, client_request_id } = req.body ?? {};
    const useWallet = Boolean(pay_with_wallet);
    const settings = getSettingsMap();
    const dp = Number(settings.decimal_places ?? 2);
    const currency = settings.currency || 'USD';
    const rawIdemKey = String(req.header('Idempotency-Key') || client_request_id || '')
      .trim()
      .slice(0, 120);
    const batchRequestId = rawIdemKey || null;

    if (!Array.isArray(items) || items.length === 0 || items.length > 20) {
      res.status(400).json({ error: 'يرجى تحديد منتج واحد على الأقل لإتمام الطلب' });
      return;
    }

    if (batchRequestId) {
      const existingBatch = db
        .prepare('SELECT id, order_number, total_price FROM orders WHERE user_id = ? AND batch_request_id = ? ORDER BY id ASC')
        .all(userId, batchRequestId) as Array<{ id: number; order_number: string; total_price: number }>;
      if (existingBatch.length > 0) {
        const balRow = db.prepare('SELECT wallet_balance FROM users WHERE id = ?').get(userId) as
          | { wallet_balance: number }
          | undefined;
        res.status(200).json({
          orders: existingBatch,
          paid_with_wallet: useWallet,
          wallet_balance: balRow ? Number(balRow.wallet_balance ?? 0) : undefined,
          idempotent_replay: true,
        });
        return;
      }
    }

    let pm: { id: number; name: string; is_active: number } | undefined;
    if (!useWallet) {
      const pmId = Number(payment_method_id);
      pm = db.prepare('SELECT id, name, is_active FROM payment_methods WHERE id = ?').get(pmId) as
        | { id: number; name: string; is_active: number }
        | undefined;

      if (!pm || !pm.is_active) {
        res.status(400).json({ error: 'طريقة الدفع المختارة غير متاحة حالياً' });
        return;
      }
    }

    const preparedItems: Array<{
      product: {
        id: number;
        name: string;
        source_type: 'manual' | 'api';
        external_product_id: number | null;
        product_type: string;
        qty_values_json: string | null;
        params_json: string;
        provider_price: number;
        selling_price: number;
        is_available: number;
        is_visible: number;
      };
      quantity: number;
      customerInputs: Record<string, string>;
      totalCost: number;
      totalPrice: number;
    }> = [];

    for (const rawItem of items) {
      const prodId = Number(rawItem?.product_id);
      const product = db.prepare('SELECT * FROM products WHERE id = ?').get(prodId) as
        | {
            id: number;
            name: string;
            source_type: 'manual' | 'api';
            external_product_id: number | null;
            product_type: string;
            qty_values_json: string | null;
            params_json: string;
            provider_price: number;
            selling_price: number;
            is_available: number;
            is_visible: number;
          }
        | undefined;

      if (!product || !product.is_visible || !product.is_available) {
        res.status(400).json({ error: 'أحد المنتجات المختارة غير متوفر حالياً' });
        return;
      }

      const qtyCheck = validateProductQuantity(product.product_type, product.qty_values_json, rawItem?.quantity);
      if (!qtyCheck.valid) {
        res.status(400).json({ error: qtyCheck.error || 'الكمية غير صالحة' });
        return;
      }

      let requiredParams: string[] = [];
      try {
        requiredParams = JSON.parse(product.params_json || '[]');
      } catch {
        requiredParams = [];
      }

      const rawInputs = (rawItem?.customer_inputs && typeof rawItem.customer_inputs === 'object')
        ? (rawItem.customer_inputs as Record<string, unknown>)
        : {};
      const cleanInputs: Record<string, string> = {};

      for (const fieldName of requiredParams) {
        const val = String(rawInputs[fieldName] ?? rawInputs.playerId ?? '').trim();
        if (!val) {
          res.status(400).json({ error: `يرجى إدخال "${fieldName}" للمنتج ${product.name}` });
          return;
        }
        cleanInputs[fieldName] = val.slice(0, 200);
      }

      // Preserve any optional key-values cleanly
      for (const [k, v] of Object.entries(rawInputs)) {
        if (v !== undefined && v !== null && String(v).trim() !== '' && !(k in cleanInputs)) {
          cleanInputs[k.slice(0, 60)] = String(v).trim().slice(0, 200);
        }
      }

      const totalCost = roundCurrency(product.provider_price * qtyCheck.normalizedQty, dp + 2);
      const totalPrice = roundCurrency(product.selling_price * qtyCheck.normalizedQty, dp);

      preparedItems.push({
        product,
        quantity: qtyCheck.normalizedQty,
        customerInputs: cleanInputs,
        totalCost,
        totalPrice,
      });
    }

    const createdOrders: Array<{ id: number; order_number: string; total_price: number }> = [];
    const ordersToFulfillApi: Array<{
      id: number;
      user_id: number;
      order_number: string;
      order_uuid: string;
      product_name: string;
      external_product_id: number | null;
      quantity: number;
      total_cost: number;
      total_price: number;
      customer_inputs_json: string;
    }> = [];
    let updatedWalletBalance: number | undefined;

    const insertTx = db.transaction(() => {
      if (useWallet) {
        const grandTotal = roundCurrency(
          preparedItems.reduce((s, it) => s + it.totalPrice, 0),
          dp
        );
        const deduct = db.prepare(`
          UPDATE users
          SET wallet_balance = ROUND(wallet_balance - ?, 4), updated_at = datetime('now')
          WHERE id = ? AND wallet_balance >= ?
        `).run(grandTotal, userId, grandTotal);

        if (deduct.changes === 0) {
          throw new Error('INSUFFICIENT_WALLET');
        }
        const balRow = db.prepare('SELECT wallet_balance FROM users WHERE id = ?').get(userId) as { wallet_balance: number };
        updatedWalletBalance = Number(balRow.wallet_balance ?? 0);
      }

      const insertOrder = db.prepare(`
        INSERT INTO orders (
          order_number, order_uuid, batch_request_id, user_id, product_id, product_name, source_type,
          external_product_id, quantity, unit_provider_cost, unit_selling_price,
          total_cost, total_price, profit_amount, currency, customer_inputs_json,
          payment_method_id, payment_method_name, payment_status, fulfillment_status, order_status, fulfillment_locked
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      const insertWalletTx = db.prepare(`
        INSERT INTO wallet_transactions (user_id, type, amount, balance_after, reference_type, reference_id, description)
        VALUES (?, 'order_payment', ?, ?, 'order', ?, ?)
      `);

      for (const item of preparedItems) {
        const orderNumber = generateOrderNumber();
        const orderUuid = crypto.randomUUID();
        const isApiItem = item.product.source_type === 'api' && Boolean(item.product.external_product_id);
        const customerInputsJson = JSON.stringify(item.customerInputs);

        const info = insertOrder.run(
          orderNumber,
          orderUuid,
          batchRequestId,
          userId,
          item.product.id,
          item.product.name,
          item.product.source_type,
          item.product.external_product_id,
          item.quantity,
          item.product.provider_price,
          item.product.selling_price,
          item.totalCost,
          item.totalPrice,
          currency,
          customerInputsJson,
          useWallet ? null : pm!.id,
          useWallet ? 'رصيد المحفظة' : pm!.name,
          useWallet ? 'confirmed' : 'awaiting_payment',
          useWallet ? 'processing' : 'pending',
          useWallet ? (isApiItem ? 'جارٍ تنفيذ الشحن' : 'تم تأكيد الدفع') : 'بانتظار الدفع',
          useWallet && isApiItem ? 1 : 0
        );
        const orderId = Number(info.lastInsertRowid);
        createdOrders.push({ id: orderId, order_number: orderNumber, total_price: item.totalPrice });

        if (useWallet) {
          insertWalletTx.run(
            userId,
            -item.totalPrice,
            updatedWalletBalance!,
            orderId,
            `دفع طلب رقم ${orderNumber} (${item.product.name})`
          );

          createNotification({
            userId,
            targetRole: 'customer',
            type: 'order',
            title: 'تم الدفع من رصيد المحفظة',
            message: `تم خصم ${item.totalPrice} ${currency} من محفظتك للطلب رقم ${orderNumber} وجارٍ التنفيذ.`,
            relatedOrderId: orderId,
          });

          createNotification({
            targetRole: 'admin',
            type: 'order',
            title: 'طلب جديد مدفوع من المحفظة',
            message: `طلب جديد رقم ${orderNumber} للمنتج ${item.product.name} مدفوع من رصيد المحفظة.`,
            relatedOrderId: orderId,
          });

          if (isApiItem) {
            ordersToFulfillApi.push({
              id: orderId,
              user_id: userId,
              order_number: orderNumber,
              order_uuid: orderUuid,
              product_name: item.product.name,
              external_product_id: item.product.external_product_id,
              quantity: item.quantity,
              total_cost: item.totalCost,
              total_price: item.totalPrice,
              customer_inputs_json: customerInputsJson,
            });
          }
        } else {
          createNotification({
            userId,
            targetRole: 'customer',
            type: 'order',
            title: 'تم إنشاء الطلب',
            message: `تم تسجيل طلبك رقم ${orderNumber} بقيمة ${item.totalPrice} ${currency}. يرجى إرفاق إثبات التحويل لإتمام المراجعة.`,
            relatedOrderId: orderId,
          });

          createNotification({
            targetRole: 'admin',
            type: 'order',
            title: 'وصول طلب جديد',
            message: `طلب جديد رقم ${orderNumber} للمنتج ${item.product.name} بقيمة ${item.totalPrice} ${currency}.`,
            relatedOrderId: orderId,
          });
        }
      }
    });

    try {
      insertTx();
    } catch (err) {
      if (err instanceof Error && err.message === 'INSUFFICIENT_WALLET') {
        res.status(400).json({ error: 'رصيد المحفظة غير كافٍ لإتمام هذا الطلب. يرجى شحن رصيدك عبر شام كاش.' });
        return;
      }
      throw err;
    }

    for (const apiOrd of ordersToFulfillApi) {
      await executeAlofoqOrderFulfillment(apiOrd);
    }

    res.status(201).json({
      orders: createdOrders,
      paid_with_wallet: useWallet,
      wallet_balance: updatedWalletBalance,
    });
  });

  router.post(
    '/orders/:id/payment-proof',
    requireAuth,
    upload.single('proof_image'),
    (req: AuthedRequest, res) => {
      const orderId = Number(req.params.id);
      const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as
        | {
            id: number;
            user_id: number;
            order_number: string;
            total_price: number;
            payment_method_id: number | null;
            payment_status: string;
          }
        | undefined;

      if (!order) {
        res.status(404).json({ error: 'الطلب غير موجود' });
        return;
      }
      if (order.user_id !== req.user!.id && req.user!.role !== 'admin') {
        res.status(403).json({ error: 'غير مصرح لك بتعديل هذا الطلب' });
        return;
      }
      if (order.payment_status === 'confirmed') {
        res.status(400).json({ error: 'تم تأكيد الدفع لهذا الطلب بالفعل' });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'يرجى إرفاق صورة إثبات التحويل عبر شام كاش' });
        return;
      }

      let proofUrl: string;
      try {
        proofUrl = saveValidatedImage(req.file, UPLOAD_PATHS.proofs, '/api/uploads/proofs');
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'ملف غير صالح' });
        return;
      }

      const transferRef = String(req.body?.transfer_reference || '').trim().slice(0, 120);

      const tx = db.transaction(() => {
        db.prepare(`
          INSERT INTO payments (order_id, user_id, payment_method_id, amount, transfer_reference, proof_image_url, status)
          VALUES (?, ?, ?, ?, ?, ?, 'pending_review')
          ON CONFLICT(order_id) DO UPDATE SET
            transfer_reference = excluded.transfer_reference,
            proof_image_url = excluded.proof_image_url,
            status = 'pending_review',
            rejection_reason = '',
            updated_at = datetime('now')
        `).run(order.id, order.user_id, order.payment_method_id, order.total_price, transferRef, proofUrl);

        db.prepare(`
          UPDATE orders
          SET payment_status = 'pending_review', order_status = 'بانتظار مراجعة الدفع', updated_at = datetime('now')
          WHERE id = ?
        `).run(order.id);
      });
      tx();

      createNotification({
        userId: order.user_id,
        targetRole: 'customer',
        type: 'payment',
        title: 'تم استلام إثبات الدفع',
        message: `تم رفع إثبات الدفع للطلب رقم ${order.order_number} وهو قيد المراجعة الآن من الإدارة.`,
        relatedOrderId: order.id,
      });

      createNotification({
        targetRole: 'admin',
        type: 'payment',
        title: 'وصول إثبات تحويل جديد',
        message: `قام العميل برفع إثبات دفع للطلب رقم ${order.order_number} بانتظار المراجعة.`,
        relatedOrderId: order.id,
      });

      res.json({
        ok: true,
        proof_image_url: proofUrl,
        order_status: 'بانتظار مراجعة الدفع',
      });
    }
  );

  router.get('/orders/my', requireAuth, (req: AuthedRequest, res) => {
    const rows = db.prepare(`
      SELECT o.id, o.order_number, o.order_uuid, o.product_id, o.product_name,
             o.quantity, o.unit_selling_price, o.total_price, o.currency,
             o.customer_inputs_json, o.payment_method_name, o.payment_status,
             o.fulfillment_status, o.order_status, o.provider_order_id, o.admin_notes,
             o.created_at, o.updated_at,
             p.transfer_reference, p.proof_image_url, p.rejection_reason
      FROM orders o
      LEFT JOIN payments p ON p.order_id = o.id
      WHERE o.user_id = ?
      ORDER BY o.id DESC
    `).all(req.user!.id);
    res.json({ orders: rows });
  });

  router.get('/orders/:id', requireAuth, (req: AuthedRequest, res) => {
    const orderId = Number(req.params.id);
    const row = db.prepare(`
      SELECT o.id, o.order_number, o.order_uuid, o.user_id, o.product_id, o.product_name,
             o.quantity, o.unit_selling_price, o.total_price, o.currency,
             o.customer_inputs_json, o.payment_method_name, o.payment_status,
             o.fulfillment_status, o.order_status, o.provider_order_id, o.admin_notes,
             o.created_at, o.updated_at,
             p.transfer_reference, p.proof_image_url, p.rejection_reason, p.status as payment_record_status
      FROM orders o
      LEFT JOIN payments p ON p.order_id = o.id
      WHERE o.id = ?
    `).get(orderId) as Record<string, unknown> | undefined;

    if (!row) {
      res.status(404).json({ error: 'الطلب غير موجود' });
      return;
    }
    if (row.user_id !== req.user!.id && req.user!.role !== 'admin') {
      res.status(403).json({ error: 'غير مصرح لك بعرض هذا الطلب' });
      return;
    }
    res.json({ order: row });
  });

  // ========================
  // NOTIFICATIONS ROUTES
  // ========================

  router.get('/notifications', requireAuth, (req: AuthedRequest, res) => {
    if (req.user!.role === 'admin') {
      const items = db.prepare(`
        SELECT * FROM notifications WHERE target_role = 'admin' ORDER BY id DESC LIMIT 50
      `).all();
      res.json({ notifications: items });
      return;
    }
    const items = db.prepare(`
      SELECT * FROM notifications WHERE target_role = 'customer' AND user_id = ? ORDER BY id DESC LIMIT 50
    `).all(req.user!.id);
    res.json({ notifications: items });
  });

  router.post('/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
    if (req.user!.role === 'admin') {
      db.prepare("UPDATE notifications SET is_read = 1 WHERE target_role = 'admin'").run();
    } else {
      db.prepare("UPDATE notifications SET is_read = 1 WHERE target_role = 'customer' AND user_id = ?").run(req.user!.id);
    }
    res.json({ ok: true });
  });

  router.post('/notifications/:id/read', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    if (req.user!.role === 'admin') {
      db.prepare("UPDATE notifications SET is_read = 1 WHERE id = ? AND target_role = 'admin'").run(id);
    } else {
      db.prepare("UPDATE notifications SET is_read = 1 WHERE id = ? AND target_role = 'customer' AND user_id = ?").run(
        id,
        req.user!.id
      );
    }
    res.json({ ok: true });
  });

  // ========================
  // USER DASHBOARD & FAVORITES
  // ========================

  router.get('/account/dashboard', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const settings = getSettingsMap();
    const userRow = db.prepare('SELECT wallet_balance FROM users WHERE id = ?').get(userId) as
      | { wallet_balance: number }
      | undefined;

    const orderStats = db.prepare(`
      SELECT
        COUNT(*) as total_orders,
        COALESCE(SUM(CASE WHEN fulfillment_status = 'completed' THEN 1 ELSE 0 END), 0) as completed_orders,
        COALESCE(SUM(CASE WHEN fulfillment_status = 'processing' OR payment_status = 'pending_review' THEN 1 ELSE 0 END), 0) as processing_orders,
        COALESCE(SUM(CASE WHEN payment_status = 'awaiting_payment' THEN 1 ELSE 0 END), 0) as pending_orders,
        COALESCE(SUM(CASE WHEN payment_status = 'rejected' OR fulfillment_status IN ('failed', 'cancelled') THEN 1 ELSE 0 END), 0) as rejected_orders,
        COALESCE(SUM(CASE WHEN payment_status = 'confirmed' OR fulfillment_status = 'completed' THEN total_price ELSE 0 END), 0) as total_spent
      FROM orders
      WHERE user_id = ?
    `).get(userId) as Record<string, number>;

    const favRow = db.prepare(`
      SELECT COUNT(*) as cnt
      FROM favorites f
      JOIN products p ON p.id = f.product_id
      WHERE f.user_id = ? AND p.is_visible = 1
    `).get(userId) as { cnt: number };

    const unreadRow =
      req.user!.role === 'admin'
        ? (db.prepare("SELECT COUNT(*) as cnt FROM notifications WHERE target_role = 'admin' AND is_read = 0").get() as { cnt: number })
        : (db.prepare("SELECT COUNT(*) as cnt FROM notifications WHERE target_role = 'customer' AND user_id = ? AND is_read = 0").get(userId) as { cnt: number });

    const recentOrders = db.prepare(`
      SELECT o.id, o.order_number, o.order_uuid, o.product_id, o.product_name,
             o.quantity, o.unit_selling_price, o.total_price, o.currency,
             o.customer_inputs_json, o.payment_method_name, o.payment_status,
             o.fulfillment_status, o.order_status, o.provider_order_id, o.admin_notes,
             o.created_at, o.updated_at,
             p.transfer_reference, p.proof_image_url, p.rejection_reason
      FROM orders o
      LEFT JOIN payments p ON p.order_id = o.id
      WHERE o.user_id = ?
      ORDER BY o.id DESC
      LIMIT 6
    `).all(userId);

    const recentTransactions = db.prepare(`
      SELECT id, type, amount, balance_after, reference_type, reference_id, description, created_at
      FROM wallet_transactions
      WHERE user_id = ?
      ORDER BY id DESC
      LIMIT 6
    `).all(userId);

    const recentNotifications =
      req.user!.role === 'admin'
        ? db.prepare("SELECT * FROM notifications WHERE target_role = 'admin' ORDER BY id DESC LIMIT 5").all()
        : db.prepare("SELECT * FROM notifications WHERE target_role = 'customer' AND user_id = ? ORDER BY id DESC LIMIT 5").all(userId);

    res.json({
      wallet_balance: Number(userRow?.wallet_balance ?? 0),
      currency: settings.currency || 'USD',
      stats: {
        ...orderStats,
        favorites_count: favRow.cnt,
        unread_notifications: unreadRow.cnt,
      },
      recentOrders,
      recentTransactions,
      recentNotifications,
    });
  });

  router.get('/favorites', requireAuth, (req: AuthedRequest, res) => {
    const rows = db.prepare(`
      SELECT p.id, p.name, p.name_en, p.description, p.category_id, p.source_type,
             p.product_type, p.qty_values_json, p.params_json, p.selling_price,
             p.compare_at_price, p.offer_badge, p.created_at,
             p.image_url, p.is_available, p.is_featured, p.is_bestseller, p.sort_order,
             c.name as category_name
      FROM favorites f
      JOIN products p ON p.id = f.product_id
      LEFT JOIN categories c ON c.id = p.category_id
      WHERE f.user_id = ? AND p.is_visible = 1
      ORDER BY f.id DESC
    `).all(req.user!.id) as Array<{ id: number }>;

    res.json({
      favoriteIds: rows.map((r) => r.id),
      favorites: rows,
    });
  });

  router.post('/favorites/:productId', requireAuth, (req: AuthedRequest, res) => {
    const productId = Number(req.params.productId);
    const exists = db.prepare('SELECT id FROM products WHERE id = ? AND is_visible = 1').get(productId);
    if (!exists) {
      res.status(404).json({ error: 'المنتج غير موجود' });
      return;
    }

    db.prepare(`
      INSERT OR IGNORE INTO favorites (user_id, product_id)
      VALUES (?, ?)
    `).run(req.user!.id, productId);

    const rows = db.prepare('SELECT product_id FROM favorites WHERE user_id = ? ORDER BY id DESC').all(req.user!.id) as Array<{ product_id: number }>;
    res.json({ ok: true, favoriteIds: rows.map((r) => r.product_id) });
  });

  router.delete('/favorites/:productId', requireAuth, (req: AuthedRequest, res) => {
    const productId = Number(req.params.productId);
    db.prepare('DELETE FROM favorites WHERE user_id = ? AND product_id = ?').run(req.user!.id, productId);
    const rows = db.prepare('SELECT product_id FROM favorites WHERE user_id = ? ORDER BY id DESC').all(req.user!.id) as Array<{ product_id: number }>;
    res.json({ ok: true, favoriteIds: rows.map((r) => r.product_id) });
  });

  // ========================
  // ADMIN DASHBOARD ROUTES
  // ========================

  router.use('/admin', requireAdmin);

  router.get('/admin/overview', async (req: AuthedRequest, res) => {
    const range = String(req.query.range || 'month');
    const customFrom = String(req.query.from || '');
    const customTo = String(req.query.to || '');

    let dateCondition = "datetime('now', '-30 days')";
    let upperBoundSql = '';
    const params: string[] = [];

    if (range === 'today') {
      dateCondition = "date('now', 'start of day')";
    } else if (range === 'week') {
      dateCondition = "datetime('now', '-7 days')";
    } else if (range === 'year') {
      dateCondition = "datetime('now', '-365 days')";
    } else if (range === 'custom' && customFrom) {
      dateCondition = '?';
      params.push(`${customFrom} 00:00:00`);
      if (customTo) {
        upperBoundSql = ' AND created_at <= ?';
        params.push(`${customTo} 23:59:59`);
      }
    }

    const statsRow = db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN fulfillment_status = 'completed' OR payment_status = 'confirmed' THEN total_price ELSE 0 END), 0) as total_sales,
        COALESCE(SUM(CASE WHEN fulfillment_status = 'completed' THEN profit_amount ELSE 0 END), 0) as total_profit,
        COUNT(*) as total_orders,
        COALESCE(SUM(CASE WHEN payment_status IN ('awaiting_payment', 'pending_review') THEN 1 ELSE 0 END), 0) as new_orders,
        COALESCE(SUM(CASE WHEN fulfillment_status = 'completed' THEN 1 ELSE 0 END), 0) as completed_orders,
        COALESCE(SUM(CASE WHEN payment_status = 'rejected' OR fulfillment_status IN ('failed', 'cancelled') THEN 1 ELSE 0 END), 0) as rejected_orders,
        COALESCE(SUM(CASE WHEN payment_status = 'pending_review' THEN 1 ELSE 0 END), 0) as pending_payments
      FROM orders
      WHERE created_at >= ${dateCondition}${upperBoundSql}
    `).get(...params) as Record<string, number>;

    const customerCount = (db.prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'customer'").get() as { cnt: number }).cnt;
    const activeProducts = (db.prepare('SELECT COUNT(*) as cnt FROM products WHERE is_visible = 1 AND is_available = 1').get() as { cnt: number }).cnt;

    const chartRows = db.prepare(`
      SELECT
        substr(created_at, 1, 10) as day,
        COALESCE(SUM(CASE WHEN payment_status = 'confirmed' OR fulfillment_status = 'completed' THEN total_price ELSE 0 END), 0) as sales,
        COALESCE(SUM(CASE WHEN fulfillment_status = 'completed' THEN profit_amount ELSE 0 END), 0) as profit,
        COUNT(*) as orders_count
      FROM orders
      WHERE created_at >= ${dateCondition}${upperBoundSql}
      GROUP BY substr(created_at, 1, 10)
      ORDER BY day ASC
    `).all(...params);

    let alofoqStatus: {
      configured: boolean;
      connected: boolean;
      balance: number | null;
      email: string | null;
      error?: string;
    } = {
      configured: isAlofoqConfigured(),
      connected: false,
      balance: null,
      email: null,
    };

    if (alofoqStatus.configured) {
      const prof = await fetchAlofoqProfile();
      if (prof.ok && prof.profile) {
        alofoqStatus = {
          configured: true,
          connected: true,
          balance: prof.profile.balance,
          email: prof.profile.email,
        };
      } else {
        alofoqStatus.error = prof.error;
      }
    }

    res.json({
      stats: {
        ...statsRow,
        total_customers: customerCount,
        active_products: activeProducts,
      },
      chart: chartRows,
      alofoqStatus,
    });
  });

  router.get('/admin/profits', (req: AuthedRequest, res) => {
    const range = String(req.query.range || 'month');
    const customFrom = String(req.query.from || '');
    const customTo = String(req.query.to || '');
    const sourceFilter = String(req.query.source || 'all');
    const search = String(req.query.search || '').trim();

    let dateCondition = "datetime('now', '-30 days')";
    const params: unknown[] = [];
    const whereClauses: string[] = [];

    if (range === 'today') {
      dateCondition = "date('now', 'start of day')";
      whereClauses.push(`o.created_at >= ${dateCondition}`);
    } else if (range === 'week') {
      dateCondition = "datetime('now', '-7 days')";
      whereClauses.push(`o.created_at >= ${dateCondition}`);
    } else if (range === 'year') {
      dateCondition = "datetime('now', '-365 days')";
      whereClauses.push(`o.created_at >= ${dateCondition}`);
    } else if (range === 'all') {
      whereClauses.push('1=1');
    } else if (range === 'custom' && customFrom) {
      whereClauses.push('o.created_at >= ?');
      params.push(`${customFrom} 00:00:00`);
      if (customTo) {
        whereClauses.push('o.created_at <= ?');
        params.push(`${customTo} 23:59:59`);
      }
    } else {
      whereClauses.push(`o.created_at >= ${dateCondition}`);
    }

    if (sourceFilter === 'api' || sourceFilter === 'manual') {
      whereClauses.push('o.source_type = ?');
      params.push(sourceFilter);
    }

    if (search) {
      whereClauses.push('(o.order_number LIKE ? OR o.product_name LIKE ? OR u.full_name LIKE ?)');
      const like = `%${search}%`;
      params.push(like, like, like);
    }

    const whereSql = whereClauses.join(' AND ');

    const summaryRow = db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN o.fulfillment_status = 'completed' THEN o.total_price ELSE 0 END), 0) as completed_revenue,
        COALESCE(SUM(CASE WHEN o.fulfillment_status = 'completed' THEN o.total_cost ELSE 0 END), 0) as total_cost,
        COALESCE(SUM(CASE WHEN o.fulfillment_status = 'completed' THEN o.profit_amount ELSE 0 END), 0) as net_profit,
        COALESCE(SUM(CASE WHEN o.fulfillment_status = 'completed' THEN 1 ELSE 0 END), 0) as completed_count,
        COALESCE(SUM(CASE WHEN o.payment_status = 'confirmed' AND o.fulfillment_status != 'completed' AND o.fulfillment_status != 'cancelled' THEN o.total_price ELSE 0 END), 0) as pending_fulfillment_revenue,
        COALESCE(SUM(CASE WHEN o.fulfillment_status = 'completed' AND o.source_type = 'api' THEN o.profit_amount ELSE 0 END), 0) as api_profit,
        COALESCE(SUM(CASE WHEN o.fulfillment_status = 'completed' AND o.source_type = 'manual' THEN o.profit_amount ELSE 0 END), 0) as manual_profit
      FROM orders o
      JOIN users u ON u.id = o.user_id
      WHERE ${whereSql}
    `).get(...params) as {
      completed_revenue: number;
      total_cost: number;
      net_profit: number;
      completed_count: number;
      pending_fulfillment_revenue: number;
      api_profit: number;
      manual_profit: number;
    };

    const avgMarginPercent =
      summaryRow.completed_revenue > 0
        ? roundCurrency((summaryRow.net_profit / summaryRow.completed_revenue) * 100, 2)
        : 0;

    const dailySeries = db.prepare(`
      SELECT
        substr(o.created_at, 1, 10) as day,
        COALESCE(SUM(CASE WHEN o.fulfillment_status = 'completed' THEN o.total_price ELSE 0 END), 0) as revenue,
        COALESCE(SUM(CASE WHEN o.fulfillment_status = 'completed' THEN o.total_cost ELSE 0 END), 0) as cost,
        COALESCE(SUM(CASE WHEN o.fulfillment_status = 'completed' THEN o.profit_amount ELSE 0 END), 0) as profit,
        COUNT(*) as orders_count
      FROM orders o
      JOIN users u ON u.id = o.user_id
      WHERE ${whereSql}
      GROUP BY substr(o.created_at, 1, 10)
      ORDER BY day ASC
    `).all(...params) as Array<{
      day: string;
      revenue: number;
      cost: number;
      profit: number;
      orders_count: number;
    }>;

    const topProducts = db.prepare(`
      SELECT
        o.product_id,
        o.product_name,
        o.source_type,
        COUNT(*) as orders_count,
        COALESCE(SUM(CASE WHEN o.fulfillment_status = 'completed' THEN o.total_price ELSE 0 END), 0) as revenue,
        COALESCE(SUM(CASE WHEN o.fulfillment_status = 'completed' THEN o.total_cost ELSE 0 END), 0) as cost,
        COALESCE(SUM(CASE WHEN o.fulfillment_status = 'completed' THEN o.profit_amount ELSE 0 END), 0) as profit
      FROM orders o
      JOIN users u ON u.id = o.user_id
      WHERE ${whereSql} AND o.fulfillment_status = 'completed'
      GROUP BY o.product_id, o.product_name, o.source_type
      ORDER BY profit DESC
      LIMIT 10
    `).all(...params);

    const orderRows = db.prepare(`
      SELECT
        o.id,
        o.order_number,
        u.full_name as customer_name,
        o.product_name,
        o.source_type,
        o.quantity,
        o.total_cost,
        o.total_price,
        o.profit_amount,
        o.payment_status,
        o.fulfillment_status,
        o.order_status,
        o.created_at
      FROM orders o
      JOIN users u ON u.id = o.user_id
      WHERE ${whereSql}
      ORDER BY o.id DESC
      LIMIT 250
    `).all(...params) as Array<{
      id: number;
      order_number: string;
      customer_name: string;
      product_name: string;
      source_type: 'manual' | 'api';
      quantity: number;
      total_cost: number;
      total_price: number;
      profit_amount: number;
      payment_status: string;
      fulfillment_status: string;
      order_status: string;
      created_at: string;
    }>;

    const orderMargins = orderRows.map((row) => {
      const marginPercent =
        row.total_price > 0 && row.fulfillment_status === 'completed'
          ? roundCurrency((row.profit_amount / row.total_price) * 100, 2)
          : row.total_price > 0
            ? roundCurrency(((row.total_price - row.total_cost) / row.total_price) * 100, 2)
            : 0;
      const estimatedProfit =
        row.fulfillment_status === 'completed'
          ? row.profit_amount
          : roundCurrency(row.total_price - row.total_cost, 4);

      return {
        ...row,
        estimated_profit: estimatedProfit,
        margin_percent: marginPercent,
      };
    });

    res.json({
      summary: {
        ...summaryRow,
        avg_margin_percent: avgMarginPercent,
      },
      dailySeries,
      topProducts,
      orderMargins,
    });
  });

  router.get('/admin/alofoq/profile', async (_req, res) => {
    if (!isAlofoqConfigured()) {
      res.json({ configured: false, connected: false, error: 'لم يتم تعيين ALOFOQ_API_TOKEN في متغيرات البيئة.' });
      return;
    }
    const result = await fetchAlofoqProfile();
    res.json({ configured: true, connected: result.ok, ...result });
  });

  router.post('/admin/alofoq/sync', async (req: AuthedRequest, res) => {
    if (!isAlofoqConfigured()) {
      res.status(400).json({ error: 'يرجى ضبط متغير البيئة ALOFOQ_API_TOKEN على الخادم قبل المزامنة.' });
      return;
    }

    const summary = await runAlofoqSync({
      trigger: 'manual',
      adminUserId: req.user!.id,
      adminName: req.user!.full_name,
      ipAddress: req.ip,
    });

    if (!summary.ok) {
      res.status(502).json({ error: summary.error || 'فشل جلب المنتجات من مزود الخدمة', summary });
      return;
    }

    res.json({
      ok: true,
      runId: summary.runId,
      status: summary.status,
      total: summary.providerTotal,
      providerTotal: summary.providerTotal,
      inserted: summary.inserted,
      updated: summary.updated,
      deactivated: summary.deactivated,
      failed: summary.failed,
      missingCategory: summary.missingCategory,
      invalidPrice: summary.invalidPrice,
      errors: summary.errors,
    });
  });

  router.get('/admin/alofoq/sync-runs', (_req, res) => {
    const runs = db.prepare('SELECT * FROM api_sync_runs ORDER BY id DESC LIMIT 20').all();
    const stats = db
      .prepare(`
        SELECT
          COUNT(*) as total_db,
          SUM(CASE WHEN source_type = 'api' THEN 1 ELSE 0 END) as api_imported,
          SUM(CASE WHEN source_type = 'api' AND is_available = 1 AND is_visible = 1 THEN 1 ELSE 0 END) as api_active,
          SUM(CASE WHEN source_type = 'api' AND is_available = 0 THEN 1 ELSE 0 END) as api_unavailable,
          SUM(CASE WHEN needs_review = 1 THEN 1 ELSE 0 END) as needs_review
        FROM products
      `)
      .get();
    const settings = getSettingsMap();
    res.json({
      runs,
      stats,
      auto_sync_interval_minutes: Number(settings.auto_sync_interval_minutes ?? 15),
    });
  });

  router.get('/admin/alofoq/compare', async (_req, res) => {
    if (!isAlofoqConfigured()) {
      res.json({
        configured: false,
        ok: false,
        error: 'لم يتم تعيين ALOFOQ_API_TOKEN في متغيرات البيئة.',
        items: [],
      });
      return;
    }

    const fetchRes = await fetchAlofoqProducts();
    if (!fetchRes.ok || !fetchRes.products) {
      res.status(502).json({
        configured: true,
        ok: false,
        error: fetchRes.error || 'تعذر جلب منتجات المزود للمقارنة',
        items: [],
      });
      return;
    }

    const localRows = db
      .prepare(`
        SELECT p.id, p.name, p.external_product_id, p.provider_price, p.selling_price,
               p.is_available, p.is_visible, p.needs_review, p.sync_issue, c.name as category_name
        FROM products p
        LEFT JOIN categories c ON c.id = p.category_id
        WHERE p.source_type = 'api' AND p.external_product_id IS NOT NULL
      `)
      .all() as Array<{
      id: number;
      name: string;
      external_product_id: number;
      provider_price: number;
      selling_price: number;
      is_available: number;
      is_visible: number;
      needs_review: number;
      sync_issue: string;
      category_name: string | null;
    }>;

    const localByExt = new Map<number, (typeof localRows)[number]>();
    for (const r of localRows) {
      localByExt.set(Number(r.external_product_id), r);
    }

    const seenExt = new Set<number>();
    const items = fetchRes.products.map((ap) => {
      seenExt.add(ap.id);
      const local = localByExt.get(ap.id);
      let sync_state: 'not_imported' | 'synced' | 'unavailable_local' | 'needs_review' | 'hidden_local' =
        'not_imported';
      if (local) {
        if (local.needs_review === 1) sync_state = 'needs_review';
        else if (!local.is_visible) sync_state = 'hidden_local';
        else if (!local.is_available) sync_state = 'unavailable_local';
        else sync_state = 'synced';
      }
      return {
        external_id: ap.id,
        name: ap.name,
        category_name: ap.category_name,
        provider_price: ap.price,
        provider_available: ap.available,
        product_type: ap.product_type,
        local_id: local?.id ?? null,
        local_name: local?.name ?? null,
        local_selling_price: local?.selling_price ?? null,
        local_is_available: local ? local.is_available === 1 : null,
        local_is_visible: local ? local.is_visible === 1 : null,
        sync_issue: local?.sync_issue ?? '',
        sync_state,
      };
    });

    // Also include locally imported API products that are missing on the provider side
    for (const local of localRows) {
      if (!seenExt.has(Number(local.external_product_id))) {
        items.push({
          external_id: local.external_product_id,
          name: local.name,
          category_name: local.category_name || '',
          provider_price: local.provider_price,
          provider_available: false,
          product_type: 'package',
          local_id: local.id,
          local_name: local.name,
          local_selling_price: local.selling_price,
          local_is_available: local.is_available === 1,
          local_is_visible: local.is_visible === 1,
          sync_issue: local.sync_issue || 'غير موجود حالياً لدى المزود',
          sync_state: 'unavailable_local',
        });
      }
    }

    res.json({
      configured: true,
      ok: true,
      externalTotal: fetchRes.products.length,
      importedCount: localRows.length,
      notImportedCount: items.filter((i) => i.sync_state === 'not_imported').length,
      unavailableCount: items.filter((i) => i.sync_state === 'unavailable_local').length,
      needsReviewCount: items.filter((i) => i.sync_state === 'needs_review').length,
      items,
    });
  });

  router.post('/admin/alofoq/import-one', async (req: AuthedRequest, res) => {
    const extId = Number(req.body?.external_id);
    if (!Number.isFinite(extId) || extId <= 0) {
      res.status(400).json({ error: 'معرف المنتج الخارجي غير صالح' });
      return;
    }
    if (!isAlofoqConfigured()) {
      res.status(400).json({ error: 'لم يتم تعيين ALOFOQ_API_TOKEN في متغيرات البيئة.' });
      return;
    }

    const summary = await runAlofoqSync({
      trigger: 'manual',
      adminUserId: req.user!.id,
      adminName: req.user!.full_name,
      ipAddress: req.ip,
      productsId: String(extId),
    });

    if (!summary.ok) {
      res.status(502).json({ error: summary.error || 'تعذر استيراد المنتج من المزود' });
      return;
    }
    res.json({ ok: true, summary });
  });

  router.get('/admin/alofoq/logs', (_req, res) => {
    const logs = db.prepare('SELECT * FROM api_logs ORDER BY id DESC LIMIT 100').all();
    res.json({ logs });
  });

  // Categories CRUD
  router.get('/admin/categories', (_req, res) => {
    const categories = db.prepare(`
      SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id) as product_count
      FROM categories c ORDER BY c.sort_order ASC, c.id ASC
    `).all();
    res.json({ categories });
  });

  router.post('/admin/categories', (req: AuthedRequest, res) => {
    const { name, name_en, description, image_url, parent_id, sort_order, show_on_home, is_active } = req.body ?? {};
    const cleanName = String(name || '').trim();
    if (!cleanName) {
      res.status(400).json({ error: 'اسم القسم مطلوب' });
      return;
    }
    const slug = `${slugify(cleanName)}-${crypto.randomInt(100, 999)}`;
    const info = db.prepare(`
      INSERT INTO categories (name, name_en, slug, description, image_url, parent_id, sort_order, show_on_home, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      cleanName,
      String(name_en || '').trim(),
      slug,
      String(description || '').trim(),
      String(image_url || '').trim(),
      parent_id ? Number(parent_id) : null,
      Number(sort_order ?? 0),
      show_on_home === false || show_on_home === 0 ? 0 : 1,
      is_active === false || is_active === 0 ? 0 : 1
    );

    const created = db.prepare('SELECT * FROM categories WHERE id = ?').get(info.lastInsertRowid);
    logAdminActivity({
      adminUserId: req.user!.id,
      adminName: req.user!.full_name,
      action: 'إضافة قسم جديد',
      entityType: 'category',
      entityId: Number(info.lastInsertRowid),
      details: { name: cleanName },
      ipAddress: req.ip,
    });
    res.status(201).json({ category: created });
  });

  router.put('/admin/categories/:id', (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM categories WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'القسم غير موجود' });
      return;
    }

    const b = req.body ?? {};
    db.prepare(`
      UPDATE categories SET
        name = ?, name_en = ?, description = ?, image_url = ?, parent_id = ?,
        sort_order = ?, show_on_home = ?, is_active = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(
      b.name !== undefined ? String(b.name).trim() : existing.name,
      b.name_en !== undefined ? String(b.name_en).trim() : existing.name_en,
      b.description !== undefined ? String(b.description).trim() : existing.description,
      b.image_url !== undefined ? String(b.image_url).trim() : existing.image_url,
      b.parent_id !== undefined ? (b.parent_id ? Number(b.parent_id) : null) : existing.parent_id,
      b.sort_order !== undefined ? Number(b.sort_order) : existing.sort_order,
      b.show_on_home !== undefined ? (b.show_on_home ? 1 : 0) : existing.show_on_home,
      b.is_active !== undefined ? (b.is_active ? 1 : 0) : existing.is_active,
      id
    );

    const updated = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
    logAdminActivity({
      adminUserId: req.user!.id,
      adminName: req.user!.full_name,
      action: 'تعديل قسم',
      entityType: 'category',
      entityId: id,
      ipAddress: req.ip,
    });
    res.json({ category: updated });
  });

  router.delete('/admin/categories/:id', (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    db.prepare('DELETE FROM categories WHERE id = ?').run(id);
    logAdminActivity({
      adminUserId: req.user!.id,
      adminName: req.user!.full_name,
      action: 'حذف قسم',
      entityType: 'category',
      entityId: id,
      ipAddress: req.ip,
    });
    res.json({ ok: true });
  });

  // Products & Pricing CRUD
  router.get('/admin/products', (_req, res) => {
    const products = db.prepare(`
      SELECT p.*, c.name as category_name
      FROM products p
      LEFT JOIN categories c ON c.id = p.category_id
      ORDER BY p.sort_order ASC, p.id DESC
    `).all();
    res.json({ products });
  });

  router.post('/admin/products', (req: AuthedRequest, res) => {
    const b = req.body ?? {};
    const cleanName = String(b.name || '').trim();
    if (!cleanName) {
      res.status(400).json({ error: 'اسم المنتج مطلوب' });
      return;
    }

    const settings = getSettingsMap();
    const dp = Number(settings.decimal_places ?? 2);
    const providerPrice = Math.max(0, Number(b.provider_price ?? 0));
    const pricingMode = (['fixed_price', 'fixed_margin', 'percent_margin'].includes(b.pricing_mode)
      ? b.pricing_mode
      : 'fixed_price') as PricingMode;
    const marginValue = Number(b.margin_value ?? 0);
    const sellingPrice =
      pricingMode === 'fixed_price'
        ? roundCurrency(Math.max(0, Number(b.selling_price ?? 0)), dp)
        : computeSellingPrice({ providerPrice, pricingMode, marginValue, decimalPlaces: dp });

    const paramsArr = Array.isArray(b.params)
      ? b.params.map((x: unknown) => String(x).trim()).filter(Boolean)
      : ['معرف اللاعب (Player ID)'];

    const productType = String(b.product_type || 'package');
    let qtyValuesJson: string | null = null;
    if (productType === 'quantity') {
      qtyValuesJson = JSON.stringify({
        min: Math.max(1, Number(b.qty_min ?? 1)),
        max: Math.max(1, Number(b.qty_max ?? 1000)),
      });
    } else if (productType === 'specific_package') {
      const vals = Array.isArray(b.qty_options)
        ? b.qty_options.map((v: unknown) => String(v).trim()).filter(Boolean)
        : ['1', '2', '5'];
      qtyValuesJson = JSON.stringify(vals);
    }

    const compareAtPrice = Math.max(0, roundCurrency(Number(b.compare_at_price ?? 0), dp));
    const offerBadge = String(b.offer_badge || '').trim().slice(0, 40);

    const info = db.prepare(`
      INSERT INTO products (
        name, name_en, description, category_id, source_type, product_type,
        qty_values_json, params_json, provider_price, pricing_mode, margin_value,
        selling_price, compare_at_price, offer_badge, price_locked, image_url, is_available, is_visible, is_featured, is_bestseller, sort_order
      ) VALUES (?, ?, ?, ?, 'manual', ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?)
    `).run(
      cleanName,
      String(b.name_en || '').trim(),
      String(b.description || '').trim(),
      b.category_id ? Number(b.category_id) : null,
      productType,
      qtyValuesJson,
      JSON.stringify(paramsArr),
      providerPrice,
      pricingMode,
      marginValue,
      sellingPrice,
      compareAtPrice,
      offerBadge,
      String(b.image_url || '').trim(),
      b.is_available === false || b.is_available === 0 ? 0 : 1,
      b.is_visible === false || b.is_visible === 0 ? 0 : 1,
      b.is_featured ? 1 : 0,
      b.is_bestseller ? 1 : 0,
      Number(b.sort_order ?? 10)
    );

    const created = db.prepare('SELECT * FROM products WHERE id = ?').get(info.lastInsertRowid);
    logAdminActivity({
      adminUserId: req.user!.id,
      adminName: req.user!.full_name,
      action: 'إضافة منتج يدوي',
      entityType: 'product',
      entityId: Number(info.lastInsertRowid),
      details: { name: cleanName, sellingPrice },
      ipAddress: req.ip,
    });
    res.status(201).json({ product: created });
  });

  router.put('/admin/products/:id', (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'المنتج غير موجود' });
      return;
    }

    const b = req.body ?? {};
    const settings = getSettingsMap();
    const dp = Number(settings.decimal_places ?? 2);

    const providerPrice =
      b.provider_price !== undefined ? Math.max(0, Number(b.provider_price)) : Number(existing.provider_price);
    const pricingMode = (
      b.pricing_mode && ['fixed_price', 'fixed_margin', 'percent_margin'].includes(b.pricing_mode)
        ? b.pricing_mode
        : existing.pricing_mode
    ) as PricingMode;
    const marginValue =
      b.margin_value !== undefined ? Number(b.margin_value) : Number(existing.margin_value);

    let sellingPrice = Number(existing.selling_price);
    if (pricingMode === 'fixed_price') {
      sellingPrice =
        b.selling_price !== undefined
          ? roundCurrency(Math.max(0, Number(b.selling_price)), dp)
          : sellingPrice;
    } else if (
      b.pricing_mode !== undefined ||
      b.margin_value !== undefined ||
      b.provider_price !== undefined
    ) {
      sellingPrice = computeSellingPrice({
        providerPrice,
        pricingMode,
        marginValue,
        decimalPlaces: dp,
      });
    }

    let qtyValuesJson = existing.qty_values_json as string | null;
    const productType = b.product_type !== undefined ? String(b.product_type) : String(existing.product_type);
    if (existing.source_type === 'manual' && (b.product_type !== undefined || b.qty_min !== undefined || b.qty_options !== undefined)) {
      if (productType === 'package') qtyValuesJson = null;
      else if (productType === 'quantity') {
        qtyValuesJson = JSON.stringify({
          min: Math.max(1, Number(b.qty_min ?? 1)),
          max: Math.max(1, Number(b.qty_max ?? 1000)),
        });
      } else if (productType === 'specific_package' && Array.isArray(b.qty_options)) {
        qtyValuesJson = JSON.stringify(b.qty_options.map((v: unknown) => String(v).trim()).filter(Boolean));
      }
    }

    const paramsJson =
      existing.source_type === 'manual' && Array.isArray(b.params)
        ? JSON.stringify(b.params.map((x: unknown) => String(x).trim()).filter(Boolean))
        : (existing.params_json as string);

    const compareAtPrice =
      b.compare_at_price !== undefined
        ? Math.max(0, roundCurrency(Number(b.compare_at_price), dp))
        : Number(existing.compare_at_price ?? 0);
    const offerBadge =
      b.offer_badge !== undefined
        ? String(b.offer_badge || '').trim().slice(0, 40)
        : String(existing.offer_badge ?? '');

    db.prepare(`
      UPDATE products SET
        name = ?, name_en = ?, description = ?, category_id = ?, product_type = ?,
        qty_values_json = ?, params_json = ?, provider_price = ?, pricing_mode = ?,
        margin_value = ?, selling_price = ?, compare_at_price = ?, offer_badge = ?, price_locked = ?, image_url = ?,
        is_available = ?, is_visible = ?, is_featured = ?, is_bestseller = ?,
        sort_order = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(
      b.name !== undefined ? String(b.name).trim() : existing.name,
      b.name_en !== undefined ? String(b.name_en).trim() : existing.name_en,
      b.description !== undefined ? String(b.description).trim() : existing.description,
      b.category_id !== undefined ? (b.category_id ? Number(b.category_id) : null) : existing.category_id,
      productType,
      qtyValuesJson,
      paramsJson,
      providerPrice,
      pricingMode,
      marginValue,
      sellingPrice,
      compareAtPrice,
      offerBadge,
      b.price_locked !== undefined ? (b.price_locked ? 1 : 0) : 1,
      b.image_url !== undefined ? String(b.image_url).trim() : existing.image_url,
      b.is_available !== undefined ? (b.is_available ? 1 : 0) : existing.is_available,
      b.is_visible !== undefined ? (b.is_visible ? 1 : 0) : existing.is_visible,
      b.is_featured !== undefined ? (b.is_featured ? 1 : 0) : existing.is_featured,
      b.is_bestseller !== undefined ? (b.is_bestseller ? 1 : 0) : existing.is_bestseller,
      b.sort_order !== undefined ? Number(b.sort_order) : existing.sort_order,
      id
    );

    const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
    logAdminActivity({
      adminUserId: req.user!.id,
      adminName: req.user!.full_name,
      action: 'تعديل منتج / تسعير',
      entityType: 'product',
      entityId: id,
      details: { sellingPrice, pricingMode },
      ipAddress: req.ip,
    });
    res.json({ product: updated });
  });

  router.put('/admin/products/:id/toggle', (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as
      | { id: number; is_visible: number; is_available: number }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'المنتج غير موجود' });
      return;
    }

    const b = req.body ?? {};
    const nextVisible = b.is_visible !== undefined ? (b.is_visible ? 1 : 0) : existing.is_visible;
    const nextAvailable = b.is_available !== undefined ? (b.is_available ? 1 : 0) : existing.is_available;

    db.prepare(`
      UPDATE products
      SET is_visible = ?, is_available = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(nextVisible, nextAvailable, id);

    const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
    logAdminActivity({
      adminUserId: req.user!.id,
      adminName: req.user!.full_name,
      action: 'تبديل ظهور/توفر منتج',
      entityType: 'product',
      entityId: id,
      details: { is_visible: nextVisible, is_available: nextAvailable },
      ipAddress: req.ip,
    });
    res.json({ product: updated });
  });

  router.delete('/admin/products/:id', (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const hasOrders = db.prepare('SELECT COUNT(*) as cnt FROM orders WHERE product_id = ?').get(id) as { cnt: number };
    if (hasOrders.cnt > 0) {
      db.prepare("UPDATE products SET is_visible = 0, is_available = 0, updated_at = datetime('now') WHERE id = ?").run(id);
      res.json({ ok: true, archived: true, message: 'تم إخفاء المنتج لارتباطه بطلبات سابقة.' });
      return;
    }
    db.prepare('DELETE FROM products WHERE id = ?').run(id);
    logAdminActivity({
      adminUserId: req.user!.id,
      adminName: req.user!.full_name,
      action: 'حذف منتج',
      entityType: 'product',
      entityId: id,
      ipAddress: req.ip,
    });
    res.json({ ok: true });
  });

  router.post('/admin/products/bulk-pricing', (req: AuthedRequest, res) => {
    const { product_ids, category_id, pricing_mode, margin_value } = req.body ?? {};
    if (!['fixed_margin', 'percent_margin'].includes(pricing_mode)) {
      res.status(400).json({ error: 'نوع الهامش الجماعي يجب أن يكون نسبة مئوية أو ربح ثابت' });
      return;
    }

    const settings = getSettingsMap();
    const dp = Number(settings.decimal_places ?? 2);
    const margin = Number(margin_value ?? 0);

    let targets: Array<{ id: number; provider_price: number }> = [];
    if (Array.isArray(product_ids) && product_ids.length > 0) {
      const placeholders = product_ids.map(() => '?').join(',');
      targets = db
        .prepare(`SELECT id, provider_price FROM products WHERE id IN (${placeholders})`)
        .all(...product_ids.map((x: unknown) => Number(x))) as Array<{ id: number; provider_price: number }>;
    } else if (category_id) {
      targets = db
        .prepare('SELECT id, provider_price FROM products WHERE category_id = ?')
        .all(Number(category_id)) as Array<{ id: number; provider_price: number }>;
    } else {
      targets = db.prepare('SELECT id, provider_price FROM products').all() as Array<{
        id: number;
        provider_price: number;
      }>;
    }

    const updateStmt = db.prepare(`
      UPDATE products SET pricing_mode = ?, margin_value = ?, selling_price = ?, price_locked = 1, updated_at = datetime('now')
      WHERE id = ?
    `);

    const tx = db.transaction(() => {
      for (const t of targets) {
        const sellingPrice = computeSellingPrice({
          providerPrice: t.provider_price,
          pricingMode: pricing_mode,
          marginValue: margin,
          decimalPlaces: dp,
        });
        updateStmt.run(pricing_mode, margin, sellingPrice, t.id);
      }
    });
    tx();

    logAdminActivity({
      adminUserId: req.user!.id,
      adminName: req.user!.full_name,
      action: 'تحديث تسعير جماعي',
      entityType: 'product',
      entityId: category_id ? `category:${category_id}` : 'bulk',
      details: { count: targets.length, pricing_mode, margin },
      ipAddress: req.ip,
    });

    res.json({ ok: true, updatedCount: targets.length });
  });

  // Orders & Sham Cash Verification
  router.get('/admin/orders', (req, res) => {
    const search = String(req.query.search || '').trim();
    const paymentStatus = String(req.query.payment_status || '');
    const fulfillmentStatus = String(req.query.fulfillment_status || '');

    const where: string[] = ['1=1'];
    const params: unknown[] = [];

    if (search) {
      where.push('(o.order_number LIKE ? OR o.product_name LIKE ? OR u.full_name LIKE ? OR u.email LIKE ?)');
      const like = `%${search}%`;
      params.push(like, like, like, like);
    }
    if (paymentStatus) {
      where.push('o.payment_status = ?');
      params.push(paymentStatus);
    }
    if (fulfillmentStatus) {
      where.push('o.fulfillment_status = ?');
      params.push(fulfillmentStatus);
    }

    const orders = db.prepare(`
      SELECT o.*, u.full_name as customer_name, u.email as customer_email, u.phone as customer_phone,
             p.transfer_reference, p.proof_image_url, p.status as payment_record_status,
             p.rejection_reason, p.reviewed_at
      FROM orders o
      JOIN users u ON u.id = o.user_id
      LEFT JOIN payments p ON p.order_id = o.id
      WHERE ${where.join(' AND ')}
      ORDER BY o.id DESC
      LIMIT 250
    `).all(...params);

    res.json({ orders });
  });

  router.post('/admin/orders/:id/confirm-payment', async (req: AuthedRequest, res) => {
    const orderId = Number(req.params.id);

    // Atomic lock prevents duplicate fulfillment on double-clicks or concurrent admin clicks
    let lockedOrder: {
      id: number;
      user_id: number;
      order_number: string;
      order_uuid: string;
      product_name: string;
      source_type: string;
      external_product_id: number | null;
      quantity: number;
      total_cost: number;
      total_price: number;
      customer_inputs_json: string;
    } | null = null;

    const lockTx = db.transaction(() => {
      const ord = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as
        | (typeof lockedOrder & { fulfillment_locked: number; payment_status: string; fulfillment_status: string })
        | undefined;

      if (!ord) {
        throw new Error('NOT_FOUND');
      }
      if (ord.fulfillment_locked === 1 || ord.fulfillment_status === 'completed') {
        throw new Error('ALREADY_LOCKED');
      }
      if (ord.payment_status === 'rejected') {
        throw new Error('REJECTED');
      }

      const upd = db.prepare(`
        UPDATE orders
        SET fulfillment_locked = 1,
            payment_status = 'confirmed',
            fulfillment_status = 'processing',
            order_status = 'جارٍ تنفيذ الشحن',
            updated_at = datetime('now')
        WHERE id = ? AND fulfillment_locked = 0
      `).run(orderId);

      if (upd.changes === 0) {
        throw new Error('ALREADY_LOCKED');
      }

      db.prepare(`
        UPDATE payments
        SET status = 'confirmed', reviewed_by = ?, reviewed_at = datetime('now'), updated_at = datetime('now')
        WHERE order_id = ?
      `).run(req.user!.id, orderId);

      lockedOrder = ord;
    });

    try {
      lockTx();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'NOT_FOUND') {
        res.status(404).json({ error: 'الطلب غير موجود' });
        return;
      }
      if (msg === 'ALREADY_LOCKED') {
        res.status(409).json({ error: 'هذا الطلب تم تأكيده أو يجري تنفيذه بالفعل لمنع التكرار.' });
        return;
      }
      if (msg === 'REJECTED') {
        res.status(400).json({ error: 'لا يمكن تأكيد طلب مرفوض.' });
        return;
      }
      res.status(500).json({ error: 'تعذر تأكيد الطلب' });
      return;
    }

    const order = lockedOrder!;
    createNotification({
      userId: order.user_id,
      targetRole: 'customer',
      type: 'payment',
      title: 'تم تأكيد الدفع',
      message: `تم تأكيد الدفع للطلب رقم ${order.order_number} وجارٍ تنفيذ الشحن الآن.`,
      relatedOrderId: order.id,
    });

    logAdminActivity({
      adminUserId: req.user!.id,
      adminName: req.user!.full_name,
      action: 'تأكيد دفع الطلب',
      entityType: 'order',
      entityId: order.id,
      details: { orderNumber: order.order_number, sourceType: order.source_type },
      ipAddress: req.ip,
    });

    // If manual product -> stay in confirmed/processing state for manual delivery completion
    if (order.source_type !== 'api' || !order.external_product_id) {
      db.prepare(`
        UPDATE orders
        SET order_status = 'تم تأكيد الدفع', fulfillment_status = 'processing', updated_at = datetime('now')
        WHERE id = ?
      `).run(order.id);
      const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id);
      res.json({ ok: true, order: updated, message: 'تم تأكيد الدفع بنجاح. الطلب جاهز للتسليم اليدوي.' });
      return;
    }

    // API Fulfillment via Alofoqtech using unique order_uuid
    await executeAlofoqOrderFulfillment(order);

    const finalOrder = db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id);
    res.json({ ok: true, order: finalOrder });
  });

  router.post('/admin/orders/:id/reject-payment', (req: AuthedRequest, res) => {
    const orderId = Number(req.params.id);
    const reason = String(req.body?.reason || 'تعذر مطابقة إيصال التحويل').trim().slice(0, 300);

    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as
      | { id: number; user_id: number; order_number: string; fulfillment_status: string }
      | undefined;

    if (!order) {
      res.status(404).json({ error: 'الطلب غير موجود' });
      return;
    }
    if (order.fulfillment_status === 'completed') {
      res.status(400).json({ error: 'لا يمكن رفض طلب مكتمل الشحن' });
      return;
    }

    const tx = db.transaction(() => {
      db.prepare(`
        UPDATE orders
        SET payment_status = 'rejected', fulfillment_status = 'cancelled', order_status = 'مرفوض', admin_notes = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(reason, orderId);

      db.prepare(`
        UPDATE payments
        SET status = 'rejected', rejection_reason = ?, reviewed_by = ?, reviewed_at = datetime('now'), updated_at = datetime('now')
        WHERE order_id = ?
      `).run(reason, req.user!.id, orderId);
    });
    tx();

    createNotification({
      userId: order.user_id,
      targetRole: 'customer',
      type: 'payment',
      title: 'تم رفض الدفع',
      message: `تم رفض الدفع للطلب رقم ${order.order_number}. السبب: ${reason}`,
      relatedOrderId: order.id,
    });

    logAdminActivity({
      adminUserId: req.user!.id,
      adminName: req.user!.full_name,
      action: 'رفض دفع الطلب',
      entityType: 'order',
      entityId: orderId,
      details: { reason },
      ipAddress: req.ip,
    });

    res.json({ ok: true });
  });

  router.post('/admin/orders/:id/recheck', async (req: AuthedRequest, res) => {
    const orderId = Number(req.params.id);
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as
      | {
          id: number;
          user_id: number;
          order_number: string;
          order_uuid: string;
          product_name: string;
          provider_order_id: string | null;
          total_cost: number;
          total_price: number;
          source_type: string;
        }
      | undefined;

    if (!order) {
      res.status(404).json({ error: 'الطلب غير موجود' });
      return;
    }
    if (order.source_type !== 'api') {
      res.status(400).json({ error: 'هذا الطلب يدوي ولا يتبع مزود API' });
      return;
    }

    const useUuid = !order.provider_order_id;
    const key = order.provider_order_id || order.order_uuid;
    const checkRes = await checkAlofoqOrders([key], useUuid);

    if (!checkRes.ok || !checkRes.items || checkRes.items.length === 0) {
      res.status(502).json({ error: checkRes.error || 'تعذر جلب حالة الطلب من مزود الخدمة' });
      return;
    }

    const item = checkRes.items[0];
    const actualCost = item.price > 0 ? item.price : order.total_cost;
    const profit = roundCurrency(order.total_price - actualCost, 4);

    if (item.status === 'accept') {
      db.prepare(`
        UPDATE orders SET
          provider_order_id = ?, provider_status = 'accept',
          provider_response_json = ?, fulfillment_status = 'completed',
          order_status = 'مكتمل', total_cost = ?, profit_amount = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(item.order_id, JSON.stringify(item), actualCost, profit, order.id);

      createNotification({
        userId: order.user_id,
        targetRole: 'customer',
        type: 'order',
        title: 'اكتمال الشحن',
        message: `تم تحديث حالة طلبك رقم ${order.order_number} إلى مكتمل.`,
        relatedOrderId: order.id,
      });
    } else if (item.status === 'reject') {
      db.prepare(`
        UPDATE orders SET
          provider_order_id = ?, provider_status = 'reject',
          provider_response_json = ?, fulfillment_status = 'failed',
          order_status = 'فشل الشحن', updated_at = datetime('now')
        WHERE id = ?
      `).run(item.order_id, JSON.stringify(item), order.id);
    } else {
      db.prepare(`
        UPDATE orders SET
          provider_order_id = ?, provider_status = 'wait',
          provider_response_json = ?, fulfillment_status = 'processing',
          order_status = 'جارٍ تنفيذ الشحن', updated_at = datetime('now')
        WHERE id = ?
      `).run(item.order_id, JSON.stringify(item), order.id);
    }

    logAdminActivity({
      adminUserId: req.user!.id,
      adminName: req.user!.full_name,
      action: 'إعادة التحقق من حالة الطلب عبر API',
      entityType: 'order',
      entityId: order.id,
      details: { providerStatus: item.status },
      ipAddress: req.ip,
    });

    const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id);
    res.json({ ok: true, order: updated });
  });

  router.post('/admin/orders/:id/manual-status', (req: AuthedRequest, res) => {
    const orderId = Number(req.params.id);
    const { fulfillment_status, admin_notes } = req.body ?? {};
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as
      | { id: number; user_id: number; order_number: string; total_cost: number; total_price: number }
      | undefined;

    if (!order) {
      res.status(404).json({ error: 'الطلب غير موجود' });
      return;
    }

    const statusMap: Record<string, string> = {
      processing: 'جارٍ تنفيذ الشحن',
      completed: 'مكتمل',
      failed: 'فشل الشحن',
      cancelled: 'ملغي',
    };

    if (!statusMap[fulfillment_status]) {
      res.status(400).json({ error: 'حالة غير صالحة' });
      return;
    }

    const profit =
      fulfillment_status === 'completed' ? roundCurrency(order.total_price - order.total_cost, 4) : 0;

    db.prepare(`
      UPDATE orders SET
        fulfillment_status = ?,
        order_status = ?,
        profit_amount = ?,
        admin_notes = ?,
        updated_at = datetime('now')
      WHERE id = ?
    `).run(fulfillment_status, statusMap[fulfillment_status], profit, String(admin_notes || '').trim(), orderId);

    createNotification({
      userId: order.user_id,
      targetRole: 'customer',
      type: 'order',
      title: `تحديث حالة الطلب ${order.order_number}`,
      message: `أصبحت حالة طلبك الآن: ${statusMap[fulfillment_status]}.`,
      relatedOrderId: order.id,
    });

    logAdminActivity({
      adminUserId: req.user!.id,
      adminName: req.user!.full_name,
      action: 'تحديث حالة الشحن يدوياً',
      entityType: 'order',
      entityId: orderId,
      details: { fulfillment_status },
      ipAddress: req.ip,
    });

    const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    res.json({ ok: true, order: updated });
  });

  // Customers Management
  router.get('/admin/customers', (req, res) => {
    const search = String(req.query.search || '').trim();
    const where = search ? 'WHERE (u.full_name LIKE ? OR u.email LIKE ? OR u.phone LIKE ?)' : '';
    const params = search ? [`%${search}%`, `%${search}%`, `%${search}%`] : [];

    const customers = db.prepare(`
      SELECT u.id, u.full_name, u.email, u.phone, u.role, u.is_active, u.email_verified, u.wallet_balance, u.created_at,
             COUNT(o.id) as orders_count,
             COALESCE(SUM(CASE WHEN o.payment_status = 'confirmed' OR o.fulfillment_status = 'completed' THEN o.total_price ELSE 0 END), 0) as total_spent
      FROM users u
      LEFT JOIN orders o ON o.user_id = u.id
      ${where}
      GROUP BY u.id
      ORDER BY u.id DESC
    `).all(...params);

    res.json({ customers });
  });

  router.get('/admin/customers/:id', (req, res) => {
    const id = Number(req.params.id);
    const customer = db.prepare(
      'SELECT id, full_name, email, phone, role, is_active, email_verified, wallet_balance, created_at FROM users WHERE id = ?'
    ).get(id);
    if (!customer) {
      res.status(404).json({ error: 'العميل غير موجود' });
      return;
    }
    const orders = db.prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC').all(id);
    res.json({ customer, orders });
  });

  router.put('/admin/customers/:id', (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const target = db.prepare('SELECT id, role, is_active FROM users WHERE id = ?').get(id) as
      | { id: number; role: string; is_active: number }
      | undefined;
    if (!target) {
      res.status(404).json({ error: 'المستخدم غير موجود' });
      return;
    }

    const { is_active, role, issue_reset_code } = req.body ?? {};
    if (id === req.user!.id && is_active === false) {
      res.status(400).json({ error: 'لا يمكنك تعطيل حسابك الشخصي أثناء تسجيل الدخول' });
      return;
    }

    if (is_active !== undefined) {
      db.prepare("UPDATE users SET is_active = ?, updated_at = datetime('now') WHERE id = ?").run(is_active ? 1 : 0, id);
      if (!is_active) {
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
      }
    }

    if (role && (role === 'admin' || role === 'customer')) {
      if (id === req.user!.id && role !== 'admin') {
        res.status(400).json({ error: 'لا يمكنك إزالة صلاحية المدير عن حسابك الحالي' });
        return;
      }
      db.prepare("UPDATE users SET role = ?, updated_at = datetime('now') WHERE id = ?").run(role, id);
    }

    let generatedResetCode: string | undefined;
    if (issue_reset_code) {
      generatedResetCode = crypto.randomBytes(4).toString('hex').toUpperCase();
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
      db.prepare(`
        UPDATE users SET reset_token_hash = ?, reset_token_expires_at = ?, updated_at = datetime('now') WHERE id = ?
      `).run(hashToken(generatedResetCode), expiresAt, id);
    }

    logAdminActivity({
      adminUserId: req.user!.id,
      adminName: req.user!.full_name,
      action: 'تحديث بيانات / صلاحيات عميل',
      entityType: 'user',
      entityId: id,
      details: { is_active, role, issuedReset: Boolean(issue_reset_code) },
      ipAddress: req.ip,
    });

    const updated = db.prepare(
      'SELECT id, full_name, email, phone, role, is_active, email_verified, wallet_balance, created_at FROM users WHERE id = ?'
    ).get(id);
    res.json({ ok: true, customer: updated, reset_code: generatedResetCode });
  });

  // Admin Wallet Top-Up Review & Manual Balance Adjustment
  router.get('/admin/wallet-topups', (req, res) => {
    const status = String(req.query.status || '').trim();
    const search = String(req.query.search || '').trim();
    const where: string[] = ['1=1'];
    const params: unknown[] = [];

    if (status && ['pending_review', 'approved', 'rejected'].includes(status)) {
      where.push('wt.status = ?');
      params.push(status);
    }
    if (search) {
      where.push('(wt.topup_number LIKE ? OR wt.transfer_reference LIKE ? OR u.full_name LIKE ? OR u.email LIKE ?)');
      const like = `%${search}%`;
      params.push(like, like, like, like);
    }

    const topups = db.prepare(`
      SELECT wt.*, u.full_name as customer_name, u.email as customer_email, u.phone as customer_phone,
             u.wallet_balance as customer_wallet_balance
      FROM wallet_topups wt
      JOIN users u ON u.id = wt.user_id
      WHERE ${where.join(' AND ')}
      ORDER BY wt.id DESC
      LIMIT 250
    `).all(...params);

    const stats = db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN status = 'pending_review' THEN 1 ELSE 0 END), 0) as pending_count,
        COALESCE(SUM(CASE WHEN status = 'pending_review' THEN amount ELSE 0 END), 0) as pending_amount,
        COALESCE(SUM(CASE WHEN status = 'approved' THEN amount ELSE 0 END), 0) as approved_amount,
        COUNT(*) as total_count
      FROM wallet_topups
    `).get();

    res.json({ topups, stats });
  });

  router.post('/admin/wallet-topups/:id/approve', (req: AuthedRequest, res) => {
    const topupId = Number(req.params.id);
    const settings = getSettingsMap();
    const dp = Number(settings.decimal_places ?? 2);
    const rawApprovedAmount = req.body?.approved_amount;
    const adminNotes = String(req.body?.admin_notes || '').trim().slice(0, 300);

    let resultPayload: {
      topup: Record<string, unknown>;
      userId: number;
      topupNumber: string;
      creditAmount: number;
      currency: string;
      newBalance: number;
    } | null = null;

    const tx = db.transaction(() => {
      const topup = db.prepare('SELECT * FROM wallet_topups WHERE id = ?').get(topupId) as
        | {
            id: number;
            topup_number: string;
            user_id: number;
            amount: number;
            currency: string;
            status: string;
          }
        | undefined;

      if (!topup) throw new Error('NOT_FOUND');
      if (topup.status !== 'pending_review') throw new Error('ALREADY_PROCESSED');

      const creditAmount =
        rawApprovedAmount !== undefined && rawApprovedAmount !== '' && Number.isFinite(Number(rawApprovedAmount))
          ? roundCurrency(Number(rawApprovedAmount), dp)
          : roundCurrency(topup.amount, dp);

      if (creditAmount <= 0 || creditAmount > 100000) {
        throw new Error('INVALID_AMOUNT');
      }

      const lockUpd = db.prepare(`
        UPDATE wallet_topups
        SET status = 'approved',
            amount = ?,
            admin_notes = ?,
            reviewed_by = ?,
            reviewed_at = datetime('now'),
            updated_at = datetime('now')
        WHERE id = ? AND status = 'pending_review'
      `).run(creditAmount, adminNotes, req.user!.id, topupId);

      if (lockUpd.changes === 0) throw new Error('ALREADY_PROCESSED');

      db.prepare(`
        UPDATE users
        SET wallet_balance = ROUND(wallet_balance + ?, 4), updated_at = datetime('now')
        WHERE id = ?
      `).run(creditAmount, topup.user_id);

      const userRow = db.prepare('SELECT wallet_balance FROM users WHERE id = ?').get(topup.user_id) as {
        wallet_balance: number;
      };
      const newBalance = Number(userRow.wallet_balance ?? 0);

      db.prepare(`
        INSERT INTO wallet_transactions (user_id, type, amount, balance_after, reference_type, reference_id, description)
        VALUES (?, 'topup', ?, ?, 'topup', ?, ?)
      `).run(topup.user_id, creditAmount, newBalance, topup.id, `شحن رصيد شام كاش (${topup.topup_number})`);

      const updatedTopup = db.prepare('SELECT * FROM wallet_topups WHERE id = ?').get(topupId) as Record<string, unknown>;
      resultPayload = {
        topup: updatedTopup,
        userId: topup.user_id,
        topupNumber: topup.topup_number,
        creditAmount,
        currency: topup.currency,
        newBalance,
      };
    });

    try {
      tx();
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'NOT_FOUND') {
        res.status(404).json({ error: 'طلب شحن الرصيد غير موجود' });
        return;
      }
      if (code === 'ALREADY_PROCESSED') {
        res.status(409).json({ error: 'تمت معالجة طلب الشحن هذا مسبقاً لمنع تكرار الإضافة.' });
        return;
      }
      if (code === 'INVALID_AMOUNT') {
        res.status(400).json({ error: 'مبلغ الاعتماد غير صالح' });
        return;
      }
      res.status(500).json({ error: 'تعذر اعتماد طلب شحن الرصيد' });
      return;
    }

    const p = resultPayload!;
    createNotification({
      userId: p.userId,
      targetRole: 'customer',
      type: 'payment',
      title: 'تمت إضافة الرصيد لمحفظتك',
      message: `تمت الموافقة على طلب الشحن ${p.topupNumber} وإضافة ${p.creditAmount} ${p.currency} إلى رصيدك.`,
    });

    logAdminActivity({
      adminUserId: req.user!.id,
      adminName: req.user!.full_name,
      action: 'اعتماد شحن رصيد شام كاش',
      entityType: 'wallet_topup',
      entityId: topupId,
      details: { topupNumber: p.topupNumber, creditAmount: p.creditAmount, userId: p.userId },
      ipAddress: req.ip,
    });

    res.json({ ok: true, topup: p.topup, newBalance: p.newBalance });
  });

  router.post('/admin/wallet-topups/:id/reject', (req: AuthedRequest, res) => {
    const topupId = Number(req.params.id);
    const reason = String(req.body?.reason || 'تعذر مطابقة إيصال التحويل عبر شام كاش').trim().slice(0, 300);

    const topup = db.prepare('SELECT id, user_id, topup_number, status FROM wallet_topups WHERE id = ?').get(topupId) as
      | { id: number; user_id: number; topup_number: string; status: string }
      | undefined;

    if (!topup) {
      res.status(404).json({ error: 'طلب شحن الرصيد غير موجود' });
      return;
    }
    if (topup.status !== 'pending_review') {
      res.status(409).json({ error: 'لا يمكن رفض طلب تمت معالجته مسبقاً' });
      return;
    }

    const upd = db.prepare(`
      UPDATE wallet_topups
      SET status = 'rejected',
          rejection_reason = ?,
          reviewed_by = ?,
          reviewed_at = datetime('now'),
          updated_at = datetime('now')
      WHERE id = ? AND status = 'pending_review'
    `).run(reason, req.user!.id, topupId);

    if (upd.changes === 0) {
      res.status(409).json({ error: 'تمت معالجة الطلب مسبقاً' });
      return;
    }

    createNotification({
      userId: topup.user_id,
      targetRole: 'customer',
      type: 'payment',
      title: 'تم رفض طلب شحن الرصيد',
      message: `تم رفض طلب شحن الرصيد ${topup.topup_number}. السبب: ${reason}`,
    });

    logAdminActivity({
      adminUserId: req.user!.id,
      adminName: req.user!.full_name,
      action: 'رفض شحن رصيد شام كاش',
      entityType: 'wallet_topup',
      entityId: topupId,
      details: { reason },
      ipAddress: req.ip,
    });

    res.json({ ok: true });
  });

  router.post('/admin/customers/:id/wallet-adjust', (req: AuthedRequest, res) => {
    const customerId = Number(req.params.id);
    const amount = Number(req.body?.amount);
    const note = String(req.body?.note || 'تعديل رصيد إداري').trim().slice(0, 200);

    if (!Number.isFinite(amount) || amount === 0 || Math.abs(amount) > 100000) {
      res.status(400).json({ error: 'يرجى إدخال مبلغ تعديل صالح غير صفري' });
      return;
    }

    let newBalance = 0;
    const tx = db.transaction(() => {
      const cust = db.prepare('SELECT id, wallet_balance FROM users WHERE id = ?').get(customerId) as
        | { id: number; wallet_balance: number }
        | undefined;
      if (!cust) throw new Error('NOT_FOUND');

      const nextBal = Math.round((Number(cust.wallet_balance ?? 0) + amount) * 10000) / 10000;
      if (nextBal < 0) throw new Error('NEGATIVE_BALANCE');

      db.prepare("UPDATE users SET wallet_balance = ?, updated_at = datetime('now') WHERE id = ?").run(nextBal, customerId);
      db.prepare(`
        INSERT INTO wallet_transactions (user_id, type, amount, balance_after, reference_type, reference_id, description)
        VALUES (?, 'admin_adjustment', ?, ?, 'admin', ?, ?)
      `).run(customerId, amount, nextBal, req.user!.id, note);
      newBalance = nextBal;
    });

    try {
      tx();
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'NOT_FOUND') {
        res.status(404).json({ error: 'العميل غير موجود' });
        return;
      }
      if (code === 'NEGATIVE_BALANCE') {
        res.status(400).json({ error: 'لا يمكن أن يصبح رصيد العميل بالسالب' });
        return;
      }
      res.status(500).json({ error: 'تعذر تعديل الرصيد' });
      return;
    }

    logAdminActivity({
      adminUserId: req.user!.id,
      adminName: req.user!.full_name,
      action: 'تعديل رصيد محفظة عميل',
      entityType: 'user',
      entityId: customerId,
      details: { amount, newBalance, note },
      ipAddress: req.ip,
    });

    res.json({ ok: true, wallet_balance: newBalance });
  });

  // Payment Methods CRUD
  router.get('/admin/payment-methods', (_req, res) => {
    const methods = db.prepare('SELECT * FROM payment_methods ORDER BY sort_order ASC, id ASC').all();
    res.json({ paymentMethods: methods });
  });

  router.post('/admin/payment-methods', (req: AuthedRequest, res) => {
    const b = req.body ?? {};
    const name = String(b.name || '').trim();
    if (!name) {
      res.status(400).json({ error: 'اسم طريقة الدفع مطلوب' });
      return;
    }
    const code = slugify(String(b.code || name)) + '-' + crypto.randomInt(10, 99);
    const info = db.prepare(`
      INSERT INTO payment_methods (name, code, account_number, account_holder, qr_image_url, instructions, is_active, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      name,
      code,
      String(b.account_number || '').trim(),
      String(b.account_holder || '').trim(),
      String(b.qr_image_url || '').trim(),
      String(b.instructions || '').trim(),
      b.is_active === false || b.is_active === 0 ? 0 : 1,
      Number(b.sort_order ?? 10)
    );
    const created = db.prepare('SELECT * FROM payment_methods WHERE id = ?').get(info.lastInsertRowid);
    logAdminActivity({
      adminUserId: req.user!.id,
      adminName: req.user!.full_name,
      action: 'إضافة طريقة دفع',
      entityType: 'payment_method',
      entityId: Number(info.lastInsertRowid),
      ipAddress: req.ip,
    });
    res.status(201).json({ paymentMethod: created });
  });

  router.put('/admin/payment-methods/:id', (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM payment_methods WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'طريقة الدفع غير موجودة' });
      return;
    }
    const b = req.body ?? {};
    db.prepare(`
      UPDATE payment_methods SET
        name = ?, account_number = ?, account_holder = ?, qr_image_url = ?,
        instructions = ?, is_active = ?, sort_order = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(
      b.name !== undefined ? String(b.name).trim() : existing.name,
      b.account_number !== undefined ? String(b.account_number).trim() : existing.account_number,
      b.account_holder !== undefined ? String(b.account_holder).trim() : existing.account_holder,
      b.qr_image_url !== undefined ? String(b.qr_image_url).trim() : existing.qr_image_url,
      b.instructions !== undefined ? String(b.instructions).trim() : existing.instructions,
      b.is_active !== undefined ? (b.is_active ? 1 : 0) : existing.is_active,
      b.sort_order !== undefined ? Number(b.sort_order) : existing.sort_order,
      id
    );
    const updated = db.prepare('SELECT * FROM payment_methods WHERE id = ?').get(id);
    logAdminActivity({
      adminUserId: req.user!.id,
      adminName: req.user!.full_name,
      action: 'تحديث طريقة دفع',
      entityType: 'payment_method',
      entityId: id,
      ipAddress: req.ip,
    });
    res.json({ paymentMethod: updated });
  });

  router.delete('/admin/payment-methods/:id', (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    db.prepare('DELETE FROM payment_methods WHERE id = ?').run(id);
    logAdminActivity({
      adminUserId: req.user!.id,
      adminName: req.user!.full_name,
      action: 'حذف طريقة دفع',
      entityType: 'payment_method',
      entityId: id,
      ipAddress: req.ip,
    });
    res.json({ ok: true });
  });

  // Site Images Upload & Media Library
  router.post('/admin/upload-image', upload.single('image'), (req: AuthedRequest, res) => {
    if (!req.file) {
      res.status(400).json({ error: 'يرجى اختيار صورة للرفع' });
      return;
    }
    try {
      const url = saveValidatedImage(req.file, UPLOAD_PATHS.site, '/uploads/site');
      logAdminActivity({
        adminUserId: req.user!.id,
        adminName: req.user!.full_name,
        action: 'رفع صورة للموقع',
        entityType: 'media',
        entityId: url,
        ipAddress: req.ip,
      });
      res.status(201).json({ url });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'فشل رفع الصورة' });
    }
  });

  router.get('/admin/images', (_req, res) => {
    const uploaded = fs
      .readdirSync(UPLOAD_PATHS.site)
      .filter((f) => /\.(jpg|jpeg|png|webp)$/i.test(f))
      .map((f) => ({ filename: f, url: `/uploads/site/${f}`, removable: true }));

    const builtinDir = path.resolve(process.cwd(), 'src/assets/images');
    const builtins = fs.existsSync(builtinDir)
      ? fs
          .readdirSync(builtinDir)
          .filter((f) => /\.(jpg|jpeg|png|webp)$/i.test(f))
          .map((f) => ({ filename: f, url: `/src/assets/images/${f}`, removable: false }))
      : [];

    res.json({ images: [...uploaded, ...builtins] });
  });

  router.delete('/admin/images/:filename', (req: AuthedRequest, res) => {
    const filename = path.basename(String(req.params.filename || ''));
    const resolved = path.resolve(UPLOAD_PATHS.site, filename);
    if (!resolved.startsWith(path.resolve(UPLOAD_PATHS.site) + path.sep)) {
      res.status(400).json({ error: 'اسم ملف غير صالح' });
      return;
    }
    if (fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }
    logAdminActivity({
      adminUserId: req.user!.id,
      adminName: req.user!.full_name,
      action: 'حذف صورة مرفوعة',
      entityType: 'media',
      entityId: filename,
      ipAddress: req.ip,
    });
    res.json({ ok: true });
  });

  // Announcements / Ad Bar CRUD
  router.get('/admin/announcements', (_req, res) => {
    const announcements = db
      .prepare('SELECT * FROM announcements ORDER BY sort_order ASC, id ASC')
      .all();
    res.json({ announcements });
  });

  router.post('/admin/announcements', (req: AuthedRequest, res) => {
    const b = req.body ?? {};
    const title = String(b.title || '').trim().slice(0, 220);
    if (!title) {
      res.status(400).json({ error: 'نص الإعلان مطلوب' });
      return;
    }

    const badgeText = String(b.badge_text || '').trim().slice(0, 40);
    const linkType = ['none', 'url', 'category', 'wallet', 'orders'].includes(String(b.link_type))
      ? String(b.link_type)
      : 'none';
    let linkValue = String(b.link_value || '').trim().slice(0, 300);

    if (linkType === 'url' && linkValue) {
      const safeUrl = /^https?:\/\//i.test(linkValue) || linkValue.startsWith('/');
      if (!safeUrl) {
        res.status(400).json({ error: 'الرابط يجب أن يبدأ بـ https:// أو http:// أو /' });
        return;
      }
    } else if (linkType === 'none' || linkType === 'wallet' || linkType === 'orders') {
      linkValue = '';
    }

    const accentStyle = ['burgundy', 'gold', 'emerald', 'obsidian'].includes(String(b.accent_style))
      ? String(b.accent_style)
      : 'burgundy';
    const sortOrder = Number.isFinite(Number(b.sort_order)) ? Number(b.sort_order) : 0;
    const isActive = b.is_active === false || b.is_active === 0 ? 0 : 1;

    const info = db.prepare(`
      INSERT INTO announcements (title, badge_text, link_type, link_value, accent_style, sort_order, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(title, badgeText, linkType, linkValue, accentStyle, sortOrder, isActive);

    const created = db.prepare('SELECT * FROM announcements WHERE id = ?').get(info.lastInsertRowid);
    logAdminActivity({
      adminUserId: req.user!.id,
      adminName: req.user!.full_name,
      action: 'إضافة إعلان للشريط العلوي',
      entityType: 'announcement',
      entityId: Number(info.lastInsertRowid),
      details: { title },
      ipAddress: req.ip,
    });
    res.status(201).json({ announcement: created });
  });

  router.put('/admin/announcements/:id', (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM announcements WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'الإعلان غير موجود' });
      return;
    }

    const b = req.body ?? {};
    const title = b.title !== undefined ? String(b.title).trim().slice(0, 220) : String(existing.title);
    if (!title) {
      res.status(400).json({ error: 'نص الإعلان مطلوب' });
      return;
    }

    const badgeText =
      b.badge_text !== undefined ? String(b.badge_text).trim().slice(0, 40) : String(existing.badge_text);
    const linkType =
      b.link_type !== undefined && ['none', 'url', 'category', 'wallet', 'orders'].includes(String(b.link_type))
        ? String(b.link_type)
        : String(existing.link_type);
    let linkValue =
      b.link_value !== undefined ? String(b.link_value).trim().slice(0, 300) : String(existing.link_value);

    if (linkType === 'url' && linkValue) {
      const safeUrl = /^https?:\/\//i.test(linkValue) || linkValue.startsWith('/');
      if (!safeUrl) {
        res.status(400).json({ error: 'الرابط يجب أن يبدأ بـ https:// أو http:// أو /' });
        return;
      }
    } else if (linkType === 'none' || linkType === 'wallet' || linkType === 'orders') {
      linkValue = '';
    }

    const accentStyle =
      b.accent_style !== undefined && ['burgundy', 'gold', 'emerald', 'obsidian'].includes(String(b.accent_style))
        ? String(b.accent_style)
        : String(existing.accent_style);
    const sortOrder =
      b.sort_order !== undefined && Number.isFinite(Number(b.sort_order))
        ? Number(b.sort_order)
        : Number(existing.sort_order);
    const isActive =
      b.is_active !== undefined ? (b.is_active === false || b.is_active === 0 ? 0 : 1) : Number(existing.is_active);

    db.prepare(`
      UPDATE announcements SET
        title = ?, badge_text = ?, link_type = ?, link_value = ?,
        accent_style = ?, sort_order = ?, is_active = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(title, badgeText, linkType, linkValue, accentStyle, sortOrder, isActive, id);

    const updated = db.prepare('SELECT * FROM announcements WHERE id = ?').get(id);
    logAdminActivity({
      adminUserId: req.user!.id,
      adminName: req.user!.full_name,
      action: 'تحديث إعلان الشريط العلوي',
      entityType: 'announcement',
      entityId: id,
      details: { title, isActive },
      ipAddress: req.ip,
    });
    res.json({ announcement: updated });
  });

  router.delete('/admin/announcements/:id', (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    db.prepare('DELETE FROM announcements WHERE id = ?').run(id);
    logAdminActivity({
      adminUserId: req.user!.id,
      adminName: req.user!.full_name,
      action: 'حذف إعلان من الشريط العلوي',
      entityType: 'announcement',
      entityId: id,
      ipAddress: req.ip,
    });
    res.json({ ok: true });
  });

  // Site Settings
  router.put('/admin/settings', (req: AuthedRequest, res) => {
    const updates = req.body ?? {};
    const allowedKeys = new Set([
      'site_name',
      'site_description',
      'site_logo',
      'hero_image',
      'hero_title',
      'hero_subtitle',
      'primary_color',
      'accent_color',
      'currency',
      'currency_symbol',
      'decimal_places',
      'default_margin_type',
      'default_margin_value',
      'cart_enabled',
      'maintenance_mode',
      'contact_email',
      'contact_phone',
      'instagram_handle',
      'developer_name',
      'alofoq_base_url',
      'auto_sync_interval_minutes',
      'ad_bar_enabled',
      'ad_bar_speed',
      'ad_bar_shimmer',
    ]);

    const upsert = db.prepare(`
      INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
    `);

    const tx = db.transaction(() => {
      for (const [k, v] of Object.entries(updates)) {
        if (allowedKeys.has(k)) {
          upsert.run(k, String(v ?? ''));
        }
      }
    });
    tx();

    if (updates.auto_sync_interval_minutes !== undefined) {
      rescheduleAutoSync();
    }

    logAdminActivity({
      adminUserId: req.user!.id,
      adminName: req.user!.full_name,
      action: 'تحديث إعدادات المنصة',
      entityType: 'settings',
      entityId: 'global',
      ipAddress: req.ip,
    });

    res.json({ ok: true, settings: getSettingsMap() });
  });

  router.get('/admin/activity-logs', (_req, res) => {
    const logs = db.prepare('SELECT * FROM admin_activity_logs ORDER BY id DESC LIMIT 150').all();
    res.json({ logs });
  });

  // Export clean full-stack site package as ZIP (Admin-only, excludes secrets, DB, and customer proofs)
  router.get('/admin/export-zip', (req: AuthedRequest, res) => {
    const rootDir = process.cwd();
    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = `idleb-gams-full-site-${dateStamp}.zip`;

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');

    const archive = new ZipArchive({ zlib: { level: 9 } });

    archive.on('error', (err: Error) => {
      if (!res.headersSent) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'تعذر إنشاء الملف المضغوط' });
      } else {
        res.end();
      }
    });

    archive.pipe(res);

    const includeDirs = ['src', 'server', 'public', 'flutter_app'];
    for (const dir of includeDirs) {
      const fullPath = path.join(rootDir, dir);
      if (fs.existsSync(fullPath)) {
        archive.directory(fullPath, dir);
      }
    }

    // Include public uploaded media (logos, banners, QR images) but NEVER private proofs
    if (fs.existsSync(UPLOAD_PATHS.site)) {
      archive.directory(UPLOAD_PATHS.site, 'uploads/site');
    }

    const includeFiles = [
      'server.ts',
      'index.html',
      'package.json',
      'tsconfig.json',
      'vite.config.ts',
      'metadata.json',
      '.env.example',
      '.gitignore',
    ];
    for (const file of includeFiles) {
      const fullPath = path.join(rootDir, file);
      if (fs.existsSync(fullPath)) {
        archive.file(fullPath, { name: file });
      }
    }

    const deployGuide = `# IDLEB GAMS - دليل تشغيل ونشر المتجر الكامل

## المميزات المضمنة في الحزمة
- متجر متكامل لشحن الألعاب والتطبيقات والبطاقات الرقمية بتصميم مخصص للجوال والكمبيوتر
- شاشة دخول بالشعار الفاخر وتحميل تدريجي من 0% إلى 100%
- شريط إعلانات علوي متحرك بعرض الشاشة مع إضاءة متدرجة وإدارة كاملة من لوحة الأدمن
- نظام المحفظة الإلكترونية وشحن الرصيد يدوياً عبر شام كاش (مع الباركود ورفع إثبات التحويل)
- بوابة إتمام الطلب عبر المحفظة أو الدفع اليدوي بشام كاش
- ربط API خارجي مع منصة الأفق ومزامنة المنتجات والتنفيذ الآلي
- لوحة تحكم شاملة للأدمن تتضمن تقارير الأرباح والهوامش

## خطوات التشغيل على خادمك (Node.js 22+)
1. فك الضغط عن الملف في مجلد المشروع.
2. أنشئ ملف \`.env\` بالاعتماد على \`.env.example\` وأضف مفاتيحك السرية:
   - \`ALOFOQ_API_TOKEN\`
   - \`ALOFOQ_BASE_URL=https://api.alofoqtech.com\`
   - \`ADMIN_BOOTSTRAP_PASSCODE\` (كود سري لتهيئة حساب الأدمن لأول مرة)
3. ثبّت الاعتماديات:
   \`\`\`bash
   npm install
   \`\`\`
4. ابنِ واجهة الإنتاج:
   \`\`\`bash
   npm run build
   \`\`\`
5. شغّل الخادم على المنفذ 3000:
   \`\`\`bash
   NODE_ENV=production npm start
   \`\`\`
`;
    archive.append(deployGuide, { name: 'README-DEPLOY.md' });

    logAdminActivity({
      adminUserId: req.user!.id,
      adminName: req.user!.full_name,
      action: 'تصدير حزمة الموقع المضغوطة (ZIP)',
      entityType: 'system',
      entityId: filename,
      ipAddress: req.ip,
    });

    void archive.finalize();
  });

  return router;
}
