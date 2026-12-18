import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import {
  normalizeAlofoqProduct,
  normalizeQtyValues,
  parseApiBoolean,
  parseApiPrice,
} from './alofoqNormalizer.ts';
import { applyNormalizedProductsToDb } from './syncEngine.ts';

function createTestDb(): Database.Database {
  const mem = new Database(':memory:');
  mem.exec(`
    CREATE TABLE categories (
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
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      name_en TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      category_id INTEGER,
      source_type TEXT NOT NULL DEFAULT 'manual',
      external_product_id INTEGER UNIQUE,
      external_parent_id INTEGER,
      external_category_name TEXT NOT NULL DEFAULT '',
      product_type TEXT NOT NULL DEFAULT 'package',
      qty_values_json TEXT,
      params_json TEXT NOT NULL DEFAULT '[]',
      provider_price REAL NOT NULL DEFAULT 0,
      pricing_mode TEXT NOT NULL DEFAULT 'percent_margin',
      margin_value REAL NOT NULL DEFAULT 15,
      selling_price REAL NOT NULL DEFAULT 0,
      compare_at_price REAL NOT NULL DEFAULT 0,
      offer_badge TEXT NOT NULL DEFAULT '',
      price_locked INTEGER NOT NULL DEFAULT 0,
      image_url TEXT NOT NULL DEFAULT '',
      is_available INTEGER NOT NULL DEFAULT 1,
      is_visible INTEGER NOT NULL DEFAULT 1,
      is_featured INTEGER NOT NULL DEFAULT 0,
      is_bestseller INTEGER NOT NULL DEFAULT 0,
      needs_review INTEGER NOT NULL DEFAULT 0,
      sync_issue TEXT NOT NULL DEFAULT '',
      last_synced_at TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  return mem;
}

describe('alofoqNormalizer', () => {
  it('parses strict booleans without string truthiness bugs', () => {
    assert.equal(parseApiBoolean('false'), false);
    assert.equal(parseApiBoolean('0'), false);
    assert.equal(parseApiBoolean(0), false);
    assert.equal(parseApiBoolean(false), false);
    assert.equal(parseApiBoolean('غير متوفر'), false);
    assert.equal(parseApiBoolean('true'), true);
    assert.equal(parseApiBoolean('1'), true);
    assert.equal(parseApiBoolean(1), true);
    assert.equal(parseApiBoolean('متاح'), true);
  });

  it('parses prices safely and rejects negative or invalid strings', () => {
    assert.deepEqual(parseApiPrice('12.50'), { valid: true, price: 12.5 });
    assert.deepEqual(parseApiPrice('1,250.75'), { valid: true, price: 1250.75 });
    assert.deepEqual(parseApiPrice(0), { valid: true, price: 0 });
    assert.equal(parseApiPrice(-5).valid, false);
    assert.equal(parseApiPrice('invalid').valid, false);
    assert.equal(parseApiPrice('').valid, false);
  });

  it('normalizes qty_values across package, specific_package, and quantity payloads', () => {
    assert.deepEqual(normalizeQtyValues(null, 'package'), {
      product_type: 'package',
      qty_values: null,
    });

    assert.deepEqual(normalizeQtyValues('["60", "325"]', 'specific_package'), {
      product_type: 'specific_package',
      qty_values: ['60', '325'],
    });

    const emptyArr = normalizeQtyValues([], 'specific_package');
    assert.equal(emptyArr.product_type, 'package');
    assert.equal(emptyArr.qty_values, null);

    const invertedRange = normalizeQtyValues({ min: 50, max: 10 }, 'quantity');
    assert.equal(invertedRange.product_type, 'quantity');
    assert.deepEqual(invertedRange.qty_values, { min: 50, max: 50 });
    assert.equal(invertedRange.warning, 'inverted_qty_range_clamped');
  });

  it('handles categor_name typo and flags invalid price/missing category', () => {
    const res = normalizeAlofoqProduct({
      id: 901,
      name: 'PUBG 60 UC',
      price: '0.88',
      categor_name: 'شحن الألعاب',
      available: 'false',
      params: '["Player ID"]',
      qty_values: null,
      product_type: 'package',
      parent_id: 12,
    });

    assert.ok(res.product);
    assert.equal(res.product.category_name, 'شحن الألعاب');
    assert.equal(res.product.available, false);
    assert.deepEqual(res.product.params, ['Player ID']);
    assert.equal(res.invalidPrice, false);
    assert.equal(res.missingCategory, false);

    const bad = normalizeAlofoqProduct({
      id: 902,
      name: 'Broken Price Card',
      price: 'NaN',
      category_name: '',
      available: 1,
    });
    assert.ok(bad.product);
    assert.equal(bad.invalidPrice, true);
    assert.equal(bad.missingCategory, true);
  });
});

describe('applyNormalizedProductsToDb transactional sync', () => {
  it('inserts products, links active categories without slug collisions, and preserves admin price locks', () => {
    const mem = createTestDb();
    const p1 = normalizeAlofoqProduct({
      id: 101,
      name: 'Card Alpha',
      price: 10,
      category_name: 'بطاقات',
      available: true,
      params: ['Email'],
      product_type: 'package',
      parent_id: 1,
    });
    const p2 = normalizeAlofoqProduct({
      id: 102,
      name: 'Game Beta',
      price: 20,
      categor_name: 'بطاقات',
      available: '1',
      params: ['Player ID'],
      product_type: 'quantity',
      qty_values: { min: 10, max: 500 },
      parent_id: 2,
    });

    const firstRun = applyNormalizedProductsToDb(mem, {
      items: [p1, p2],
      isFullFetch: true,
      defaultMode: 'percent_margin',
      defaultMargin: 15,
      decimalPlaces: 2,
    });
    assert.equal(firstRun.inserted, 2);
    assert.equal(firstRun.updated, 0);

    const cats = mem.prepare('SELECT * FROM categories').all() as Array<{ id: number; name: string; is_active: number }>;
    assert.equal(cats.length, 1);
    assert.equal(cats[0].is_active, 1);

    // Admin locks selling price for Card Alpha (ext 101)
    mem.prepare("UPDATE products SET pricing_mode = 'fixed_price', selling_price = 19.99, price_locked = 1 WHERE external_product_id = 101").run();

    // Second full sync omits product 102 and updates 101 cost to 12
    const p1Updated = normalizeAlofoqProduct({
      id: 101,
      name: 'Card Alpha Renamed Upstream',
      price: 12,
      category_name: 'بطاقات',
      available: true,
      params: ['Email'],
      product_type: 'package',
      parent_id: 1,
    });

    const secondRun = applyNormalizedProductsToDb(mem, {
      items: [p1Updated],
      isFullFetch: true,
      defaultMode: 'percent_margin',
      defaultMargin: 15,
      decimalPlaces: 2,
    });

    assert.equal(secondRun.updated, 1);
    assert.equal(secondRun.deactivated, 1);

    const prod101 = mem.prepare('SELECT selling_price, provider_price, is_available FROM products WHERE external_product_id = 101').get() as {
      selling_price: number;
      provider_price: number;
      is_available: number;
    };
    assert.equal(prod101.provider_price, 12);
    assert.equal(prod101.selling_price, 19.99);
    assert.equal(prod101.is_available, 1);

    const prod102 = mem.prepare('SELECT is_available, needs_review FROM products WHERE external_product_id = 102').get() as {
      is_available: number;
      needs_review: number;
    };
    assert.equal(prod102.is_available, 0);
    assert.equal(prod102.needs_review, 1);

    // Partial sync should NOT deactivate missing products
    const p2Back = normalizeAlofoqProduct({
      id: 102,
      name: 'Game Beta',
      price: 20,
      category_name: 'بطاقات',
      available: true,
      params: ['Player ID'],
      product_type: 'package',
      parent_id: 2,
    });
    const partialRun = applyNormalizedProductsToDb(mem, {
      items: [p2Back],
      isFullFetch: false,
      defaultMode: 'percent_margin',
      defaultMargin: 15,
      decimalPlaces: 2,
    });
    assert.equal(partialRun.deactivated, 0);
    const prod101After = mem.prepare('SELECT is_available FROM products WHERE external_product_id = 101').get() as { is_available: number };
    assert.equal(prod101After.is_available, 1);
  });
});
