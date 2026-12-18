import { getFirebaseIdToken } from './firebase';

let memoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export async function apiFetch<T = unknown>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set('X-Requested-With', 'IDLEB-GAMS-SPA');

  if (!headers.has('Authorization')) {
    const firebaseToken = await getFirebaseIdToken();
    const tokenToUse = firebaseToken || memoryToken;
    if (tokenToUse) {
      headers.set('Authorization', `Bearer ${tokenToUse}`);
    }
  }

  if (
    options.body &&
    !(options.body instanceof FormData) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }

  if (!res.ok) {
    const errMsg = typeof data.error === 'string' ? data.error : 'حدث خطأ أثناء تنفيذ الطلب';
    throw new Error(errMsg);
  }

  return data as T;
}

export function formatMoney(
  amount: number,
  currencySymbol = '$',
  decimalPlaces = 2
): string {
  const dp = Math.max(0, Math.min(6, Number(decimalPlaces) || 2));
  const num = Number(amount) || 0;
  return `${currencySymbol}${num.toFixed(dp)}`;
}
