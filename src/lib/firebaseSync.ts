import type { User as FirebaseUser } from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  buildUserCreatePayload,
  clampString,
  sanitizeDocId,
  sanitizeFavorites,
} from './firebasePayload';
import type { OrderRecord, User, WalletTopup } from '../types';

export { buildUserCreatePayload };

function resolveProviderTag(firebaseUser: FirebaseUser): 'google.com' | 'password' | 'mixed' {
  const providers = firebaseUser.providerData.map((p) => p.providerId);
  const hasGoogle = providers.includes('google.com');
  const hasPassword = providers.includes('password');
  if (hasGoogle && hasPassword) return 'mixed';
  if (hasGoogle) return 'google.com';
  return 'password';
}

/**
 * Syncs the authenticated user's profile and favorites into Firestore without overwriting
 * restricted server fields when the user is a regular customer.
 */
export async function syncUserProfileToFirestore(
  firebaseUser: FirebaseUser,
  appUser: User,
  favoriteIds: number[] = []
): Promise<void> {
  if (!firebaseUser.emailVerified) return;
  const uid = sanitizeDocId(firebaseUser.uid);
  if (!uid) return;

  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  try {
    const existingSnap = await getDoc(ref);
    const provider = resolveProviderTag(firebaseUser);
    const safeFavorites = sanitizeFavorites(favoriteIds);

    if (!existingSnap.exists()) {
      const payload = buildUserCreatePayload({
        uid,
        fullName: appUser.full_name || firebaseUser.displayName || 'مستخدم',
        email: appUser.email || firebaseUser.email || '',
        phone: appUser.phone || '',
        role: appUser.role,
        walletBalance: appUser.wallet_balance ?? 0,
        provider,
        favoriteProductIds: safeFavorites,
      });

      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return;
    }

    const existingData = existingSnap.data();
    const nextFullName = clampString(appUser.full_name || existingData.fullName, 120, 'مستخدم');
    const nextPhone = clampString(appUser.phone || existingData.phone, 40, '');
    const sameFavorites =
      JSON.stringify(existingData.favoriteProductIds || []) === JSON.stringify(safeFavorites);

    if (
      existingData.fullName === nextFullName &&
      existingData.phone === nextPhone &&
      existingData.provider === provider &&
      sameFavorites
    ) {
      return; // Skip no-op write to preserve Firestore write quota
    }

    await updateDoc(ref, {
      fullName: nextFullName,
      phone: nextPhone,
      provider,
      favoriteProductIds: safeFavorites,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncFavoritesToFirestore(
  firebaseUser: FirebaseUser,
  favoriteIds: number[]
): Promise<void> {
  if (!firebaseUser.emailVerified) return;
  const uid = sanitizeDocId(firebaseUser.uid);
  if (!uid) return;

  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      favoriteProductIds: sanitizeFavorites(favoriteIds),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncOrderToFirestore(
  firebaseUser: FirebaseUser,
  order: Pick<
    OrderRecord,
    | 'id'
    | 'order_number'
    | 'product_name'
    | 'quantity'
    | 'total_price'
    | 'currency'
    | 'order_status'
    | 'payment_status'
    | 'fulfillment_status'
  >
): Promise<void> {
  if (!firebaseUser.emailVerified) return;
  const uid = sanitizeDocId(firebaseUser.uid);
  const orderId = sanitizeDocId(order.id);
  if (!uid || !orderId) return;

  const path = `users/${uid}/orders/${orderId}`;
  const ref = doc(db, 'users', uid, 'orders', orderId);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        orderId,
        userId: uid,
        orderNumber: clampString(order.order_number, 64, `ORD-${orderId}`),
        productName: clampString(order.product_name, 200, 'منتج رقمي'),
        quantity: Math.max(0.01, Number(order.quantity) || 1),
        totalPrice: Math.max(0, Number(order.total_price) || 0),
        currency: clampString(order.currency, 12, 'USD'),
        orderStatus: clampString(order.order_status, 60, 'قيد المعالجة'),
        paymentStatus: order.payment_status,
        fulfillmentStatus: order.fulfillment_status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return;
    }

    const prev = snap.data();
    const terminal = prev.fulfillmentStatus === 'completed' || prev.fulfillmentStatus === 'cancelled';
    if (terminal) return;

    const nextOrderStatus = clampString(order.order_status, 60, 'قيد المعالجة');
    if (
      prev.orderStatus === nextOrderStatus &&
      prev.paymentStatus === order.payment_status &&
      prev.fulfillmentStatus === order.fulfillment_status
    ) {
      return;
    }

    await updateDoc(ref, {
      orderStatus: nextOrderStatus,
      paymentStatus: order.payment_status,
      fulfillmentStatus: order.fulfillment_status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncTopupToFirestore(
  firebaseUser: FirebaseUser,
  topup: Pick<
    WalletTopup,
    'id' | 'topup_number' | 'payment_method_name' | 'amount' | 'currency' | 'status'
  >
): Promise<void> {
  if (!firebaseUser.emailVerified) return;
  const uid = sanitizeDocId(firebaseUser.uid);
  const topupId = sanitizeDocId(topup.id);
  if (!uid || !topupId) return;

  const path = `users/${uid}/wallet_topups/${topupId}`;
  const ref = doc(db, 'users', uid, 'wallet_topups', topupId);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists() && topup.status === 'pending_review') {
      await setDoc(ref, {
        topupId,
        userId: uid,
        topupNumber: clampString(topup.topup_number, 64, `TOP-${topupId}`),
        paymentMethodName: clampString(topup.payment_method_name, 120, 'شام كاش'),
        amount: Math.max(0.01, Number(topup.amount) || 1),
        currency: clampString(topup.currency, 12, 'USD'),
        status: 'pending_review',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
