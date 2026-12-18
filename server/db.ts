import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
const PROOFS_DIR = path.resolve(UPLOADS_DIR, 'proofs');
const ASSETS_UPLOADS_DIR = path.resolve(UPLOADS_DIR, 'site');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(PROOFS_DIR, { recursive: true });
fs.mkdirSync(ASSETS_UPLOADS_DIR, { recursive: true });

export const DB_PATH = path.resolve(DATA_DIR, 'idleb_gams.db');
export const DEFAULT_SHAM_CASH_QR_URL =
  '/assets/aistudio/7865a78f-d7ac-471d-a204-b1e6ff9527f2_73E11C4F-88F4-49AD-8567-7A2769544D53_8d02b028.jpeg';
export const UPLOAD_PATHS = {
  root: UPLOADS_DIR,
  proofs: PROOFS_DIR,
  site: ASSETS_UPLOADS_DIR,
};

export const db = new Database(DB_PATH);
db.pragma('busy_timeout = 5000');
db.pragma('journal_mode = DELETE');
db.pragma('foreign_keys = ON');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'customer' CHECK(role IN ('admin', 'customer')),
      is_active INTEGER NOT NULL DEFAULT 1,
      email_verified INTEGER NOT NULL DEFAULT 0,
      wallet_balance REAL NOT NULL DEFAULT 0,
      reset_token_hash TEXT,
      reset_token_expires_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      name_en TEXT NOT NULL DEFAULT '',
      slug TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      parent_id INTEGER,
      external_category_id INTEGER,
      sort_order INTEGER NOT NULL DEFAULT 0,
      show_on_home INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (parent_id) REFERENCES categories(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      name_en TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      category_id INTEGER,
      source_type TEXT NOT NULL DEFAULT 'manual' CHECK(source_type IN ('manual', 'api')),
      external_product_id INTEGER UNIQUE,
      external_parent_id INTEGER,
      external_category_name TEXT NOT NULL DEFAULT '',
      product_type TEXT NOT NULL DEFAULT 'package',
      qty_values_json TEXT,
      params_json TEXT NOT NULL DEFAULT '[]',
      provider_price REAL NOT NULL DEFAULT 0,
      pricing_mode TEXT NOT NULL DEFAULT 'percent_margin' CHECK(pricing_mode IN ('fixed_price', 'fixed_margin', 'percent_margin')),
      margin_value REAL NOT NULL DEFAULT 15,
      selling_price REAL NOT NULL DEFAULT 0,
      price_locked INTEGER NOT NULL DEFAULT 0,
      image_url TEXT NOT NULL DEFAULT '',
      is_available INTEGER NOT NULL DEFAULT 1,
      is_visible INTEGER NOT NULL DEFAULT 1,
      is_featured INTEGER NOT NULL DEFAULT 0,
      is_bestseller INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS payment_methods (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE,
      account_number TEXT NOT NULL DEFAULT '',
      account_holder TEXT NOT NULL DEFAULT '',
      qr_image_url TEXT NOT NULL DEFAULT '',
      instructions TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT NOT NULL UNIQUE,
      order_uuid TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      product_name TEXT NOT NULL,
      source_type TEXT NOT NULL DEFAULT 'manual',
      external_product_id INTEGER,
      quantity REAL NOT NULL DEFAULT 1,
      unit_provider_cost REAL NOT NULL DEFAULT 0,
      unit_selling_price REAL NOT NULL DEFAULT 0,
      total_cost REAL NOT NULL DEFAULT 0,
      total_price REAL NOT NULL DEFAULT 0,
      profit_amount REAL NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'USD',
      customer_inputs_json TEXT NOT NULL DEFAULT '{}',
      payment_method_id INTEGER,
      payment_method_name TEXT NOT NULL DEFAULT '',
      payment_status TEXT NOT NULL DEFAULT 'awaiting_payment' CHECK(payment_status IN ('awaiting_payment', 'pending_review', 'confirmed', 'rejected')),
      fulfillment_status TEXT NOT NULL DEFAULT 'pending' CHECK(fulfillment_status IN ('pending', 'processing', 'completed', 'failed', 'cancelled')),
      order_status TEXT NOT NULL DEFAULT 'بانتظار الدفع',
      provider_order_id TEXT,
      provider_status TEXT,
      provider_response_json TEXT,
      provider_error TEXT,
      fulfillment_locked INTEGER NOT NULL DEFAULT 0,
      admin_notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
      FOREIGN KEY (payment_method_id) REFERENCES payment_methods(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL UNIQUE,
      user_id INTEGER NOT NULL,
      payment_method_id INTEGER,
      amount REAL NOT NULL DEFAULT 0,
      transfer_reference TEXT NOT NULL DEFAULT '',
      proof_image_url TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending_review' CHECK(status IN ('pending_review', 'confirmed', 'rejected')),
      reviewed_by INTEGER,
      reviewed_at TEXT,
      rejection_reason TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (payment_method_id) REFERENCES payment_methods(id) ON DELETE SET NULL,
      FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      target_role TEXT NOT NULL DEFAULT 'customer' CHECK(target_role IN ('admin', 'customer')),
      type TEXT NOT NULL DEFAULT 'order',
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      related_order_id INTEGER,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (related_order_id) REFERENCES orders(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS api_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      endpoint TEXT NOT NULL,
      method TEXT NOT NULL DEFAULT 'GET',
      request_params_json TEXT NOT NULL DEFAULT '{}',
      response_status INTEGER NOT NULL DEFAULT 0,
      response_body_json TEXT NOT NULL DEFAULT '{}',
      success INTEGER NOT NULL DEFAULT 0,
      error_message TEXT NOT NULL DEFAULT '',
      duration_ms INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_user_id INTEGER,
      admin_name TEXT NOT NULL DEFAULT '',
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL DEFAULT '',
      entity_id TEXT NOT NULL DEFAULT '',
      details_json TEXT NOT NULL DEFAULT '{}',
      ip_address TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (admin_user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS wallet_topups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      topup_number TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL,
      payment_method_id INTEGER,
      payment_method_name TEXT NOT NULL DEFAULT 'شام كاش - Sham Cash',
      amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'USD',
      transfer_reference TEXT NOT NULL DEFAULT '',
      proof_image_url TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending_review' CHECK(status IN ('pending_review', 'approved', 'rejected')),
      reviewed_by INTEGER,
      reviewed_at TEXT,
      rejection_reason TEXT NOT NULL DEFAULT '',
      admin_notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (payment_method_id) REFERENCES payment_methods(id) ON DELETE SET NULL,
      FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS wallet_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('topup', 'order_payment', 'refund', 'admin_adjustment')),
      amount REAL NOT NULL,
      balance_after REAL NOT NULL,
      reference_type TEXT NOT NULL DEFAULT '',
      reference_id INTEGER,
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      badge_text TEXT NOT NULL DEFAULT '',
      link_type TEXT NOT NULL DEFAULT 'none' CHECK(link_type IN ('none', 'url', 'category', 'wallet', 'orders')),
      link_value TEXT NOT NULL DEFAULT '',
      accent_style TEXT NOT NULL DEFAULT 'burgundy' CHECK(accent_style IN ('burgundy', 'gold', 'emerald', 'obsidian')),
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS favorites (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, product_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS api_sync_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      trigger_type TEXT NOT NULL DEFAULT 'manual' CHECK(trigger_type IN ('manual', 'scheduled')),
      status TEXT NOT NULL DEFAULT 'running' CHECK(status IN ('running', 'success', 'partial', 'failed')),
      provider_total INTEGER NOT NULL DEFAULT 0,
      inserted_count INTEGER NOT NULL DEFAULT 0,
      updated_count INTEGER NOT NULL DEFAULT 0,
      deactivated_count INTEGER NOT NULL DEFAULT 0,
      failed_count INTEGER NOT NULL DEFAULT 0,
      missing_category_count INTEGER NOT NULL DEFAULT 0,
      invalid_price_count INTEGER NOT NULL DEFAULT 0,
      error_message TEXT NOT NULL DEFAULT '',
      report_json TEXT NOT NULL DEFAULT '{}',
      started_at TEXT NOT NULL DEFAULT (datetime('now')),
      finished_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);
    CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at);
    CREATE INDEX IF NOT EXISTS idx_orders_payment_status ON orders(payment_status);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, target_role, is_read);
    CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id, is_visible);
    CREATE INDEX IF NOT EXISTS idx_products_visible_avail ON products(is_visible, is_available, sort_order);
    CREATE INDEX IF NOT EXISTS idx_products_ext_id ON products(external_product_id);
    CREATE INDEX IF NOT EXISTS idx_wallet_topups_user ON wallet_topups(user_id, status);
    CREATE INDEX IF NOT EXISTS idx_wallet_tx_user ON wallet_transactions(user_id, id);
    CREATE INDEX IF NOT EXISTS idx_announcements_active ON announcements(is_active, sort_order);
    CREATE INDEX IF NOT EXISTS idx_favorites_user ON favorites(user_id, product_id);
    CREATE INDEX IF NOT EXISTS idx_api_sync_runs_started ON api_sync_runs(id DESC);
  `);

  const userCols = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  if (!userCols.some((c) => c.name === 'wallet_balance')) {
    db.exec('ALTER TABLE users ADD COLUMN wallet_balance REAL NOT NULL DEFAULT 0');
  }
  if (!userCols.some((c) => c.name === 'firebase_uid')) {
    db.exec('ALTER TABLE users ADD COLUMN firebase_uid TEXT');
  }
  if (!userCols.some((c) => c.name === 'auth_provider')) {
    db.exec("ALTER TABLE users ADD COLUMN auth_provider TEXT NOT NULL DEFAULT 'local'");
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_firebase_uid ON users(firebase_uid) WHERE firebase_uid IS NOT NULL');

  const productCols = db.prepare('PRAGMA table_info(products)').all() as Array<{ name: string }>;
  if (!productCols.some((c) => c.name === 'compare_at_price')) {
    db.exec('ALTER TABLE products ADD COLUMN compare_at_price REAL NOT NULL DEFAULT 0');
  }
  if (!productCols.some((c) => c.name === 'offer_badge')) {
    db.exec("ALTER TABLE products ADD COLUMN offer_badge TEXT NOT NULL DEFAULT ''");
  }
  if (!productCols.some((c) => c.name === 'needs_review')) {
    db.exec('ALTER TABLE products ADD COLUMN needs_review INTEGER NOT NULL DEFAULT 0');
  }
  if (!productCols.some((c) => c.name === 'sync_issue')) {
    db.exec("ALTER TABLE products ADD COLUMN sync_issue TEXT NOT NULL DEFAULT ''");
  }
  if (!productCols.some((c) => c.name === 'last_synced_at')) {
    db.exec('ALTER TABLE products ADD COLUMN last_synced_at TEXT');
  }

  const orderCols = db.prepare('PRAGMA table_info(orders)').all() as Array<{ name: string }>;
  if (!orderCols.some((c) => c.name === 'batch_request_id')) {
    db.exec('ALTER TABLE orders ADD COLUMN batch_request_id TEXT');
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_orders_user_batch ON orders(user_id, batch_request_id)');

  seedDefaults();
}

function seedDefaults(): void {
  const defaultLogoUrl = '/src/assets/images/logo_idleb_luxury_1796301664910.jpg';
  const defaultHeroUrl = '/src/assets/images/hero_luxury_esports_1797412707462.jpg';
  const defaultSettings: Record<string, string> = {
    site_name: 'IDLEB GAMS',
    site_description: 'اشحن ألعابك وتطبيقاتك المفضلة بسرعة وأمان، واستمتع بتجربة شحن رقمية مختلفة مع IDLEB GAMS.',
    site_logo: defaultLogoUrl,
    hero_image: defaultHeroUrl,
    hero_title: 'عالمك الرقمي يبدأ من هنا',
    hero_subtitle: 'منصة شحن رقمية فاخرة تمنحك وصولاً فورياً وموثوقاً لعملات الألعاب، رصيد التطبيقات، وبطاقات الهدايا العالمية.',
    primary_color: '#35101B',
    accent_color: '#C5A46D',
    currency: 'USD',
    currency_symbol: '$',
    decimal_places: '2',
    default_margin_type: 'percent_margin',
    default_margin_value: '15',
    cart_enabled: 'true',
    maintenance_mode: 'false',
    contact_email: 'support@idlebgams.com',
    contact_phone: '+963 900 000 000',
    instagram_handle: '@xlb_me',
    developer_name: 'MOOHAMED',
    alofoq_base_url: process.env.ALOFOQ_BASE_URL || 'https://api.alofoqtech.com',
    auto_sync_interval_minutes: '15',
    ad_bar_enabled: 'true',
    ad_bar_speed: 'medium',
    ad_bar_shimmer: 'true',
  };

  const insertSetting = db.prepare(`
    INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)
  `);
  const insertSettingsTx = db.transaction(() => {
    for (const [k, v] of Object.entries(defaultSettings)) {
      insertSetting.run(k, v);
    }
    db.prepare(`UPDATE settings SET value = ?, updated_at = datetime('now') WHERE key = 'site_logo' AND trim(value) = ''`).run(defaultLogoUrl);
    db.prepare(`UPDATE settings SET value = ?, updated_at = datetime('now') WHERE key = 'hero_image' AND value IN ('/src/assets/images/hero_idleb_gaming_1796296267900.jpg', '/src/assets/images/hero_obsidian_monolith_1796301665424.jpg')`).run(defaultHeroUrl);
  });
  insertSettingsTx();

  const pmCount = db.prepare('SELECT COUNT(*) as cnt FROM payment_methods').get() as { cnt: number };
  if (pmCount.cnt === 0) {
    db.prepare(`
      INSERT INTO payment_methods (name, code, account_number, account_holder, qr_image_url, instructions, is_active, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'شام كاش - Sham Cash',
      'sham_cash',
      'SC-963-0048-2291',
      'MOOHAMED - IDLEB GAMS',
      DEFAULT_SHAM_CASH_QR_URL,
      'امسح باركود شام كاش الظاهر أو حوّل المبلغ عبر تطبيق شام كاش، ثم أرفق صورة إثبات التحويل مع رقم العملية لتتم مراجعته وإضافة الرصيد أو تنفيذ الطلب فوراً.',
      1,
      1
    );
  } else {
    db.prepare(`
      UPDATE payment_methods
      SET qr_image_url = ?, updated_at = datetime('now')
      WHERE code = 'sham_cash' AND (qr_image_url IS NULL OR trim(qr_image_url) = '')
    `).run(DEFAULT_SHAM_CASH_QR_URL);
  }

  const catCount = db.prepare('SELECT COUNT(*) as cnt FROM categories').get() as { cnt: number };
  if (catCount.cnt === 0) {
    const categories = [
      {
        name: 'شحن الألعاب',
        name_en: 'Game Top-ups',
        slug: 'game-topups',
        description: 'شحن فوري لعملات الألعاب العالمية بأعلى موثوقية',
        image_url: '/src/assets/images/cat_games_obsidian_1796301666562.jpg',
        sort_order: 1,
      },
      {
        name: 'شحن التطبيقات',
        name_en: 'App Recharge',
        slug: 'app-recharge',
        description: 'رصيد ومجوهرات تطبيقات البث والمحادثة الفورية',
        image_url: '/src/assets/images/cat_apps_obsidian_1796301666002.jpg',
        sort_order: 2,
      },
      {
        name: 'بطاقات الهدايا',
        name_en: 'Gift Cards',
        slug: 'gift-cards',
        description: 'بطاقات متاجر الألعاب العالمية والمنصات الرقمية',
        image_url: '/src/assets/images/cat_cards_obsidian_1796301666271.jpg',
        sort_order: 3,
      },
      {
        name: 'الاشتراكات الرقمية',
        name_en: 'Digital Subscriptions',
        slug: 'digital-subscriptions',
        description: 'باقات شهرية وسنوية لمنصات الترفيه والإنتاجية',
        image_url: '/src/assets/images/cat_digital_subs_1796296268702.jpg',
        sort_order: 4,
      },
      {
        name: 'خدمات الألعاب',
        name_en: 'Gaming Services',
        slug: 'gaming-services',
        description: 'تفعيل رويال باس وعضويات VIP وخدمات الحسابات',
        image_url: '/src/assets/images/cat_game_topup_1796296267235.jpg',
        sort_order: 5,
      },
      {
        name: 'منتجات مميزة',
        name_en: 'Featured Products',
        slug: 'featured-products',
        description: 'الأكثر طلباً لدى مجتمع اللاعبين في IDLEB GAMS',
        image_url: '/src/assets/images/hero_obsidian_monolith_1796301665424.jpg',
        sort_order: 6,
      },
    ];

    const insertCat = db.prepare(`
      INSERT INTO categories (name, name_en, slug, description, image_url, sort_order, show_on_home, is_active)
      VALUES (?, ?, ?, ?, ?, ?, 1, 1)
    `);
    for (const c of categories) {
      insertCat.run(c.name, c.name_en, c.slug, c.description, c.image_url, c.sort_order);
    }
  } else {
    db.prepare(`UPDATE categories SET image_url = '/src/assets/images/cat_games_obsidian_1796301666562.jpg' WHERE slug = 'game-topups' AND image_url = '/src/assets/images/cat_game_topup_1796296267235.jpg'`).run();
    db.prepare(`UPDATE categories SET image_url = '/src/assets/images/cat_apps_obsidian_1796301666002.jpg' WHERE slug = 'app-recharge' AND image_url = '/src/assets/images/cat_app_recharge_1796296268171.jpg'`).run();
    db.prepare(`UPDATE categories SET image_url = '/src/assets/images/cat_cards_obsidian_1796301666271.jpg' WHERE slug = 'gift-cards' AND image_url = '/src/assets/images/cat_gift_cards_1796296267507.jpg'`).run();
    db.prepare(`UPDATE categories SET image_url = '/src/assets/images/cat_game_topup_1796296267235.jpg' WHERE slug = 'gaming-services' AND (trim(image_url) = '' OR image_url = '/src/assets/images/cat_games_obsidian_1796301666562.jpg')`).run();
    db.prepare(`UPDATE categories SET image_url = '/src/assets/images/hero_obsidian_monolith_1796301665424.jpg' WHERE slug = 'featured-products' AND image_url = '/src/assets/images/prod_pubg_royal_1796296270623.jpg'`).run();
  }

  const prodCount = db.prepare('SELECT COUNT(*) as cnt FROM products').get() as { cnt: number };
  if (prodCount.cnt === 0) {
    const getCatId = (slug: string): number | null => {
      const row = db.prepare('SELECT id FROM categories WHERE slug = ?').get(slug) as { id: number } | undefined;
      return row ? row.id : null;
    };

    const seedProducts = [
      {
        name: 'PUBG Mobile — 60 UC',
        name_en: 'PUBG Mobile 60 UC',
        description: 'شحن شدات ببجي موبايل العالمية عن طريق معرف اللاعب ID بشكل مباشر وموثوق.',
        category_id: getCatId('game-topups'),
        product_type: 'package',
        qty_values_json: null,
        params_json: JSON.stringify(['معرف اللاعب (Player ID)']),
        provider_price: 0.88,
        pricing_mode: 'fixed_price',
        margin_value: 0.12,
        selling_price: 1.00,
        compare_at_price: 0,
        offer_badge: '',
        image_url: '/src/assets/images/prod_pubg_royal_1796296270623.jpg',
        is_featured: 1,
        is_bestseller: 1,
        sort_order: 1,
      },
      {
        name: 'PUBG Mobile — 325 UC',
        name_en: 'PUBG Mobile 325 UC',
        description: 'باقة شحن 325 شدة ببجي موبايل مع رصيد إضافي فوري على حسابك.',
        category_id: getCatId('game-topups'),
        product_type: 'package',
        qty_values_json: null,
        params_json: JSON.stringify(['معرف اللاعب (Player ID)']),
        provider_price: 4.35,
        pricing_mode: 'fixed_price',
        margin_value: 0.65,
        selling_price: 5.00,
        compare_at_price: 5.75,
        offer_badge: 'عرض خاص',
        image_url: '/src/assets/images/prod_pubg_gold_1797412706954.jpg',
        is_featured: 1,
        is_bestseller: 1,
        sort_order: 2,
      },
      {
        name: 'Free Fire — 530 جواهر',
        name_en: 'Free Fire 530 Diamonds',
        description: 'شحن جواهر فري فاير مباشرة عبر معرف اللاعب بسرعة فائقة.',
        category_id: getCatId('game-topups'),
        product_type: 'specific_package',
        qty_values_json: JSON.stringify(['1', '2', '3', '5']),
        params_json: JSON.stringify(['معرف اللاعب (Player ID)']),
        provider_price: 4.50,
        pricing_mode: 'fixed_price',
        margin_value: 0.70,
        selling_price: 5.20,
        compare_at_price: 0,
        offer_badge: '',
        image_url: '/src/assets/images/prod_freefire_gems_1797412706696.jpg',
        is_featured: 1,
        is_bestseller: 1,
        sort_order: 3,
      },
      {
        name: 'عملات TikTok Live — شحن مباشر',
        name_en: 'TikTok Live Coins',
        description: 'اشحن رصيد عملات تيك توك لدعم البث المباشر بمرونة كاملة في الكمية.',
        category_id: getCatId('app-recharge'),
        product_type: 'quantity',
        qty_values_json: JSON.stringify({ min: 100, max: 10000 }),
        params_json: JSON.stringify(['اسم المستخدم (Username)']),
        provider_price: 0.011,
        pricing_mode: 'fixed_price',
        margin_value: 0.002,
        selling_price: 0.013,
        compare_at_price: 0,
        offer_badge: '',
        image_url: '/src/assets/images/prod_tiktok_coins_1797412707208.jpg',
        is_featured: 1,
        is_bestseller: 1,
        sort_order: 4,
      },
      {
        name: 'بطاقة PlayStation Store — 20$ US',
        name_en: 'PlayStation Store $20 US',
        description: 'بطاقة رصيد متجر بلايستيشن الأمريكي أصلية ومضمونة 100%.',
        category_id: getCatId('gift-cards'),
        product_type: 'package',
        qty_values_json: null,
        params_json: JSON.stringify(['البريد الإلكتروني للاستلام']),
        provider_price: 18.60,
        pricing_mode: 'fixed_price',
        margin_value: 1.40,
        selling_price: 20.00,
        compare_at_price: 21.50,
        offer_badge: 'وفر 7%',
        image_url: '/src/assets/images/prod_psn_card_1797412708453.jpg',
        is_featured: 1,
        is_bestseller: 0,
        sort_order: 5,
      },
      {
        name: 'اشتراك Discord Nitro — شهر واحد',
        name_en: 'Discord Nitro 1 Month',
        description: 'ترقية حساب ديسكورد الرسمي بمزايا Nitro الكاملة والبث بدقة 4K.',
        category_id: getCatId('digital-subscriptions'),
        product_type: 'package',
        qty_values_json: null,
        params_json: JSON.stringify(['اسم مستخدم ديسكورد']),
        provider_price: 8.20,
        pricing_mode: 'fixed_price',
        margin_value: 1.79,
        selling_price: 9.99,
        compare_at_price: 11.99,
        offer_badge: 'خصم لفترة محدودة',
        image_url: '/src/assets/images/prod_discord_nitro_1797412708110.jpg',
        is_featured: 1,
        is_bestseller: 1,
        sort_order: 6,
      },
    ];

    const insertProd = db.prepare(`
      INSERT INTO products (
        name, name_en, description, category_id, source_type, product_type,
        qty_values_json, params_json, provider_price, pricing_mode, margin_value,
        selling_price, compare_at_price, offer_badge, price_locked, image_url, is_available, is_visible, is_featured, is_bestseller, sort_order
      ) VALUES (?, ?, ?, ?, 'manual', ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 1, 1, ?, ?, ?)
    `);

    for (const p of seedProducts) {
      insertProd.run(
        p.name, p.name_en, p.description, p.category_id, p.product_type,
        p.qty_values_json, p.params_json, p.provider_price, p.pricing_mode, p.margin_value,
        p.selling_price, p.compare_at_price, p.offer_badge, p.image_url, p.is_featured, p.is_bestseller, p.sort_order
      );
    }
  } else {
    db.prepare(`UPDATE products SET image_url = '/src/assets/images/prod_pubg_gold_1797412706954.jpg', compare_at_price = CASE WHEN compare_at_price = 0 THEN 5.75 ELSE compare_at_price END, offer_badge = CASE WHEN trim(offer_badge) = '' THEN 'عرض خاص' ELSE offer_badge END WHERE name_en = 'PUBG Mobile 325 UC' AND image_url = '/src/assets/images/cat_game_topup_1796296267235.jpg'`).run();
    db.prepare(`UPDATE products SET image_url = '/src/assets/images/prod_freefire_gems_1797412706696.jpg' WHERE name_en = 'Free Fire 530 Diamonds' AND image_url = '/src/assets/images/cat_game_topup_1796296267235.jpg'`).run();
    db.prepare(`UPDATE products SET image_url = '/src/assets/images/prod_tiktok_coins_1797412707208.jpg' WHERE name_en = 'TikTok Live Coins' AND image_url = '/src/assets/images/cat_app_recharge_1796296268171.jpg'`).run();
    db.prepare(`UPDATE products SET image_url = '/src/assets/images/prod_psn_card_1797412708453.jpg', compare_at_price = CASE WHEN compare_at_price = 0 THEN 21.50 ELSE compare_at_price END, offer_badge = CASE WHEN trim(offer_badge) = '' THEN 'وفر 7%' ELSE offer_badge END WHERE name_en = 'PlayStation Store $20 US' AND image_url = '/src/assets/images/cat_gift_cards_1796296267507.jpg'`).run();
    db.prepare(`UPDATE products SET image_url = '/src/assets/images/prod_discord_nitro_1797412708110.jpg', compare_at_price = CASE WHEN compare_at_price = 0 THEN 11.99 ELSE compare_at_price END, offer_badge = CASE WHEN trim(offer_badge) = '' THEN 'خصم لفترة محدودة' ELSE offer_badge END WHERE name_en = 'Discord Nitro 1 Month' AND image_url = '/src/assets/images/cat_digital_subs_1796296268702.jpg'`).run();
  }

  const adCount = db.prepare('SELECT COUNT(*) as cnt FROM announcements').get() as { cnt: number };
  if (adCount.cnt === 0) {
    const insertAd = db.prepare(`
      INSERT INTO announcements (title, badge_text, link_type, link_value, accent_style, sort_order, is_active)
      VALUES (?, ?, ?, ?, ?, ?, 1)
    `);
    insertAd.run(
      'شحن فوري ومضمون لجميع باقات PUBG Mobile و Free Fire بأفضل الأسعار',
      'عرض مميز',
      'category',
      'شحن الألعاب',
      'burgundy',
      1
    );
    insertAd.run(
      'اشحن رصيد محفظتك الآن عبر باركود شام كاش واستمتع بالدفع الفوري',
      'شام كاش',
      'wallet',
      '',
      'emerald',
      2
    );
    insertAd.run(
      'بطاقات PlayStation و Apple و Google Play الأصلية متوفرة الآن على مدار الساعة',
      'بطاقات رقمية',
      'category',
      'بطاقات الهدايا',
      'gold',
      3
    );
  }
}

export function generateOrderNumber(): string {
  const rand = crypto.randomInt(100000, 999999);
  const stamp = Date.now().toString().slice(-4);
  return `IG-${stamp}-${rand}`;
}

export function generateTopupNumber(): string {
  const rand = crypto.randomInt(100000, 999999);
  const stamp = Date.now().toString().slice(-4);
  return `TOP-${stamp}-${rand}`;
}

export function getSettingsMap(): Record<string, string> {
  const rows = db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[];
  const map: Record<string, string> = {};
  for (const r of rows) {
    map[r.key] = r.value;
  }
  return map;
}

export function createNotification(input: {
  userId?: number | null;
  targetRole: 'admin' | 'customer';
  type: string;
  title: string;
  message: string;
  relatedOrderId?: number | null;
}): void {
  db.prepare(`
    INSERT INTO notifications (user_id, target_role, type, title, message, related_order_id)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    input.userId ?? null,
    input.targetRole,
    input.type,
    input.title,
    input.message,
    input.relatedOrderId ?? null
  );
}

export function logAdminActivity(input: {
  adminUserId: number;
  adminName: string;
  action: string;
  entityType: string;
  entityId: string | number;
  details?: Record<string, unknown>;
  ipAddress?: string;
}): void {
  db.prepare(`
    INSERT INTO admin_activity_logs (admin_user_id, admin_name, action, entity_type, entity_id, details_json, ip_address)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    input.adminUserId,
    input.adminName,
    input.action,
    input.entityType,
    String(input.entityId),
    JSON.stringify(input.details ?? {}),
    input.ipAddress ?? ''
  );
}
