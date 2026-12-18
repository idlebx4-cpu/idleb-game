import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCartTotals,
  computeDiscountPercent,
  filterAndSortProducts,
  hydrateStoredCart,
  isOfferProduct,
  parseProductParams,
  parseProductQtyMeta,
  serializeCartEntries,
  summarizeOrders,
} from './storeUtils.ts';
import type { OrderRecord, Product } from '../types.ts';

const sampleProducts: Product[] = [
  {
    id: 1,
    name: 'PUBG Mobile 60 UC',
    name_en: 'PUBG Mobile 60 UC',
    description: 'شحن مباشر 60 شدة',
    category_id: 1,
    source_type: 'manual',
    product_type: 'package',
    qty_values_json: null,
    params_json: '["Player ID"]',
    selling_price: 0.99,
    compare_at_price: 0,
    offer_badge: '',
    created_at: '2026-01-01T10:00:00Z',
    image_url: '',
    is_available: 1,
    is_featured: 0,
    is_bestseller: 1,
    sort_order: 2,
  },
  {
    id: 2,
    name: 'PlayStation $20 US',
    name_en: 'PlayStation Store $20',
    description: 'بطاقة ستور أمريكي',
    category_id: 3,
    source_type: 'manual',
    product_type: 'specific_package',
    qty_values_json: '["1", "2", "5"]',
    params_json: '["Email"]',
    selling_price: 19.5,
    compare_at_price: 22.0,
    offer_badge: 'خصم خاص',
    created_at: '2026-01-05T10:00:00Z',
    image_url: '',
    is_available: 1,
    is_featured: 1,
    is_bestseller: 0,
    sort_order: 1,
  },
  {
    id: 3,
    name: 'Discord Nitro',
    name_en: 'Discord Nitro 1M',
    description: 'اشتراك ديسكورد',
    category_id: 2,
    source_type: 'manual',
    product_type: 'quantity',
    qty_values_json: '{"min":10,"max":500}',
    params_json: '["Username"]',
    selling_price: 9.2,
    compare_at_price: 10.5,
    offer_badge: 'عرض الشهر',
    created_at: '2026-01-03T10:00:00Z',
    image_url: '',
    is_available: 0,
    is_featured: 0,
    is_bestseller: 0,
    sort_order: 3,
  },
];

describe('storeUtils pure helpers', () => {
  it('computes discount percentage and offer status accurately', () => {
    assert.equal(computeDiscountPercent(19.5, 22), 11);
    assert.equal(computeDiscountPercent(10, 10), 0);
    assert.equal(computeDiscountPercent(12, 8), 0);
    assert.equal(isOfferProduct(sampleProducts[0]), false);
    assert.equal(isOfferProduct(sampleProducts[1]), true);
  });

  it('filters by category, search, offers, availability, price range and sorts correctly', () => {
    const offers = filterAndSortProducts(sampleProducts, { onlyOffers: true, sort: 'price_asc' });
    assert.deepEqual(
      offers.map((p) => p.id),
      [3, 2]
    );

    const searchResult = filterAndSortProducts(sampleProducts, { search: 'pubg', onlyAvailable: true });
    assert.deepEqual(
      searchResult.map((p) => p.id),
      [1]
    );

    const priced = filterAndSortProducts(sampleProducts, { minPrice: 5, maxPrice: 15 });
    assert.deepEqual(
      priced.map((p) => p.id),
      [3]
    );

    const newest = filterAndSortProducts(sampleProducts, { sort: 'newest' });
    assert.deepEqual(
      newest.map((p) => p.id),
      [2, 3, 1]
    );
  });

  it('parses params and qty metadata safely across product types', () => {
    assert.deepEqual(parseProductParams(sampleProducts[0].params_json), ['Player ID']);
    assert.deepEqual(parseProductParams('not-json'), []);

    const pkg = parseProductQtyMeta('package', null);
    assert.equal(pkg.mode, 'package');
    assert.equal(pkg.defaultQuantity, 1);

    const spec = parseProductQtyMeta('specific_package', sampleProducts[1].qty_values_json);
    assert.equal(spec.mode, 'specific_package');
    assert.deepEqual(spec.options, ['1', '2', '5']);
    assert.equal(spec.defaultQuantity, 1);

    const qty = parseProductQtyMeta('quantity', sampleProducts[2].qty_values_json);
    assert.equal(qty.mode, 'quantity');
    assert.equal(qty.min, 10);
    assert.equal(qty.max, 500);
    assert.equal(qty.defaultQuantity, 10);
  });

  it('serializes and hydrates stored cart safely against catalog availability', () => {
    const cart: Array<{ cartId: string; product: Product; quantity: number; customerInputs: Record<string, string> }> = [
      { cartId: 'c1', product: sampleProducts[0], quantity: 2, customerInputs: { 'Player ID': '551122' } },
      { cartId: 'c2', product: sampleProducts[2], quantity: 10, customerInputs: { Username: 'demo' } }, // unavailable
    ];
    const serialized = JSON.stringify(serializeCartEntries(cart));
    const hydrated = hydrateStoredCart(serialized, sampleProducts);
    assert.equal(hydrated.length, 1);
    assert.equal(hydrated[0].product.id, 1);
    assert.equal(hydrated[0].quantity, 2);
    assert.equal(hydrated[0].customerInputs['Player ID'], '551122');

    assert.deepEqual(hydrateStoredCart('{broken', sampleProducts), []);
  });

  it('computes cart totals and order status summary', () => {
    const totals = computeCartTotals([
      { cartId: 'a', product: sampleProducts[0], quantity: 2, customerInputs: {} },
      { cartId: 'b', product: sampleProducts[1], quantity: 1, customerInputs: {} },
    ]);
    assert.equal(totals.totalCount, 2);
    assert.equal(totals.grandTotal, 21.48);

    const orders = [
      { fulfillment_status: 'completed', payment_status: 'confirmed' },
      { fulfillment_status: 'processing', payment_status: 'confirmed' },
      { fulfillment_status: 'cancelled', payment_status: 'rejected' },
      { fulfillment_status: 'pending', payment_status: 'awaiting_payment' },
    ] as unknown as OrderRecord[];

    assert.deepEqual(summarizeOrders(orders), {
      total: 4,
      completed: 1,
      inProgress: 2,
      rejected: 1,
    });
  });
});
