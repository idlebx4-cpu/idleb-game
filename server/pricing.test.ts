import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeSellingPrice, roundCurrency, validateProductQuantity } from './pricing.ts';

describe('server pricing calculations', () => {
  it('rounds currency safely without floating-point drift', () => {
    assert.equal(roundCurrency(1.005, 2), 1.01);
    assert.equal(roundCurrency(4.994, 2), 4.99);
    assert.equal(roundCurrency(12.3456, 3), 12.346);
  });

  it('computes selling price across fixed_price, fixed_margin, and percent_margin', () => {
    assert.equal(
      computeSellingPrice({
        providerPrice: 10,
        pricingMode: 'fixed_price',
        marginValue: 15,
        currentSellingPrice: 14.5,
      }),
      14.5
    );

    assert.equal(
      computeSellingPrice({
        providerPrice: 10,
        pricingMode: 'fixed_margin',
        marginValue: 2.25,
      }),
      12.25
    );

    assert.equal(
      computeSellingPrice({
        providerPrice: 20,
        pricingMode: 'percent_margin',
        marginValue: 15,
      }),
      23
    );
  });

  it('validates package, specific_package, and min/max quantity rules', () => {
    assert.deepEqual(validateProductQuantity('package', null, 1), {
      valid: true,
      normalizedQty: 1,
    });
    assert.equal(validateProductQuantity('package', null, 3).valid, false);

    assert.deepEqual(validateProductQuantity('specific_package', '["1","5","10"]', 5), {
      valid: true,
      normalizedQty: 5,
    });
    assert.equal(validateProductQuantity('specific_package', '["1","5","10"]', 3).valid, false);

    assert.deepEqual(validateProductQuantity('quantity', '{"min":5,"max":500}', 25), {
      valid: true,
      normalizedQty: 25,
    });
    assert.equal(validateProductQuantity('quantity', '{"min":5,"max":500}', 2).valid, false);
    assert.equal(validateProductQuantity('quantity', '{"min":5,"max":500}', 600).valid, false);
  });
});
