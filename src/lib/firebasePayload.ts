const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

export function sanitizeDocId(raw: string | number): string | null {
  const cleaned = String(raw ?? '').trim().slice(0, 128);
  if (!cleaned || !SAFE_ID_REGEX.test(cleaned)) return null;
  return cleaned;
}

export function clampString(val: unknown, maxLen: number, fallback = ''): string {
  const s = typeof val === 'string' ? val.trim() : String(val ?? '').trim();
  const out = s || fallback;
  return out.slice(0, maxLen);
}

export function sanitizeFavorites(ids: number[]): number[] {
  const unique: number[] = [];
  for (const id of ids) {
    const n = Math.trunc(Number(id));
    if (Number.isFinite(n) && n > 0 && !unique.includes(n)) {
      unique.push(n);
      if (unique.length >= 100) break;
    }
  }
  return unique;
}

export function buildUserCreatePayload(input: {
  uid: string;
  fullName: string;
  email: string;
  phone: string;
  role: 'customer' | 'admin';
  walletBalance: number;
  provider: 'google.com' | 'password' | 'mixed';
  favoriteProductIds: number[];
}) {
  const isBootstrappedOwner = input.email.trim().toLowerCase() === 'idlebx4@gmail.com';
  return {
    uid: clampString(input.uid, 128),
    fullName: clampString(input.fullName, 120, 'مستخدم'),
    email: clampString(input.email.toLowerCase(), 160),
    phone: clampString(input.phone, 40, ''),
    role: isBootstrappedOwner && input.role === 'admin' ? 'admin' : 'customer',
    walletBalance:
      isBootstrappedOwner && Number.isFinite(input.walletBalance) && input.walletBalance >= 0
        ? Number(input.walletBalance)
        : 0,
    provider: input.provider,
    favoriteProductIds: sanitizeFavorites(input.favoriteProductIds),
  };
}
