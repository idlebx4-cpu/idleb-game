export type PricingMode = 'fixed_price' | 'fixed_margin' | 'percent_margin';

export function roundCurrency(value: number, decimalPlaces: number): number {
  const dp = Math.max(0, Math.min(6, Math.floor(decimalPlaces)));
  const factor = Math.pow(10, dp);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function computeSellingPrice(input: {
  providerPrice: number;
  pricingMode: PricingMode;
  marginValue: number;
  currentSellingPrice?: number;
  decimalPlaces?: number;
}): number {
  const dp = input.decimalPlaces ?? 2;
  const cost = Math.max(0, Number(input.providerPrice) || 0);
  const margin = Number(input.marginValue) || 0;

  if (input.pricingMode === 'fixed_price') {
    return roundCurrency(Math.max(0, input.currentSellingPrice ?? margin), dp);
  }
  if (input.pricingMode === 'fixed_margin') {
    return roundCurrency(Math.max(0, cost + margin), dp);
  }
  // percent_margin
  return roundCurrency(Math.max(0, cost * (1 + margin / 100)), dp);
}

export interface ProductQtyValidation {
  valid: boolean;
  normalizedQty: number;
  error?: string;
}

export function validateProductQuantity(
  productType: string,
  qtyValuesJson: string | null,
  requestedQty: unknown
): ProductQtyValidation {
  let qtyValues: null | string[] | { min: number; max: number } = null;
  if (qtyValuesJson) {
    try {
      qtyValues = JSON.parse(qtyValuesJson);
    } catch {
      qtyValues = null;
    }
  }

  // Case 1: Package (qty_values is null -> qty must be 1)
  if (qtyValues === null || productType === 'package') {
    const q = requestedQty === undefined || requestedQty === null ? 1 : Number(requestedQty);
    if (q !== 1) {
      return { valid: false, normalizedQty: 1, error: 'هذا المنتج عبارة عن باقة ثابتة بكمية 1 فقط' };
    }
    return { valid: true, normalizedQty: 1 };
  }

  // Case 2: Specific package array
  if (Array.isArray(qtyValues)) {
    const strReq = String(requestedQty ?? '');
    const allowedStrings = qtyValues.map((v) => String(v));
    if (!allowedStrings.includes(strReq)) {
      return {
        valid: false,
        normalizedQty: 0,
        error: 'الكمية المختارة غير متاحة ضمن الباقات المحددة لهذا المنتج',
      };
    }
    const num = Number(strReq);
    if (!Number.isFinite(num) || num <= 0) {
      return { valid: false, normalizedQty: 0, error: 'قيمة الباقة غير صالحة' };
    }
    return { valid: true, normalizedQty: num };
  }

  // Case 3: Min / Max range
  if (typeof qtyValues === 'object' && qtyValues !== null) {
    const min = Number(qtyValues.min ?? 1);
    const max = Number(qtyValues.max ?? 1);
    const num = Number(requestedQty);
    if (!Number.isFinite(num) || num < min || num > max) {
      return {
        valid: false,
        normalizedQty: 0,
        error: `يجب أن تكون الكمية بين ${min} و ${max}`,
      };
    }
    return { valid: true, normalizedQty: num };
  }

  return { valid: true, normalizedQty: 1 };
}
