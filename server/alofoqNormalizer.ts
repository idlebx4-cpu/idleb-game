export interface AlofoqProduct {
  id: number;
  name: string;
  price: number;
  params: string[];
  category_name: string;
  available: boolean;
  qty_values: null | string[] | { min: number; max: number };
  product_type: 'package' | 'specific_package' | 'quantity';
  parent_id: number;
}

export interface NormalizedProductResult {
  product: AlofoqProduct | null;
  invalidPrice: boolean;
  missingCategory: boolean;
  warnings: string[];
  reason?: string;
}

/**
 * Strictly parses booleans from inconsistent upstream API payloads.
 * Avoids JS `Boolean("false") === true` bug.
 */
export function parseApiBoolean(value: unknown, defaultValue = false): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) && value !== 0;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (!normalized) return defaultValue;
    if (['false', '0', 'no', 'off', 'n', 'disabled', 'unavailable', 'غير متوفر', 'لا'].includes(normalized)) {
      return false;
    }
    if (['true', '1', 'yes', 'on', 'y', 'enabled', 'available', 'متاح', 'متوفر', 'نعم'].includes(normalized)) {
      return true;
    }
  }
  return defaultValue;
}

/**
 * Parses numeric prices safely from numbers or formatted strings (e.g. "12.50", " 1,250.5 ").
 */
export function parseApiPrice(value: unknown): { valid: boolean; price: number } {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) return { valid: false, price: 0 };
    return { valid: true, price: value };
  }
  if (typeof value === 'string') {
    const cleaned = value.trim().replace(/,/g, '');
    if (!cleaned) return { valid: false, price: 0 };
    const num = Number(cleaned);
    if (!Number.isFinite(num) || num < 0) return { valid: false, price: 0 };
    return { valid: true, price: num };
  }
  return { valid: false, price: 0 };
}

/**
 * Normalizes `params` from arrays, JSON-encoded strings, or comma-separated strings.
 */
export function normalizeApiParams(rawParams: unknown): string[] {
  let list: unknown[] = [];
  if (Array.isArray(rawParams)) {
    list = rawParams;
  } else if (typeof rawParams === 'string') {
    const trimmed = rawParams.trim();
    if (trimmed) {
      if (trimmed.startsWith('[')) {
        try {
          const parsed = JSON.parse(trimmed);
          if (Array.isArray(parsed)) list = parsed;
        } catch {
          list = [trimmed];
        }
      } else {
        list = trimmed.split(',').map((s) => s.trim());
      }
    }
  }
  return list
    .map((x) => String(x ?? '').trim())
    .filter(Boolean);
}

/**
 * Normalizes `qty_values` and `product_type` for `package`, `specific_package`, and `quantity`.
 * Handles null, empty strings, JSON-encoded strings, arrays, and `{ min, max }` objects safely.
 */
export function normalizeQtyValues(
  rawQty: unknown,
  rawProductType?: unknown
): {
  product_type: 'package' | 'specific_package' | 'quantity';
  qty_values: null | string[] | { min: number; max: number };
  warning?: string;
} {
  let parsed = rawQty;
  if (typeof parsed === 'string') {
    const trimmed = parsed.trim();
    if (!trimmed || trimmed === 'null' || trimmed === 'undefined') {
      parsed = null;
    } else if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        // If comma-separated list like "110,150,200"
        if (trimmed.includes(',')) {
          parsed = trimmed.split(',').map((s) => s.trim()).filter(Boolean);
        } else {
          parsed = null;
        }
      }
    } else if (trimmed.includes(',')) {
      parsed = trimmed.split(',').map((s) => s.trim()).filter(Boolean);
    } else {
      parsed = null;
    }
  }

  const rawType = String(rawProductType ?? '').trim().toLowerCase();

  if (Array.isArray(parsed)) {
    const options = parsed
      .map((x) => String(x ?? '').trim())
      .filter(Boolean);
    if (options.length === 0) {
      return {
        product_type: 'package',
        qty_values: null,
        warning: 'empty_qty_array_fallback_to_package',
      };
    }
    return {
      product_type: 'specific_package',
      qty_values: options,
    };
  }

  if (parsed && typeof parsed === 'object') {
    const qv = parsed as Record<string, unknown>;
    const minRaw = Number(qv.min);
    const maxRaw = Number(qv.max);
    if (Number.isFinite(minRaw) || Number.isFinite(maxRaw)) {
      const min = Number.isFinite(minRaw) && minRaw > 0 ? minRaw : 1;
      const max = Number.isFinite(maxRaw) && maxRaw >= min ? maxRaw : Math.max(min, 1);
      const warning =
        Number.isFinite(maxRaw) && maxRaw < minRaw ? 'inverted_qty_range_clamped' : undefined;
      return {
        product_type: 'quantity',
        qty_values: { min, max },
        warning,
      };
    }
  }

  if (rawType === 'quantity') {
    return {
      product_type: 'quantity',
      qty_values: { min: 1, max: 1000 },
      warning: 'missing_qty_range_defaulted',
    };
  }

  return {
    product_type: 'package',
    qty_values: null,
  };
}

/**
 * Normalizes a single raw AlofoqTech product record according to API docs.
 */
export function normalizeAlofoqProduct(raw: unknown): NormalizedProductResult {
  if (!raw || typeof raw !== 'object') {
    return {
      product: null,
      invalidPrice: true,
      missingCategory: true,
      warnings: ['non_object_product'],
      reason: 'سجل منتج غير صالح',
    };
  }

  const p = raw as Record<string, unknown>;
  const id = Number(p.id);
  const name = String(p.name ?? p.title ?? '').trim();

  if (!Number.isFinite(id) || id <= 0 || !name) {
    return {
      product: null,
      invalidPrice: true,
      missingCategory: true,
      warnings: ['missing_id_or_name'],
      reason: 'معرف أو اسم المنتج مفقود',
    };
  }

  const warnings: string[] = [];
  const priceParsed = parseApiPrice(p.price);
  const invalidPrice = !priceParsed.valid;
  if (invalidPrice) {
    warnings.push('invalid_price');
  }

  // Handle documented typo `categor_name` as well as `category_name`
  const catName = String(
    p.category_name ?? p.categor_name ?? p.category ?? ''
  )
    .replace(/\s+/g, ' ')
    .trim();
  const missingCategory = catName.length === 0;
  if (missingCategory) {
    warnings.push('missing_category');
  }

  const params = normalizeApiParams(p.params);
  const qtyNormalized = normalizeQtyValues(p.qty_values, p.product_type);
  if (qtyNormalized.warning) {
    warnings.push(qtyNormalized.warning);
  }

  const parentIdRaw = Number(p.parent_id);
  const parentId = Number.isFinite(parentIdRaw) && parentIdRaw > 0 ? parentIdRaw : 0;

  return {
    product: {
      id,
      name,
      price: priceParsed.price,
      params,
      category_name: catName,
      available: parseApiBoolean(p.available, false),
      qty_values: qtyNormalized.qty_values,
      product_type: qtyNormalized.product_type,
      parent_id: parentId,
    },
    invalidPrice,
    missingCategory,
    warnings,
  };
}

export function slugifyCategoryName(input: string): string {
  const base = input
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  return base || 'category';
}

export function buildUniqueCategorySlug(
  name: string,
  seedId: number | string,
  existingSlugs: Set<string>
): string {
  const base = `${slugifyCategoryName(name)}-${seedId}`;
  if (!existingSlugs.has(base)) {
    existingSlugs.add(base);
    return base;
  }
  let counter = 2;
  while (existingSlugs.has(`${base}-${counter}`)) {
    counter += 1;
  }
  const unique = `${base}-${counter}`;
  existingSlugs.add(unique);
  return unique;
}
