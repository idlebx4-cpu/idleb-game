import { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  MailCheck,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api';
import {
  auth,
  firebaseRegisterWithEmail,
  firebaseResendVerification,
  firebaseSendPasswordReset,
  firebaseSignInWithEmail,
  firebaseSignInWithGoogle,
  getFirebaseAuthErrorCode,
  mapFirebaseAuthError,
} from '../lib/firebase';
import { syncUserProfileToFirestore } from '../lib/firebaseSync';
import type { User } from '../types';

export type AuthMode = 'login' | 'register' | 'forgot' | 'reset' | 'profile' | 'setup-admin';

interface AuthViewsProps {
  mode: AuthMode;
  onChangeMode: (mode: AuthMode) => void;
  currentUser: User | null;
  onAuthSuccess: (user: User) => void;
  onBackHome: () => void;
}

function GoogleIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.5c-.24 1.25-.96 2.3-2.04 3.01l3.3 2.56c1.92-1.77 3.04-4.38 3.04-7.47 0-.72-.06-1.41-.19-2.07H12z"
      />
      <path
        fill="#34A853"
        d="M12 22c2.7 0 4.97-.9 6.62-2.43l-3.3-2.56c-.91.61-2.07.98-3.32.98-2.55 0-4.71-1.72-5.48-4.04H3.11v2.64A9.99 9.99 0 0 0 12 22z"
      />
      <path
        fill="#4A90E2"
        d="M6.52 13.95A5.98 5.98 0 0 1 6.2 12c0-.68.12-1.34.32-1.95V7.41H3.11A9.99 9.99 0 0 0 2 12c0 1.61.39 3.14 1.11 4.59l3.41-2.64z"
      />
      <path
        fill="#FBBC05"
        d="M12 6.01c1.47 0 2.79.51 3.83 1.5l2.87-2.87C16.96 2.98 14.7 2 12 2A9.99 9.99 0 0 0 3.11 7.41l3.41 2.64C7.29 7.73 9.45 6.01 12 6.01z"
      />
    </svg>
  );
}

export function AuthViews({
  mode,
  onChangeMode,
  currentUser,
  onAuthSuccess,
  onBackHome,
}: AuthViewsProps) {
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [envPasscodeRequired, setEnvPasscodeRequired] = useState(false);

  const [fullName, setFullName] = useState(currentUser?.full_name || '');
  const [email, setEmail] = useState(currentUser?.email || '');
  const [phone, setPhone] = useState(currentUser?.phone || '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [bootstrapPasscode, setBootstrapPasscode] = useState('');
  const [showPass, setShowPass] = useState(false);

  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [resendingVerify, setResendingVerify] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const isFirebaseUser = Boolean(auth.currentUser);
  const isGoogleAccount = Boolean(
    auth.currentUser?.providerData.some((p) => p.providerId === 'google.com')
  );

  useEffect(() => {
    setError('');
    setSuccess('');
    if (mode === 'profile' && currentUser) {
      setFullName(currentUser.full_name);
      setEmail(currentUser.email);
      setPhone(currentUser.phone);
      setPassword('');
      setConfirmPassword('');
      setCurrentPassword('');
    }
  }, [mode, currentUser]);

  useEffect(() => {
    apiFetch<{ needsAdminSetup: boolean; envPasscodeConfigured: boolean }>('/api/auth/bootstrap-status')
      .then((res) => {
        setNeedsAdminSetup(res.needsAdminSetup);
        setEnvPasscodeRequired(res.envPasscodeConfigured);
      })
      .catch(() => {});
  }, [mode]);

  async function handleGoogleAuth() {
    setError('');
    setSuccess('');
    setGoogleLoading(true);
    try {
      const { firebaseUser, idToken } = await firebaseSignInWithGoogle();
      const res = await apiFetch<{ user: User; token: string }>('/api/auth/firebase-session', {
        method: 'POST',
        body: JSON.stringify({ idToken }),
      });
      setAuthToken(res.token);
      await syncUserProfileToFirestore(firebaseUser, res.user).catch(() => {});
      onAuthSuccess(res.user);
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setGoogleLoading(false);
    }
  }

  async function handleResendVerification() {
    setError('');
    setSuccess('');
    setResendingVerify(true);
    try {
      const sent = await firebaseResendVerification();
      if (sent) {
        setSuccess('تم إرسال رابط تأكيد البريد الإلكتروني إلى بريدك.');
      } else {
        setSuccess('بريدك الإلكتروني مؤكد بالفعل.');
      }
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setResendingVerify(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);

    try {
      if (mode === 'login') {
        try {
          const { firebaseUser, idToken } = await firebaseSignInWithEmail(email, password);
          const res = await apiFetch<{ user: User; token: string }>('/api/auth/firebase-session', {
            method: 'POST',
            body: JSON.stringify({ idToken }),
          });
          setAuthToken(res.token);
          await syncUserProfileToFirestore(firebaseUser, res.user).catch(() => {});
          onAuthSuccess(res.user);
          return;
        } catch (fbErr) {
          const code = getFirebaseAuthErrorCode(fbErr);
          if (
            code === 'auth/user-not-found' ||
            code === 'auth/invalid-credential' ||
            code === 'auth/wrong-password'
          ) {
            try {
              const legacyRes = await apiFetch<{ user: User; token: string }>('/api/auth/login', {
                method: 'POST',
                body: JSON.stringify({ email, password }),
              });
              setAuthToken(legacyRes.token);
              onAuthSuccess(legacyRes.user);
              return;
            } catch {
              throw new Error(mapFirebaseAuthError(fbErr));
            }
          }
          throw new Error(mapFirebaseAuthError(fbErr));
        }
      } else if (mode === 'register') {
        if (fullName.trim().length < 2) {
          throw new Error('يرجى إدخال الاسم الكامل (حرفان على الأقل)');
        }
        if (password.length < 8) {
          throw new Error('كلمة المرور يجب أن تكون 8 أحرف على الأقل');
        }
        if (password !== confirmPassword) {
          throw new Error('كلمتا المرور غير متطابقتين');
        }

        const { firebaseUser, idToken, verificationSent } = await firebaseRegisterWithEmail(
          fullName,
          email,
          password
        );
        const res = await apiFetch<{ user: User; token: string }>('/api/auth/firebase-session', {
          method: 'POST',
          body: JSON.stringify({
            idToken,
            full_name: fullName.trim(),
            phone: phone.trim(),
          }),
        });
        setAuthToken(res.token);
        if (firebaseUser.emailVerified) {
          await syncUserProfileToFirestore(firebaseUser, res.user).catch(() => {});
        }
        if (verificationSent) {
          setSuccess('تم إنشاء الحساب بنجاح وإرسال رابط التأكيد إلى بريدك الإلكتروني.');
        }
        onAuthSuccess(res.user);
      } else if (mode === 'setup-admin') {
        const res = await apiFetch<{ user: User; token: string }>('/api/auth/bootstrap-admin', {
          method: 'POST',
          body: JSON.stringify({
            full_name: fullName,
            email,
            phone,
            password,
            confirm_password: confirmPassword,
            bootstrap_passcode: bootstrapPasscode,
          }),
        });
        setAuthToken(res.token);
        setNeedsAdminSetup(false);
        onAuthSuccess(res.user);
      } else if (mode === 'forgot') {
        try {
          await firebaseSendPasswordReset(email);
          setSuccess('تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني عبر Google Firebase.');
        } catch (fbErr) {
          const code = getFirebaseAuthErrorCode(fbErr);
          if (code === 'auth/user-not-found' || code === 'auth/operation-not-allowed') {
            const res = await apiFetch<{ message: string }>('/api/auth/forgot-password', {
              method: 'POST',
              body: JSON.stringify({ email }),
            });
            setSuccess(res.message);
          } else {
            throw new Error(mapFirebaseAuthError(fbErr));
          }
        }
      } else if (mode === 'reset') {
        const res = await apiFetch<{ message: string }>('/api/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({
            email,
            reset_code: resetCode,
            new_password: password,
            confirm_password: confirmPassword,
          }),
        });
        setSuccess(res.message);
        setPassword('');
        setConfirmPassword('');
      } else if (mode === 'profile') {
        const res = await apiFetch<{ user: User }>('/api/auth/profile', {
          method: 'PUT',
          body: JSON.stringify({
            full_name: fullName,
            email,
            phone,
            current_password: currentPassword || undefined,
            new_password: password || undefined,
            confirm_new_password: confirmPassword || undefined,
          }),
        });
        if (auth.currentUser) {
          await syncUserProfileToFirestore(auth.currentUser, res.user).catch(() => {});
        }
        onAuthSuccess(res.user);
        setSuccess('تم تحديث بيانات الحساب بنجاح.');
        setCurrentPassword('');
        setPassword('');
        setConfirmPassword('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إتمام العملية');
    } finally {
      setLoading(false);
    }
  }

  const titles: Record<AuthMode, { title: string; subtitle: string }> = {
    login: {
      title: 'تسجيل الدخول',
      subtitle: 'ادخل بحساب Google تلقائياً أو عبر بريدك الإلكتروني مع حفظ الجلسة دائماً.',
    },
    register: {
      title: 'إنشاء حساب جديد',
      subtitle: 'سجّل فوراً بحساب Google أو أنشئ حساباً جديداً بالبريد الإلكتروني.',
    },
    forgot: {
      title: 'استعادة كلمة المرور',
      subtitle: 'أدخل بريدك الإلكتروني المسجل لاستلام رابط إعادة التعيين.',
    },
    reset: {
      title: 'إعادة تعيين كلمة المرور',
      subtitle: 'أدخل رمز الاستعادة المؤقت وكلمة المرور الجديدة.',
    },
    profile: {
      title: 'الملف الشخصي وإعدادات الحساب',
      subtitle: 'بياناتك محفوظة تلقائياً ومزامنة مع قاعدة البيانات السحابية.',
    },
    'setup-admin': {
      title: 'إعداد حساب المدير الرئيسي',
      subtitle: 'التهيئة الأولى للنظام — يتم إنشاء حساب الإدارة لمرة واحدة فقط.',
    },
  };

  const showGoogleOption = mode === 'login' || mode === 'register';

  return (
    <section className="mx-auto max-w-xl px-4 py-8 sm:py-12">
      <button
        type="button"
        onClick={onBackHome}
        className="mb-5 inline-flex items-center gap-2 text-sm text-[#9A989E] hover:text-[#F3F1EF] transition-colors cursor-pointer"
      >
        <ArrowRight className="h-4 w-4" />
        <span>العودة إلى المتجر</span>
      </button>

      {needsAdminSetup && mode !== 'setup-admin' && mode !== 'profile' ? (
        <div className="mb-5 rounded-2xl border border-[#C5A46D]/45 bg-[#35101B]/20 p-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#C5A46D]" />
              <div>
                <p className="text-sm font-semibold text-[#F3F1EF]">تهيئة الإدارة لأول مرة</p>
                <p className="mt-1 text-xs text-[#9A989E]">
                  يمكنك الدخول مباشرة بحساب Google للمالك أو إعداد حساب الإدارة.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onChangeMode('setup-admin')}
              className="rounded-xl bg-[#571729] px-4 py-2 text-xs font-semibold text-[#F3F1EF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              إعداد حساب المدير
            </button>
          </div>
        </div>
      ) : null}

      <div className="surface-card rounded-2xl p-5 sm:p-8">
        <div className="mb-5 border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#35101B]/50 border border-[#C5A46D]/40 text-[#F3F1EF]">
              {mode === 'profile' ? (
                <UserIcon className="h-5 w-5" />
              ) : mode === 'setup-admin' ? (
                <ShieldCheck className="h-5 w-5" />
              ) : (
                <KeyRound className="h-5 w-5" />
              )}
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-bold text-[#F3F1EF]">{titles[mode].title}</h1>
              <p className="mt-1 text-xs text-[#9A989E]">{titles[mode].subtitle}</p>
            </div>
          </div>
        </div>

        {error ? (
          <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-950/30 px-4 py-3 text-xs sm:text-sm leading-relaxed text-rose-200">
            {error}
          </div>
        ) : null}

        {success ? (
          <div className="mb-4 rounded-xl border border-emerald-500/30 bg-emerald-950/30 px-4 py-3 text-xs sm:text-sm leading-relaxed text-emerald-200">
            {success}
          </div>
        ) : null}

        {mode === 'profile' && isFirebaseUser ? (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0B0B0D] px-4 py-3">
            <div className="flex items-center gap-2.5 text-xs">
              {auth.currentUser?.emailVerified ? (
                <>
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span className="text-[#F3F1EF]">
                    {isGoogleAccount ? 'مرتبط تلقائياً بحساب Google (الجلسة محفوظة)' : 'حساب مؤكد ومرتبط بقاعدة البيانات الدائمة'}
                  </span>
                </>
              ) : (
                <>
                  <MailCheck className="h-4 w-4 text-amber-300 shrink-0" />
                  <span className="text-amber-200">البريد بانتظار التأكيد لتفعيل المزامنة السحابية الكاملة</span>
                </>
              )}
            </div>
            {!auth.currentUser?.emailVerified ? (
              <button
                type="button"
                disabled={resendingVerify}
                onClick={handleResendVerification}
                className="rounded-lg border border-[#C5A46D]/40 bg-[#35101B]/40 px-3 py-1.5 text-[11px] font-semibold text-[#C5A46D] hover:text-[#F3F1EF] cursor-pointer"
              >
                {resendingVerify ? 'جارٍ الإرسال...' : 'إرسال رابط التأكيد'}
              </button>
            ) : null}
          </div>
        ) : null}

        {showGoogleOption ? (
          <div className="mb-5 space-y-3">
            <button
              type="button"
              onClick={handleGoogleAuth}
              disabled={googleLoading || loading}
              data-testid="google-auth-btn"
              className="flex min-h-[48px] w-full items-center justify-center gap-3 rounded-xl border border-[#C5A46D]/45 bg-[#F3F1EF] px-4 py-3 text-sm font-bold text-[#0B0B0D] shadow-sm transition-all hover:bg-white disabled:opacity-60 cursor-pointer"
            >
              <GoogleIcon />
              <span>
                {googleLoading
                  ? 'جارٍ الاتصال بحساب Google...'
                  : mode === 'register'
                    ? 'إنشاء حساب تلقائياً عبر Google'
                    : 'المتابعة بحساب Google تلقائياً'}
              </span>
            </button>
            <p className="text-center text-[11px] leading-relaxed text-[#9A989E]">
              يتم التحقق من حساب Google الرسمي بأمان دون حفظ كلمة مرورك، وتبقى جلستك مفتوحة تلقائياً عند كل زيارة.
            </p>
            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-white/10" />
              <span className="mx-3 shrink-0 text-[11px] text-[#9A989E]">
                أو عبر البريد الإلكتروني وكلمة المرور
              </span>
              <div className="flex-grow border-t border-white/10" />
            </div>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-4">
          {(mode === 'register' || mode === 'profile' || mode === 'setup-admin') && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#9A989E]">الاسم الكامل</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="مثال: محمد الأحمد"
                className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-4 py-3 text-sm text-[#F3F1EF] placeholder:text-[#9A989E]/50 focus:border-[#C5A46D] focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#9A989E]">البريد الإلكتروني</label>
            <input
              type="email"
              required
              dir="ltr"
              disabled={mode === 'profile' && isFirebaseUser}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@gmail.com"
              className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-4 py-3 text-sm text-[#F3F1EF] text-left placeholder:text-[#9A989E]/50 focus:border-[#C5A46D] focus:outline-none disabled:opacity-60"
            />
          </div>

          {(mode === 'register' || mode === 'profile' || mode === 'setup-admin') && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#9A989E]">
                رقم الهاتف {mode === 'register' ? '(اختياري للتواصل)' : ''}
              </label>
              <input
                type="tel"
                dir="ltr"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+963 9XX XXX XXX"
                className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-4 py-3 text-sm text-[#F3F1EF] text-left placeholder:text-[#9A989E]/50 focus:border-[#C5A46D] focus:outline-none"
              />
            </div>
          )}

          {mode === 'setup-admin' && envPasscodeRequired && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#9A989E]">رمز التفعيل الإداري</label>
              <input
                type="password"
                required
                value={bootstrapPasscode}
                onChange={(e) => setBootstrapPasscode(e.target.value)}
                placeholder="أدخل الرمز الإداري المحدد في متغيرات البيئة"
                className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-4 py-3 text-sm text-[#F3F1EF] focus:border-[#C5A46D] focus:outline-none"
              />
            </div>
          )}

          {mode === 'reset' && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#9A989E]">رمز الاستعادة المؤقت</label>
              <input
                type="text"
                required
                dir="ltr"
                value={resetCode}
                onChange={(e) => setResetCode(e.target.value)}
                placeholder="A1B2C3D4"
                className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-4 py-3 text-sm font-mono-nums text-[#F3F1EF] text-left focus:border-[#C5A46D] focus:outline-none"
              />
            </div>
          )}

          {mode === 'profile' && !isGoogleAccount && (
            <div className="pt-2 border-t border-white/10">
              <p className="mb-3 text-xs font-semibold text-[#F3F1EF]">
                تغيير كلمة المرور (اختياري)
              </p>
              <div className="mb-3">
                <label className="mb-1.5 block text-xs font-medium text-[#9A989E]">كلمة المرور الحالية</label>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="اتركه فارغاً إذا لا ترغب بالتغيير"
                  className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-4 py-3 text-sm text-[#F3F1EF] focus:border-[#C5A46D] focus:outline-none"
                />
              </div>
            </div>
          )}

          {mode !== 'forgot' && !(mode === 'profile' && isGoogleAccount) && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#9A989E]">
                {mode === 'profile' ? 'كلمة المرور الجديدة' : 'كلمة المرور'}
              </label>
              <div className="relative">
                <input
                  type={showPass ? 'text' : 'password'}
                  required={mode !== 'profile'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="8 أحرف على الأقل"
                  className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-4 py-3 pl-11 text-sm text-[#F3F1EF] focus:border-[#C5A46D] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPass(!showPass)}
                  aria-label="إظهار أو إخفاء كلمة المرور"
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9A989E] hover:text-[#F3F1EF] cursor-pointer"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          )}

          {(mode === 'register' ||
            mode === 'reset' ||
            mode === 'setup-admin' ||
            (mode === 'profile' && !isGoogleAccount && password.length > 0)) && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#9A989E]">تأكيد كلمة المرور</label>
              <input
                type={showPass ? 'text' : 'password'}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="أعد كتابة كلمة المرور"
                className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-4 py-3 text-sm text-[#F3F1EF] focus:border-[#C5A46D] focus:outline-none"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading || googleLoading}
            className="w-full rounded-xl luxury-burgundy py-3.5 text-sm font-semibold text-[#F3F1EF] hover:opacity-95 disabled:opacity-60 transition-opacity cursor-pointer"
          >
            {loading
              ? 'جارٍ المعالجة...'
              : mode === 'login'
                ? 'دخول بالبريد الإلكتروني'
                : mode === 'register'
                  ? 'إنشاء الحساب بالبريد الإلكتروني'
                  : mode === 'setup-admin'
                    ? 'إنشاء وتفعيل حساب المدير'
                    : mode === 'forgot'
                      ? 'إرسال رابط الاستعادة'
                      : mode === 'reset'
                        ? 'حفظ كلمة المرور الجديدة'
                        : 'حفظ التغييرات'}
          </button>
        </form>

        {mode !== 'profile' && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-5 text-xs text-[#9A989E]">
            {mode === 'login' ? (
              <>
                <button
                  type="button"
                  onClick={() => onChangeMode('register')}
                  className="hover:text-[#F3F1EF] transition-colors cursor-pointer"
                >
                  ليس لديك حساب؟ <span className="text-[#C5A46D] font-semibold">أنشئ حساباً</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeMode('forgot')}
                  className="hover:text-[#F3F1EF] transition-colors cursor-pointer"
                >
                  نسيت كلمة المرور؟
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onChangeMode('login')}
                  className="hover:text-[#F3F1EF] transition-colors cursor-pointer"
                >
                  لديك حساب بالفعل؟ <span className="text-[#C5A46D] font-semibold">تسجيل الدخول</span>
                </button>
                {mode === 'forgot' ? (
                  <button
                    type="button"
                    onClick={() => onChangeMode('reset')}
                    className="hover:text-[#F3F1EF] transition-colors cursor-pointer"
                  >
                    لديك رمز استعادة؟ أدخله هنا
                  </button>
                ) : null}
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
