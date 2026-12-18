import type { CartItem, Category, OrderRecord, Product, SortOption, StoredCartEntry } from '../types';

export const CART_STORAGE_KEY = 'idleb_cart_v1';

export function computeDiscountPercent(sellingPrice: number, compareAtPrice?: number): number {
  const sell = Number(sellingPrice) || 0;
  const compare = Number(compareAtPrice) || 0;
  if (compare <= sell || compare <= 0 || sell < 0) return 0;
  return Math.round(((compare - sell) / compare) * 100);
}

export function isOfferProduct(product: Product): boolean {
  return computeDiscountPercent(product.selling_price, product.compare_at_price) > 0 || Boolean(product.offer_badge?.trim());
}

export function filterAndSortProducts(
  products: Product[],
  options: {
    categoryId?: number | null;
    search?: string;
    onlyOffers?: boolean;
    onlyAvailable?: boolean;
    minPrice?: number | null;
    maxPrice?: number | null;
    sort?: SortOption;
  }
): Product[] {
  const q = (options.search || '').trim().toLowerCase();
  const minP = options.minPrice !== undefined && options.minPrice !== null && Number.isFinite(options.minPrice) ? options.minPrice : null;
  const maxP = options.maxPrice !== undefined && options.maxPrice !== null && Number.isFinite(options.maxPrice) ? options.maxPrice : null;

  const filtered = products.filter((p) => {
    if (options.categoryId && p.category_id !== options.categoryId) return false;
    if (options.onlyOffers && !isOfferProduct(p)) return false;
    if (options.onlyAvailable && !p.is_available) return false;
    if (minP !== null && Number(p.selling_price) < minP) return false;
    if (maxP !== null && Number(p.selling_price) > maxP) return false;
    if (q) {
      const hay = `${p.name} ${p.name_en || ''} ${p.description || ''} ${p.category_name || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sort = options.sort || 'popular';
  return [...filtered].sort((a, b) => {
    if (sort === 'price_asc') return a.selling_price - b.selling_price;
    if (sort === 'price_desc') return b.selling_price - a.selling_price;
    if (sort === 'newest') {
      const ta = a.created_at ? Date.parse(a.created_at) : 0;
      const tb = b.created_at ? Date.parse(b.created_at) : 0;
      if (tb !== ta) return tb - ta;
      return b.id - a.id;
    }
    // popular
    const scoreA = (a.is_bestseller ? 4 : 0) + (a.is_featured ? 2 : 0) + (a.is_available ? 1 : 0);
    const scoreB = (b.is_bestseller ? 4 : 0) + (b.is_featured ? 2 : 0) + (b.is_available ? 1 : 0);
    if (scoreB !== scoreA) return scoreB - scoreA;
    return (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.id - b.id;
  });
}

export function parseProductParams(paramsJson?: string | null): string[] {
  if (!paramsJson) return [];
  try {
    const parsed = JSON.parse(paramsJson);
    if (Array.isArray(parsed)) {
      return parsed.map((x) => String(x ?? '').trim()).filter(Boolean);
    }
  } catch {
    // ignore malformed json
  }
  return [];
}

export interface ProductQtyMeta {
  mode: 'package' | 'specific_package' | 'quantity';
  options: string[];
  min: number;
  max: number;
  defaultQuantity: number;
}

export function parseProductQtyMeta(productType: string, qtyValuesJson?: string | null): ProductQtyMeta {
  let parsed: unknown = null;
  if (qtyValuesJson) {
    try {
      parsed = JSON.parse(qtyValuesJson);
    } catch {
      parsed = null;
    }
  }

  if (productType === 'specific_package' || Array.isArray(parsed)) {
    const options = Array.isArray(parsed)
      ? parsed.map((x) => String(x ?? '').trim()).filter(Boolean)
      : [];
    const firstNum = Number(options[0]);
    return {
      mode: options.length > 0 ? 'specific_package' : 'package',
      options,
      min: 1,
      max: 1,
      defaultQuantity: Number.isFinite(firstNum) && firstNum > 0 ? firstNum : 1,
    };
  }

  if (productType === 'quantity' || (parsed && typeof parsed === 'object')) {
    const rangeObj = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    const minRaw = Number(rangeObj.min);
    const maxRaw = Number(rangeObj.max);
    const min = Number.isFinite(minRaw) && minRaw > 0 ? minRaw : 1;
    const max = Number.isFinite(maxRaw) && maxRaw >= min ? maxRaw : Math.max(min, 1000);
    return {
      mode: 'quantity',
      options: [],
      min,
      max,
      defaultQuantity: min,
    };
  }

  return {
    mode: 'package',
    options: [],
    min: 1,
    max: 1,
    defaultQuantity: 1,
  };
}

export function computeCartTotals(items: CartItem[]): { totalCount: number; grandTotal: number } {
  let totalCount = 0;
  let grandTotal = 0;
  for (const item of items) {
    totalCount += 1;
    grandTotal += (Number(item.product.selling_price) || 0) * (Number(item.quantity) || 1);
  }
  return {
    totalCount,
    grandTotal: Math.round((grandTotal + Number.EPSILON) * 100) / 100,
  };
}

export function serializeCartEntries(items: CartItem[]): StoredCartEntry[] {
  return items.map((item) => ({
    cartId: item.cartId,
    productId: item.product.id,
    quantity: Math.max(1, Number(item.quantity) || 1),
    customerInputs: item.customerInputs || {},
  }));
}

export function hydrateStoredCart(rawJson: string | null, catalogProducts: Product[]): CartItem[] {
  if (!rawJson) return [];
  try {
    const parsed = JSON.parse(rawJson);
    if (!Array.isArray(parsed)) return [];
    const byId = new Map<number, Product>();
    for (const p of catalogProducts) {
      byId.set(p.id, p);
    }

    const hydrated: CartItem[] = [];
    for (const entry of parsed) {
      if (!entry || typeof entry !== 'object') continue;
      const e = entry as Record<string, unknown>;
      const prod = byId.get(Number(e.productId));
      if (!prod || !prod.is_available) continue;
      const qty = Number(e.quantity);
      const inputs =
        e.customerInputs && typeof e.customerInputs === 'object' && !Array.isArray(e.customerInputs)
          ? Object.fromEntries(
              Object.entries(e.customerInputs as Record<string, unknown>).map(([k, v]) => [k, String(v ?? '')])
            )
          : {};
      hydrated.push({
        cartId: typeof e.cartId === 'string' && e.cartId ? e.cartId : `${prod.id}-${hydrated.length}`,
        product: prod,
        quantity: Number.isFinite(qty) && qty > 0 ? qty : 1,
        customerInputs: inputs,
      });
    }
    return hydrated;
  } catch {
    return [];
  }
}

export function generateClientRequestId(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function findCategoryByKind(categories: Category[], kind: 'games' | 'apps' | 'cards'): Category | undefined {
  return categories.find((cat) => {
    const slug = `${cat.slug} ${cat.name} ${cat.name_en}`.toLowerCase();
    if (kind === 'games') return slug.includes('game') || slug.includes('ألعاب');
    if (kind === 'apps') return slug.includes('app') || slug.includes('تطبيق');
    return slug.includes('card') || slug.includes('gift') || slug.includes('بطاق');
  });
}

export function summarizeOrders(orders: OrderRecord[]): {
  total: number;
  completed: number;
  inProgress: number;
  rejected: number;
} {
  let completed = 0;
  let inProgress = 0;
  let rejected = 0;

  for (const o of orders) {
    if (o.fulfillment_status === 'completed') {
      completed += 1;
    } else if (o.payment_status === 'rejected' || o.fulfillment_status === 'failed' || o.fulfillment_status === 'cancelled') {
      rejected += 1;
    } else {
      inProgress += 1;
    }
  }

  return {
    total: orders.length,
    completed,
    inProgress,
    rejected,
  };
}
