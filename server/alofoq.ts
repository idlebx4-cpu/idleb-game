import { db, getSettingsMap } from './db.ts';
import {
  normalizeAlofoqProduct,
  type AlofoqProduct,
  type NormalizedProductResult,
} from './alofoqNormalizer.ts';

export type { AlofoqProduct, NormalizedProductResult };

export interface AlofoqProfile {
  balance: number;
  email: string;
}

export interface AlofoqOrderResult {
  ok: boolean;
  orderId?: string;
  status?: 'accept' | 'reject' | 'wait';
  price?: number;
  data?: Record<string, unknown>;
  replayApi?: unknown;
  errorCode?: number;
  errorMessage?: string;
  raw?: unknown;
}

const ERROR_MESSAGES_AR: Record<number, string> = {
  100: 'الرصيد لدى مزود الخدمة غير كافٍ حالياً لتنفيذ الطلب.',
  105: 'الكمية المطلوبة غير متوفرة حالياً.',
  106: 'الكمية المطلوبة غير مسموح بها لهذا المنتج.',
  107: 'معرف اللاعب محظور أو غير صالح لدى المزود.',
  108: 'يتطلب الحساب المصادقة الثنائية لإتمام العملية.',
  109: 'المنتج غير موجود أو تم حذفه لدى المزود.',
  110: 'المنتج غير متوفر في الوقت الحالي.',
  111: 'يرجى إعادة المحاولة بعد دقيقة واحدة.',
  112: 'الكمية المدخلة أقل من الحد الأدنى المسموح.',
  113: 'الكمية المدخلة أكبر من الحد الأقصى المسموح.',
  114: 'حدث خطأ غير متوقع لدى مزود الشحن.',
  120: 'رمز الربط الخاص بواجهة البرمجة مفقود على الخادم.',
  121: 'رمز الربط الخاص بواجهة البرمجة غير صالح.',
  122: 'الحساب غير مخول لاستخدام واجهة البرمجة.',
  123: 'عنوان الخادم غير مصرح به في إعدادات مزود الخدمة.',
  130: 'مزود الخدمة في وضع الصيانة حالياً.',
  500: 'خطأ داخلي لدى مزود الخدمة، يرجى المحاولة لاحقاً.',
};

export function mapAlofoqError(code?: number, fallback?: string): string {
  if (code && ERROR_MESSAGES_AR[code]) {
    return ERROR_MESSAGES_AR[code];
  }
  return fallback || 'تعذر الاتصال بمزود الخدمة حالياً، يرجى المحاولة لاحقاً.';
}

export function isAlofoqConfigured(): boolean {
  const token = (process.env.ALOFOQ_API_TOKEN || '').trim();
  return token.length > 0;
}

function getBaseUrl(): string {
  const settings = getSettingsMap();
  const raw = (settings.alofoq_base_url || process.env.ALOFOQ_BASE_URL || 'https://api.alofoqtech.com').trim();
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return 'https://api.alofoqtech.com';
    }
    return parsed.origin;
  } catch {
    return 'https://api.alofoqtech.com';
  }
}

async function callAlofoq(
  endpointPath: string,
  queryParams?: Record<string, string | number>,
  timeoutMs = 20000
): Promise<{
  ok: boolean;
  status: number;
  data: unknown;
  errorMessage?: string;
}> {
  const token = (process.env.ALOFOQ_API_TOKEN || '').trim();
  if (!token) {
    return {
      ok: false,
      status: 0,
      data: null,
      errorMessage: 'لم يتم ضبط متغير البيئة ALOFOQ_API_TOKEN على الخادم',
    };
  }

  const baseUrl = getBaseUrl();
  const url = new URL(endpointPath, baseUrl);
  if (queryParams) {
    for (const [k, v] of Object.entries(queryParams)) {
      url.searchParams.set(k, String(v));
    }
  }

  const startedAt = Date.now();
  let status = 0;
  let parsedBody: unknown = null;
  let ok = false;
  let errorMessage = '';

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    const response = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        'api-token': token,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    clearTimeout(timeout);

    status = response.status;
    const text = await response.text();
    try {
      parsedBody = JSON.parse(text);
    } catch {
      parsedBody = { raw: text.slice(0, 1000) };
    }

    ok = response.ok;
    if (!ok) {
      errorMessage = `HTTP ${status}`;
    }
  } catch (err) {
    errorMessage = err instanceof Error ? err.message : 'Network error';
    ok = false;
  } finally {
    const durationMs = Date.now() - startedAt;
    const safeParams = queryParams ? { ...queryParams } : {};
    db.prepare(`
      INSERT INTO api_logs (endpoint, method, request_params_json, response_status, response_body_json, success, error_message, duration_ms)
      VALUES (?, 'GET', ?, ?, ?, ?, ?, ?)
    `).run(
      endpointPath,
      JSON.stringify(safeParams),
      status,
      JSON.stringify(parsedBody ?? {}).slice(0, 8000),
      ok ? 1 : 0,
      errorMessage,
      durationMs
    );
  }

  return { ok, status, data: parsedBody, errorMessage };
}

export async function fetchAlofoqProfile(): Promise<{ ok: boolean; profile?: AlofoqProfile; error?: string }> {
  const res = await callAlofoq('/client/api/profile');
  if (!res.ok || !res.data || typeof res.data !== 'object') {
    return { ok: false, error: res.errorMessage || 'تعذر جلب ملف الحساب من API' };
  }
  const obj = res.data as Record<string, unknown>;
  if (typeof obj.code === 'number' && obj.code !== 200) {
    return { ok: false, error: mapAlofoqError(obj.code) };
  }
  const balanceRaw = obj.balance ?? (obj.data && typeof obj.data === 'object' ? (obj.data as Record<string, unknown>).balance : 0);
  const emailRaw = obj.email ?? (obj.data && typeof obj.data === 'object' ? (obj.data as Record<string, unknown>).email : '');
  return {
    ok: true,
    profile: {
      balance: Number(balanceRaw) || 0,
      email: String(emailRaw || ''),
    },
  };
}

export async function fetchAlofoqProducts(options?: { productsId?: string; base?: boolean }): Promise<{
  ok: boolean;
  products?: AlofoqProduct[];
  items?: NormalizedProductResult[];
  failedItems?: Array<{ raw: unknown; reason: string }>;
  rawTotal?: number;
  error?: string;
}> {
  const params: Record<string, string | number> = {};
  if (options?.productsId) params.products_id = options.productsId;
  if (options?.base) params.base = 1;

  const res = await callAlofoq('/client/api/products', params, 30000);
  if (!res.ok) {
    return { ok: false, error: res.errorMessage || 'تعذر جلب المنتجات من المزود' };
  }

  if (res.data && typeof res.data === 'object' && !Array.isArray(res.data)) {
    const obj = res.data as Record<string, unknown>;
    if (typeof obj.code === 'number' && obj.code !== 200) {
      return { ok: false, error: mapAlofoqError(obj.code, String(obj.message || obj.error || '')) };
    }
    if (String(obj.status || '').toLowerCase() === 'error') {
      return { ok: false, error: String(obj.message || obj.error || 'استجابة خطأ من مزود المنتجات') };
    }
  }

  const listRaw = Array.isArray(res.data)
    ? res.data
    : res.data && typeof res.data === 'object' && Array.isArray((res.data as Record<string, unknown>).data)
      ? ((res.data as Record<string, unknown>).data as unknown[])
      : res.data && typeof res.data === 'object' && Array.isArray((res.data as Record<string, unknown>).products)
        ? ((res.data as Record<string, unknown>).products as unknown[])
        : null;

  if (!listRaw) {
    const obj = (res.data || {}) as Record<string, unknown>;
    return { ok: false, error: mapAlofoqError(typeof obj.code === 'number' ? obj.code : undefined) };
  }

  const normalized: AlofoqProduct[] = [];
  const items: NormalizedProductResult[] = [];
  const failedItems: Array<{ raw: unknown; reason: string }> = [];

  for (const rawItem of listRaw) {
    const result = normalizeAlofoqProduct(rawItem);
    if (result.product) {
      normalized.push(result.product);
      items.push(result);
    } else {
      failedItems.push({
        raw: rawItem,
        reason: result.reason || 'منتج غير صالح',
      });
    }
  }

  return {
    ok: true,
    products: normalized,
    items,
    failedItems,
    rawTotal: listRaw.length,
  };
}

export async function fetchAlofoqContent(categoryId: number | string = 0): Promise<{
  ok: boolean;
  data?: unknown;
  error?: string;
}> {
  const safeId = encodeURIComponent(String(categoryId));
  const res = await callAlofoq(`/client/api/content/${safeId}`);
  if (!res.ok) {
    return { ok: false, error: res.errorMessage || 'تعذر جلب محتوى القسم من المزود' };
  }
  return { ok: true, data: res.data };
}

export async function createAlofoqOrder(input: {
  externalProductId: number;
  qty: number | string;
  customerParams: Record<string, string>;
  orderUuid: string;
}): Promise<AlofoqOrderResult> {
  const query: Record<string, string | number> = {
    qty: input.qty,
    order_uuid: input.orderUuid,
  };
  for (const [k, v] of Object.entries(input.customerParams)) {
    if (k !== 'qty' && k !== 'order_uuid' && v !== undefined && v !== null) {
      query[k] = String(v);
    }
  }

  const endpoint = `/client/api/newOrder/${encodeURIComponent(String(input.externalProductId))}/params`;
  const res = await callAlofoq(endpoint, query);

  if (!res.ok || !res.data || typeof res.data !== 'object') {
    return {
      ok: false,
      errorMessage: res.errorMessage || 'تعذر الاتصال بمزود الشحن',
      raw: res.data,
    };
  }

  const body = res.data as Record<string, unknown>;
  if (typeof body.code === 'number') {
    return {
      ok: false,
      errorCode: body.code,
      errorMessage: mapAlofoqError(body.code, String(body.message || body.error || '')),
      raw: body,
    };
  }

  if (String(body.status || '').toUpperCase() === 'OK' && body.data && typeof body.data === 'object') {
    const d = body.data as Record<string, unknown>;
    const st = String(d.status || 'wait').toLowerCase();
    const validStatus: 'accept' | 'reject' | 'wait' =
      st === 'accept' ? 'accept' : st === 'reject' ? 'reject' : 'wait';
    return {
      ok: true,
      orderId: String(d.order_id || ''),
      status: validStatus,
      price: d.price !== undefined ? Number(d.price) : undefined,
      data: (d.data && typeof d.data === 'object' ? (d.data as Record<string, unknown>) : undefined),
      replayApi: d.replay_api ?? null,
      raw: body,
    };
  }

  return {
    ok: false,
    errorMessage: String(body.message || body.error || 'استجابة غير متوقعة من مزود الشحن'),
    raw: body,
  };
}

export async function checkAlofoqOrders(orders: string[], byUuid = false): Promise<{
  ok: boolean;
  items?: Array<{
    order_id: string;
    quantity: string;
    product_name: string;
    price: number;
    status: 'accept' | 'reject' | 'wait';
    replay_api: unknown;
    created_at: string;
  }>;
  error?: string;
}> {
  const listParam = `[${orders.join(',')}]`;
  const query: Record<string, string | number> = { orders: listParam };
  if (byUuid) query.uuid = 1;

  const res = await callAlofoq('/client/api/check', query);
  if (!res.ok || !res.data || typeof res.data !== 'object') {
    return { ok: false, error: res.errorMessage || 'تعذر التحقق من حالة الطلب' };
  }
  const body = res.data as Record<string, unknown>;
  if (typeof body.code === 'number') {
    return { ok: false, error: mapAlofoqError(body.code) };
  }
  if (!Array.isArray(body.data)) {
    return { ok: false, error: 'لم يتم العثور على بيانات للطلب لدى المزود' };
  }

  const items = body.data.map((row) => {
    const r = row as Record<string, unknown>;
    const st = String(r.status || 'wait').toLowerCase();
    return {
      order_id: String(r.order_id || ''),
      quantity: String(r.quantity || '1'),
      product_name: String(r.product_name || ''),
      price: Number(r.price) || 0,
      status: (st === 'accept' ? 'accept' : st === 'reject' ? 'reject' : 'wait') as 'accept' | 'reject' | 'wait',
      replay_api: r.replay_api ?? null,
      created_at: String(r.created_at || ''),
    };
  });

  return { ok: true, items };
}
