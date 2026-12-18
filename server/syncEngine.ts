import type Database from 'better-sqlite3';
import { buildUniqueCategorySlug, type NormalizedProductResult } from './alofoqNormalizer.ts';
import { computeSellingPrice, type PricingMode } from './pricing.ts';

export interface SyncRunSummary {
  ok: boolean;
  runId?: number;
  status: 'success' | 'partial' | 'failed';
  providerTotal: number;
  inserted: number;
  updated: number;
  deactivated: number;
  failed: number;
  missingCategory: number;
  invalidPrice: number;
  error?: string;
  errors: Array<{ id?: number | string; name?: string; reason: string }>;
}

/**
 * Pure-DB transactional sync engine: imports/updates normalized provider items,
 * creates/links active categories safely, preserves admin overrides & price locks,
 * and deactivates missing API products ONLY on complete non-empty provider fetches.
 */
export function applyNormalizedProductsToDb(
  targetDb: Database.Database,
  params: {
    items: NormalizedProductResult[];
    failedItems?: Array<{ raw: unknown; reason: string }>;
    isFullFetch: boolean;
    defaultMode: PricingMode;
    defaultMargin: number;
    decimalPlaces: number;
  }
): Omit<SyncRunSummary, 'ok' | 'runId' | 'status'> {
  const { items, failedItems = [], isFullFetch, defaultMode, defaultMargin, decimalPlaces } = params;

  let inserted = 0;
  let updated = 0;
  let deactivated = 0;
  let missingCategory = 0;
  let invalidPrice = 0;
  const errors: Array<{ id?: number | string; name?: string; reason: string }> = failedItems.map((f) => {
    const rawObj = f.raw && typeof f.raw === 'object' ? (f.raw as Record<string, unknown>) : {};
    return {
      id: rawObj.id !== undefined ? String(rawObj.id) : undefined,
      name: rawObj.name !== undefined ? String(rawObj.name) : undefined,
      reason: f.reason,
    };
  });

  const syncTx = targetDb.transaction(() => {
    const allCats = targetDb
      .prepare('SELECT id, name, name_en, slug, external_category_id, is_active FROM categories ORDER BY sort_order ASC, id ASC')
      .all() as Array<{
      id: number;
      name: string;
      name_en: string;
      slug: string;
      external_category_id: number | null;
      is_active: number;
    }>;

    const slugSet = new Set(allCats.map((c) => c.slug));
    const catByNameLower = new Map<string, { id: number; is_active: number }>();
    for (const c of allCats) {
      if (c.name) catByNameLower.set(c.name.trim().toLowerCase(), { id: c.id, is_active: c.is_active });
      if (c.name_en) catByNameLower.set(c.name_en.trim().toLowerCase(), { id: c.id, is_active: c.is_active });
    }

    const insertCat = targetDb.prepare(`
      INSERT INTO categories (name, name_en, slug, description, image_url, sort_order, show_on_home, is_active)
      VALUES (?, ?, ?, '', '', 40, 1, 1)
    `);
    const activateCat = targetDb.prepare(`UPDATE categories SET is_active = 1, updated_at = datetime('now') WHERE id = ?`);

    const ensureFallbackCategory = (): number => {
      const activeFirst = allCats.find((c) => c.is_active === 1);
      if (activeFirst) return activeFirst.id;
      if (allCats[0]) {
        activateCat.run(allCats[0].id);
        allCats[0].is_active = 1;
        return allCats[0].id;
      }
      const slug = buildUniqueCategorySlug('general-services', 'api', slugSet);
      const info = insertCat.run('خدمات رقمية', 'Digital Services', slug);
      const newId = Number(info.lastInsertRowid);
      allCats.push({
        id: newId,
        name: 'خدمات رقمية',
        name_en: 'Digital Services',
        slug,
        external_category_id: null,
        is_active: 1,
      });
      catByNameLower.set('خدمات رقمية', { id: newId, is_active: 1 });
      return newId;
    };

    const resolveCategoryId = (categoryName: string, seedId: number): number => {
      const trimmed = categoryName.trim();
      if (!trimmed) {
        return ensureFallbackCategory();
      }
      const key = trimmed.toLowerCase();
      const existing = catByNameLower.get(key);
      if (existing) {
        if (existing.is_active !== 1) {
          activateCat.run(existing.id);
          existing.is_active = 1;
        }
        return existing.id;
      }
      const slug = buildUniqueCategorySlug(trimmed, seedId, slugSet);
      const info = insertCat.run(trimmed, trimmed, slug);
      const newId = Number(info.lastInsertRowid);
      const created = { id: newId, is_active: 1 };
      catByNameLower.set(key, created);
      allCats.push({
        id: newId,
        name: trimmed,
        name_en: trimmed,
        slug,
        external_category_id: null,
        is_active: 1,
      });
      return newId;
    };

    const findExisting = targetDb.prepare(`
      SELECT p.*, c.is_active as current_category_active
      FROM products p
      LEFT JOIN categories c ON c.id = p.category_id
      WHERE p.external_product_id = ?
    `);

    const insertProd = targetDb.prepare(`
      INSERT INTO products (
        name, name_en, description, category_id, source_type, external_product_id,
        external_parent_id, external_category_name, product_type, qty_values_json,
        params_json, provider_price, pricing_mode, margin_value, selling_price,
        price_locked, image_url, is_available, is_visible, needs_review, sync_issue,
        last_synced_at, sort_order
      ) VALUES (?, ?, ?, ?, 'api', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, '', ?, 1, ?, ?, datetime('now'), 100)
    `);

    const updateProd = targetDb.prepare(`
      UPDATE products SET
        category_id = ?,
        external_parent_id = ?,
        external_category_name = ?,
        product_type = ?,
        qty_values_json = ?,
        params_json = ?,
        provider_price = ?,
        selling_price = ?,
        is_available = ?,
        needs_review = ?,
        sync_issue = ?,
        last_synced_at = datetime('now'),
        updated_at = datetime('now')
      WHERE id = ?
    `);

    const seenExternalIds: number[] = [];

    for (const item of items) {
      const ap = item.product;
      if (!ap) continue;
      seenExternalIds.push(ap.id);

      const issues: string[] = [];
      if (item.missingCategory) {
        missingCategory += 1;
        issues.push('تصنيف المزود فارغ');
      }
      if (item.invalidPrice) {
        invalidPrice += 1;
        issues.push('سعر المزود غير صالح');
      }

      const targetCategoryId = resolveCategoryId(ap.category_name, ap.parent_id || ap.id);
      const qtyJson = ap.qty_values === null ? null : JSON.stringify(ap.qty_values);
      const paramsJson = JSON.stringify(ap.params || []);
      const needsReview = item.invalidPrice || item.missingCategory ? 1 : 0;
      const syncIssue = issues.join(' · ');

      if (issues.length > 0) {
        errors.push({ id: ap.id, name: ap.name, reason: syncIssue });
      }

      const existing = findExisting.get(ap.id) as
        | {
            id: number;
            category_id: number | null;
            current_category_active: number | null;
            pricing_mode: PricingMode;
            margin_value: number;
            selling_price: number;
            price_locked: number;
          }
        | undefined;

      if (!existing) {
        const sellingPrice = computeSellingPrice({
          providerPrice: ap.price,
          pricingMode: defaultMode,
          marginValue: defaultMargin,
          decimalPlaces,
        });
        insertProd.run(
          ap.name,
          ap.name,
          ap.category_name ? `شحن ${ap.category_name} — ${ap.name}` : ap.name,
          targetCategoryId,
          ap.id,
          ap.parent_id,
          ap.category_name,
          ap.product_type,
          qtyJson,
          paramsJson,
          ap.price,
          defaultMode,
          defaultMargin,
          sellingPrice,
          ap.available ? 1 : 0,
          needsReview,
          syncIssue
        );
        inserted += 1;
      } else {
        const finalCategoryId =
          existing.category_id && existing.current_category_active === 1
            ? existing.category_id
            : targetCategoryId;

        const newSellingPrice =
          existing.price_locked === 1 || existing.pricing_mode === 'fixed_price'
            ? existing.selling_price
            : computeSellingPrice({
                providerPrice: ap.price,
                pricingMode: existing.pricing_mode,
                marginValue: existing.margin_value,
                decimalPlaces,
              });

        updateProd.run(
          finalCategoryId,
          ap.parent_id,
          ap.category_name,
          ap.product_type,
          qtyJson,
          paramsJson,
          ap.price,
          newSellingPrice,
          ap.available ? 1 : 0,
          needsReview,
          syncIssue,
          existing.id
        );
        updated += 1;
      }
    }

    if (isFullFetch && seenExternalIds.length > 0) {
      const activeApiRows = targetDb
        .prepare(`SELECT id, external_product_id, is_available FROM products WHERE source_type = 'api' AND external_product_id IS NOT NULL`)
        .all() as Array<{ id: number; external_product_id: number; is_available: number }>;

      const seenSet = new Set(seenExternalIds);
      const deactivateStmt = targetDb.prepare(`
        UPDATE products
        SET is_available = 0,
            needs_review = 1,
            sync_issue = 'غير موجود لدى المزود في آخر مزامنة',
            last_synced_at = datetime('now'),
            updated_at = datetime('now')
        WHERE id = ?
      `);

      for (const row of activeApiRows) {
        if (!seenSet.has(Number(row.external_product_id))) {
          deactivateStmt.run(row.id);
          if (row.is_available === 1) {
            deactivated += 1;
          }
        }
      }
    }
  });

  syncTx();

  return {
    providerTotal: items.length + failedItems.length,
    inserted,
    updated,
    deactivated,
    failed: failedItems.length,
    missingCategory,
    invalidPrice,
    errors: errors.slice(0, 100),
  };
}
