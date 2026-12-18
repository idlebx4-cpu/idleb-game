import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

// Keep users signed in across tab closes, app restarts, and page refreshes
const persistenceReady = setPersistence(auth, browserLocalPersistence).catch(() => {
  // Ignore if browser environment restricts persistence (falls back to memory)
});

const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (typeof window !== 'undefined') {
  void testConnection();
}

export function subscribeFirebaseAuth(
  callback: (user: FirebaseUser | null) => void
): () => void {
  let active = true;
  let unsubscribe = () => {};

  void persistenceReady.then(() => {
    if (!active) return;
    unsubscribe = onAuthStateChanged(auth, callback);
  });

  return () => {
    active = false;
    unsubscribe();
  };
}

export async function getFirebaseIdToken(forceRefresh = false): Promise<string | null> {
  await persistenceReady;
  const user = auth.currentUser;
  if (!user) return null;
  try {
    return await user.getIdToken(forceRefresh);
  } catch {
    return null;
  }
}

export async function firebaseSignInWithGoogle(): Promise<{
  firebaseUser: FirebaseUser;
  idToken: string;
}> {
  await persistenceReady;
  const credential = await signInWithPopup(auth, googleProvider);
  const idToken = await credential.user.getIdToken();
  return { firebaseUser: credential.user, idToken };
}

export async function firebaseSignInWithEmail(
  email: string,
  password: string
): Promise<{ firebaseUser: FirebaseUser; idToken: string }> {
  await persistenceReady;
  const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
  const idToken = await credential.user.getIdToken();
  return { firebaseUser: credential.user, idToken };
}

export async function firebaseRegisterWithEmail(
  fullName: string,
  email: string,
  password: string
): Promise<{ firebaseUser: FirebaseUser; idToken: string; verificationSent: boolean }> {
  await persistenceReady;
  const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
  if (fullName.trim()) {
    await updateProfile(credential.user, { displayName: fullName.trim() }).catch(() => {});
  }
  let verificationSent = false;
  try {
    await sendEmailVerification(credential.user);
    verificationSent = true;
  } catch {
    verificationSent = false;
  }
  const idToken = await credential.user.getIdToken(true);
  return { firebaseUser: credential.user, idToken, verificationSent };
}

export async function firebaseSendPasswordReset(email: string): Promise<void> {
  await persistenceReady;
  await sendPasswordResetEmail(auth, email.trim());
}

export async function firebaseResendVerification(): Promise<boolean> {
  await persistenceReady;
  if (!auth.currentUser || auth.currentUser.emailVerified) return false;
  await sendEmailVerification(auth.currentUser);
  return true;
}

export async function firebaseSignOut(): Promise<void> {
  await persistenceReady;
  await signOut(auth);
}

export function getFirebaseAuthErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    return String((error as { code: unknown }).code || '');
  }
  return '';
}

export function mapFirebaseAuthError(error: unknown): string {
  const code = getFirebaseAuthErrorCode(error);
  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'تم إغلاق نافذة تسجيل الدخول عبر Google قبل الإكمال.';
    case 'auth/popup-blocked':
      return 'قام المتصفح بحظر نافذة Google المنبثقة. يرجى السماح بالنوافذ المنبثقة والمحاولة مجدداً.';
    case 'auth/cancelled-popup-request':
      return 'تم إلغاء طلب تسجيل الدخول السابق، يرجى المحاولة مرة أخرى.';
    case 'auth/operation-not-allowed':
      return 'تسجيل الدخول بالبريد الإلكتروني وكلمة المرور غير مفعّل بعد في لوحة تحكم Firebase (Authentication → Sign-in method → Email/Password). يمكنك الدخول الآن فوراً بحساب Google.';
    case 'auth/email-already-in-use':
      return 'هذا البريد الإلكتروني مسجل مسبقاً. يمكنك تسجيل الدخول أو استعادة كلمة المرور.';
    case 'auth/invalid-email':
      return 'صيغة البريد الإلكتروني غير صحيحة.';
    case 'auth/weak-password':
      return 'كلمة المرور ضعيفة، يجب أن تتكون من 6 أحرف على الأقل (يفضل 8 أحرف).';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
    case 'auth/too-many-requests':
      return 'تم تنفيذ محاولات كثيرة متتالية. يرجى الانتظار قليلاً ثم المحاولة مجدداً.';
    case 'auth/network-request-failed':
      return 'تعذر الاتصال بخدمة المصادقة، تأكد من اتصالك بالإنترنت.';
    case 'auth/account-exists-with-different-credential':
      return 'هذا البريد مسجل بطريقة دخول مختلفة. جرّب تسجيل الدخول عبر Google.';
    default:
      return error instanceof Error ? error.message : 'تعذر إتمام المصادقة، يرجى المحاولة مجدداً.';
  }
}
