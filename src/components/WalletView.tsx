import { useEffect, useState } from 'react';
import {
  Wallet,
  Upload,
  Copy,
  Check,
  RefreshCw,
  QrCode,
  ShieldAlert,
  Eye,
  X,
  ArrowDownLeft,
  ArrowUpRight,
  Download,
} from 'lucide-react';
import { apiFetch, formatMoney } from '../lib/api';
import { auth } from '../lib/firebase';
import { syncTopupToFirestore } from '../lib/firebaseSync';
import type { PaymentMethod, StoreSettings, WalletTopup, WalletTransaction } from '../types';

const SHAM_CASH_FALLBACK_QR =
  '/assets/aistudio/7865a78f-d7ac-471d-a204-b1e6ff9527f2_73E11C4F-88F4-49AD-8567-7A2769544D53_8d02b028.jpeg';

interface WalletViewProps {
  settings: StoreSettings;
  initialTab?: 'topups' | 'transactions';
  onBalanceUpdated: () => Promise<void>;
  onGoShop: () => void;
}

interface WalletResponse {
  wallet_balance: number;
  currency: string;
  shamCashMethod: PaymentMethod;
  topups: WalletTopup[];
  transactions: WalletTransaction[];
}

export function WalletView({
  settings,
  initialTab = 'topups',
  onBalanceUpdated,
  onGoShop,
}: WalletViewProps) {
  const [data, setData] = useState<WalletResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'topups' | 'transactions'>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const [amount, setAmount] = useState<string>('10');
  const [transferRef, setTransferRef] = useState('');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreview, setProofPreview] = useState('');
  const [copiedAcc, setCopiedAcc] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [qrExpanded, setQrExpanded] = useState(false);

  const symbol = settings.currency_symbol || '$';
  const dp = Number(settings.decimal_places || 2);

  async function loadWallet() {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<WalletResponse>('/api/wallet');
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر تحميل بيانات المحفظة');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadWallet();
  }, []);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) {
      setError('حجم صورة إثبات التحويل يجب ألا يتجاوز 5 ميجابايت');
      return;
    }
    setError('');
    setProofFile(f);
    const reader = new FileReader();
    reader.onload = () => setProofPreview(String(reader.result || ''));
    reader.readAsDataURL(f);
  }

  function copyAccount(acc: string) {
    if (!acc) return;
    navigator.clipboard.writeText(acc).then(() => {
      setCopiedAcc(true);
      setTimeout(() => setCopiedAcc(false), 1800);
    });
  }

  async function handleSubmitTopup(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');

    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setError('يرجى إدخال مبلغ صحيح أكبر من صفر');
      return;
    }
    if (!proofFile) {
      setError('يرجى إرفاق صورة إثبات التحويل عبر شام كاش');
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('amount', String(numAmount));
      fd.append('transfer_reference', transferRef.trim());
      fd.append('proof_image', proofFile);

      const res = await apiFetch<{ topup: WalletTopup }>('/api/wallet/topup', {
        method: 'POST',
        body: fd,
      });

      if (auth.currentUser?.emailVerified) {
        void syncTopupToFirestore(auth.currentUser, res.topup).catch(() => {});
      }

      setSuccess(
        `تم إرسال طلب إضافة الرصيد (${res.topup.topup_number}) بقيمة ${formatMoney(res.topup.amount, symbol, dp)} بنجاح وهو الآن قيد مراجعة الإدارة.`
      );
      setTransferRef('');
      setProofFile(null);
      setProofPreview('');
      await loadWallet();
      await onBalanceUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إرسال طلب شحن الرصيد');
    } finally {
      setSubmitting(false);
    }
  }

  const shamCash = data?.shamCashMethod;
  const qrUrl = shamCash?.qr_image_url || SHAM_CASH_FALLBACK_QR;
  const pendingCount = (data?.topups || []).filter((t) => t.status === 'pending_review').length;
  const totalCredited = (data?.topups || [])
    .filter((t) => t.status === 'approved')
    .reduce((sum, t) => sum + Number(t.amount || 0), 0);

  return (
    <section className="mx-auto max-w-6xl px-1 sm:px-2 py-4 sm:py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#F3F1EF] flex items-center gap-2">
            <Wallet className="h-5 w-5 sm:h-6 sm:w-6 text-[#C5A46D]" />
            <span>المحفظة وإضافة الرصيد</span>
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[#9A989E]">
            اشحن رصيد حسابك يدوياً عبر شام كاش باستخدام الباركود، واستخدم الرصيد للشراء الفوري من المتجر.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={loadWallet}
            className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#141417] px-4 py-2.5 text-xs font-medium text-[#F3F1EF] hover:border-[#C5A46D] transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>تحديث الرصيد</span>
          </button>
          <button
            type="button"
            onClick={onGoShop}
            className="rounded-xl burgundy-gradient px-4 py-2.5 text-xs font-semibold text-[#F3F1EF] hover:opacity-95 cursor-pointer whitespace-nowrap"
          >
            تصفح المنتجات
          </button>
        </div>
      </div>

      {/* Balance Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#C5A46D]/45 bg-gradient-to-br from-[#35101B]/40 via-[#141417] to-[#141417] p-6">
          <p className="text-xs text-[#9A989E]">الرصيد المتاح حالياً</p>
          <p className="mt-2 text-3xl font-bold font-mono-nums text-[#F3F1EF]">
            {loading && !data ? '...' : formatMoney(data?.wallet_balance ?? 0, symbol, dp)}
          </p>
          <p className="mt-2 text-xs text-emerald-400">جاهز للشراء الفوري من المتجر</p>
        </div>

        <div className="surface-card rounded-2xl p-6">
          <p className="text-xs text-[#9A989E]">إجمالي الرصيد المشحون والمعتمد</p>
          <p className="mt-2 text-2xl font-bold font-mono-nums text-[#F3F1EF]">
            {formatMoney(totalCredited, symbol, dp)}
          </p>
          <p className="mt-2 text-xs text-[#9A989E]">عبر التحويل الموثق بشام كاش</p>
        </div>

        <div className="surface-card rounded-2xl p-6">
          <p className="text-xs text-[#9A989E]">طلبات الشحن قيد المراجعة</p>
          <p className="mt-2 text-2xl font-bold font-mono-nums text-amber-400">
            {pendingCount}
          </p>
          <p className="mt-2 text-xs text-[#9A989E]">يتم التدقيق والإضافة فور التأكيد</p>
        </div>
      </div>

      {/* Top-up Section: Barcode + Upload Form */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Sham Cash Barcode Card */}
        <div className="surface-card rounded-2xl p-6 lg:col-span-5 flex flex-col justify-between space-y-5">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-[#C5A46D]">
              <QrCode className="h-4 w-4" />
              <span>باركود التحويل اليدوي — شام كاش</span>
            </div>
            <h2 className="mt-1.5 text-lg font-bold text-[#F3F1EF]">
              {shamCash?.name || 'شام كاش - Sham Cash'}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#9A989E]">
              {shamCash?.instructions ||
                'امسح رمز الباركود الظاهر عبر تطبيق شام كاش وحوّل المبلغ الذي ترغب بإضافته، ثم ارفع صورة الإيصال في النموذج المقابل.'}
            </p>
          </div>

          <div className="flex flex-col items-center justify-center rounded-2xl border border-white/10 bg-[#0B0B0D] p-5">
            <div className="rounded-2xl bg-white p-3 shadow-lg">
              <img
                src={qrUrl}
                alt="باركود شام كاش لإضافة الرصيد"
                className="h-52 w-52 object-contain"
              />
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setQrExpanded(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#141417] px-3 py-1.5 text-xs text-[#F3F1EF] hover:border-[#C5A46D] cursor-pointer"
              >
                <Eye className="h-3.5 w-3.5" />
                <span>تكبير الباركود</span>
              </button>
              <a
                href={qrUrl}
                download="sham-cash-qr.jpeg"
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#141417] px-3 py-1.5 text-xs text-[#F3F1EF] hover:border-[#C5A46D]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>حفظ الصورة</span>
              </a>
            </div>
          </div>

          {shamCash?.account_number ? (
            <div className="space-y-2 rounded-xl border border-white/10 bg-[#0B0B0D] p-4">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#9A989E]">صاحب الحساب</span>
                <span className="font-semibold text-[#F3F1EF]">{shamCash.account_holder}</span>
              </div>
              <div className="flex items-center justify-between gap-2 text-xs pt-1">
                <span className="text-[#9A989E]">رقم الحساب</span>
                <div className="flex items-center gap-2">
                  <code dir="ltr" className="font-mono-nums font-semibold text-[#F3F1EF]">
                    {shamCash.account_number}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyAccount(shamCash.account_number)}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#141417] px-2 py-1 text-[11px] text-[#F3F1EF] hover:border-[#C5A46D] cursor-pointer"
                  >
                    {copiedAcc ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                    <span>{copiedAcc ? 'تم' : 'نسخ'}</span>
                  </button>
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {/* Top-up Submission Form */}
        <form
          onSubmit={handleSubmitTopup}
          className="surface-card rounded-2xl p-6 lg:col-span-7 space-y-5"
        >
          <div>
            <h2 className="text-lg font-bold text-[#F3F1EF]">نموذج تأكيد تحويل الرصيد</h2>
            <p className="mt-1 text-xs text-[#9A989E]">
              بعد التحويل عبر الباركود، أدخل المبلغ المحوّل وأرفق لقطة شاشة واضحة لإشعار التحويل.
            </p>
          </div>

          {error ? (
            <div className="rounded-xl border border-rose-500/30 bg-rose-950/30 px-4 py-3 text-sm text-rose-200">
              {error}
            </div>
          ) : null}

          {success ? (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 px-4 py-3 text-sm text-emerald-200">
              {success}
            </div>
          ) : null}

          <div>
            <label className="mb-2 block text-xs font-medium text-[#9A989E]">
              المبلغ المحوّل ({settings.currency || 'USD'})
            </label>
            <div className="mb-2.5 flex flex-wrap gap-2">
              {['5', '10', '25', '50', '100'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmount(preset)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-mono-nums font-semibold transition-colors cursor-pointer ${
                    amount === preset
                      ? 'border-[#C5A46D] bg-[#35101B]/50 text-[#F3F1EF]'
                      : 'border-white/10 bg-[#0B0B0D] text-[#9A989E] hover:text-[#F3F1EF]'
                  }`}
                >
                  {symbol}{preset}
                </button>
              ))}
            </div>
            <input
              type="number"
              step="0.01"
              min="0.5"
              max="100000"
              required
              dir="ltr"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-4 py-3 text-base font-mono-nums text-[#F3F1EF] focus:border-[#C5A46D] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#9A989E]">
              رقم العملية / مرجع التحويل (اختياري)
            </label>
            <input
              type="text"
              value={transferRef}
              onChange={(e) => setTransferRef(e.target.value)}
              placeholder="مثال: SC-8841209"
              className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-4 py-3 text-sm font-mono-nums text-[#F3F1EF] focus:border-[#C5A46D] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#9A989E]">
              صورة إثبات التحويل (JPG / PNG / WEBP — بحد أقصى 5MB)
            </label>
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-white/20 bg-[#0B0B0D] p-6 text-center hover:border-[#C5A46D] transition-colors">
              {proofPreview ? (
                <img
                  src={proofPreview}
                  alt="معاينة إيصال التحويل"
                  className="max-h-52 rounded-lg object-contain"
                />
              ) : (
                <>
                  <Upload className="h-7 w-7 text-[#C5A46D]" />
                  <span className="mt-2 text-sm font-medium text-[#F3F1EF]">
                    اضغط لرفع صورة إشعار التحويل عبر شام كاش
                  </span>
                  <span className="mt-1 text-xs text-[#9A989E]">
                    تأكد من وضوح المبلغ ورقم العملية في الصورة
                  </span>
                </>
              )}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-white/10 bg-[#0B0B0D] px-4 py-3 text-xs text-[#9A989E]">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#C5A46D]" />
            <span>
              يتم إضافة الرصيد إلى محفظتك فور مراجعة الإيصال واعتماده من إدارة IDLEB GAMS.
            </span>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl burgundy-gradient py-3.5 text-sm font-semibold text-[#F3F1EF] hover:opacity-95 disabled:opacity-50 transition-opacity cursor-pointer"
          >
            {submitting ? 'جارٍ إرسال الطلب...' : 'إرسال طلب إضافة الرصيد للمراجعة'}
          </button>
        </form>
      </div>

      {/* History Section: Topups & Transactions */}
      <div className="surface-card overflow-hidden rounded-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('topups')}
              className={`rounded-xl px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'topups'
                  ? 'bg-[#571729] text-[#F3F1EF]'
                  : 'border border-white/10 bg-[#0B0B0D] text-[#9A989E] hover:text-[#F3F1EF]'
              }`}
            >
              طلبات إضافة الرصيد ({data?.topups.length || 0})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('transactions')}
              className={`rounded-xl px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'transactions'
                  ? 'bg-[#571729] text-[#F3F1EF]'
                  : 'border border-white/10 bg-[#0B0B0D] text-[#9A989E] hover:text-[#F3F1EF]'
              }`}
            >
              سجل حركات المحفظة ({data?.transactions.length || 0})
            </button>
          </div>
        </div>

        {activeTab === 'topups' ? (
          <>
            {/* Mobile Tap Cards */}
            <div className="divide-y divide-white/5 md:hidden">
              {!data?.topups.length ? (
                <p className="px-4 py-10 text-center text-xs text-[#9A989E]">
                  لم تقم بإرسال أي طلبات إضافة رصيد بعد.
                </p>
              ) : (
                data.topups.map((t) => (
                  <div key={t.id} className="p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-nums text-xs font-bold text-[#F3F1EF]">
                        {t.topup_number}
                      </span>
                      <span className="font-mono-nums text-base font-bold text-[#F3F1EF]">
                        {formatMoney(t.amount, symbol, dp)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span
                        className={`font-medium ${
                          t.status === 'approved'
                            ? 'text-emerald-400'
                            : t.status === 'rejected'
                              ? 'text-rose-400'
                              : 'text-amber-300'
                        }`}
                      >
                        {t.status === 'approved'
                          ? 'تم الاعتماد وإضافة الرصيد'
                          : t.status === 'rejected'
                            ? 'مرفوض'
                            : 'بانتظار مراجعة الإدارة'}
                      </span>
                      <span className="font-mono-nums text-[11px] text-[#9A989E]">{t.created_at}</span>
                    </div>
                    {t.rejection_reason ? (
                      <p className="text-[11px] text-rose-300">{t.rejection_reason}</p>
                    ) : null}
                    <div className="flex items-center justify-between pt-1 text-xs">
                      <span className="font-mono-nums text-[#9A989E]">
                        المرجع: {t.transfer_reference || '—'}
                      </span>
                      {t.proof_image_url ? (
                        <button
                          type="button"
                          onClick={() => setPreviewUrl(t.proof_image_url)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 px-3 py-1.5 text-xs text-[#F3F1EF] hover:border-[#C5A46D] cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>عرض الإيصال</span>
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="border-b border-white/10 bg-white/[0.02] text-[#9A989E]">
                  <tr>
                    <th className="px-4 py-3.5">رقم الطلب</th>
                    <th className="px-4 py-3.5">المبلغ</th>
                    <th className="px-4 py-3.5">المرجع</th>
                    <th className="px-4 py-3.5">الحالة</th>
                    <th className="px-4 py-3.5">التاريخ</th>
                    <th className="px-4 py-3.5">الإيصال</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {!data?.topups.length ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-[#9A989E]">
                        لم تقم بإرسال أي طلبات إضافة رصيد بعد.
                      </td>
                    </tr>
                  ) : (
                    data.topups.map((t) => (
                      <tr key={t.id} className="hover:bg-white/[0.02]">
                        <td className="px-4 py-3 font-mono-nums font-semibold text-[#F3F1EF]">
                          {t.topup_number}
                        </td>
                        <td className="px-4 py-3 font-mono-nums font-semibold text-[#F3F1EF]">
                          {formatMoney(t.amount, symbol, dp)}
                        </td>
                        <td className="px-4 py-3 font-mono-nums text-[#9A989E]">
                          {t.transfer_reference || '—'}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`font-medium ${
                              t.status === 'approved'
                                ? 'text-emerald-400'
                                : t.status === 'rejected'
                                  ? 'text-rose-400'
                                  : 'text-amber-300'
                            }`}
                          >
                            {t.status === 'approved'
                              ? 'تم الاعتماد وإضافة الرصيد'
                              : t.status === 'rejected'
                                ? 'مرفوض'
                                : 'بانتظار مراجعة الإدارة'}
                          </span>
                          {t.rejection_reason ? (
                            <p className="mt-1 text-[11px] text-rose-300">{t.rejection_reason}</p>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 font-mono-nums text-[#9A989E]">{t.created_at}</td>
                        <td className="px-4 py-3">
                          {t.proof_image_url ? (
                            <button
                              type="button"
                              onClick={() => setPreviewUrl(t.proof_image_url)}
                              className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1 text-xs text-[#F3F1EF] hover:border-[#C5A46D] cursor-pointer"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              <span>عرض</span>
                            </button>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <>
            {/* Mobile Tap Cards for Transactions */}
            <div className="divide-y divide-white/5 md:hidden">
              {!data?.transactions.length ? (
                <p className="px-4 py-10 text-center text-xs text-[#9A989E]">
                  لا توجد حركات مالية مسجلة على المحفظة بعد.
                </p>
              ) : (
                data.transactions.map((tx) => {
                  const isCredit = tx.amount >= 0;
                  return (
                    <div key={tx.id} className="p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-semibold ${
                            isCredit ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {isCredit ? (
                            <ArrowDownLeft className="h-3.5 w-3.5" />
                          ) : (
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          )}
                          {tx.type === 'topup'
                            ? 'شحن رصيد'
                            : tx.type === 'order_payment'
                              ? 'دفع طلب'
                              : tx.type === 'refund'
                                ? 'استرجاع'
                                : 'تعديل إداري'}
                        </span>
                        <span
                          className={`font-mono-nums text-sm font-bold ${
                            isCredit ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {isCredit ? '+' : '-'}
                          {formatMoney(Math.abs(tx.amount), symbol, dp)}
                        </span>
                      </div>
                      <p className="text-xs text-[#F3F1EF]">{tx.description}</p>
                      <div className="flex items-center justify-between text-[11px] text-[#9A989E]">
                        <span>
                          الرصيد بعد الحركة:{' '}
                          <span className="font-mono-nums text-[#F3F1EF]">
                            {formatMoney(tx.balance_after, symbol, dp)}
                          </span>
                        </span>
                        <span className="font-mono-nums">{tx.created_at}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="border-b border-white/10 bg-white/[0.02] text-[#9A989E]">
                  <tr>
                    <th className="px-4 py-3.5">العملية</th>
                    <th className="px-4 py-3.5">الوصف</th>
                    <th className="px-4 py-3.5">المبلغ</th>
                    <th className="px-4 py-3.5">الرصيد بعد الحركة</th>
                    <th className="px-4 py-3.5">التاريخ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {!data?.transactions.length ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-[#9A989E]">
                        لا توجد حركات مالية مسجلة على المحفظة بعد.
                      </td>
                    </tr>
                  ) : (
                    data.transactions.map((tx) => {
                      const isCredit = tx.amount >= 0;
                      return (
                        <tr key={tx.id} className="hover:bg-white/[0.02]">
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex items-center gap-1 font-medium ${
                                isCredit ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {isCredit ? (
                                <ArrowDownLeft className="h-3.5 w-3.5" />
                              ) : (
                                <ArrowUpRight className="h-3.5 w-3.5" />
                              )}
                              {tx.type === 'topup'
                                ? 'شحن رصيد'
                                : tx.type === 'order_payment'
                                  ? 'دفع طلب'
                                  : tx.type === 'refund'
                                    ? 'استرجاع'
                                    : 'تعديل إداري'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-[#F3F1EF]">{tx.description}</td>
                          <td
                            className={`px-4 py-3 font-mono-nums font-semibold ${
                              isCredit ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {isCredit ? '+' : '-'}
                            {formatMoney(Math.abs(tx.amount), symbol, dp)}
                          </td>
                          <td className="px-4 py-3 font-mono-nums text-[#F3F1EF]">
                            {formatMoney(tx.balance_after, symbol, dp)}
                          </td>
                          <td className="px-4 py-3 font-mono-nums text-[#9A989E]">{tx.created_at}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Proof Preview Modal */}
      {previewUrl ? (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/85 sm:p-4 backdrop-blur-md">
          <div className="animate-sheet-up relative max-w-xl w-full rounded-t-3xl sm:rounded-3xl border border-white/10 bg-[#141417] p-5 pb-safe">
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-white/15 sm:hidden" />
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-semibold text-[#F3F1EF]">صورة إثبات التحويل</span>
              <button
                type="button"
                onClick={() => setPreviewUrl(null)}
                aria-label="إغلاق"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 text-[#9A989E] hover:text-[#F3F1EF] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={previewUrl}
              alt="إثبات التحويل"
              className="max-h-[70vh] w-full rounded-xl object-contain bg-[#0B0B0D]"
            />
          </div>
        </div>
      ) : null}

      {/* Expanded QR Barcode Modal */}
      {qrExpanded ? (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/85 sm:p-4 backdrop-blur-md">
          <div className="animate-sheet-up relative max-w-md w-full rounded-t-3xl sm:rounded-3xl border border-white/10 bg-[#141417] p-6 pb-safe text-center space-y-4">
            <div className="mx-auto mb-1 h-1.5 w-10 rounded-full bg-white/15 sm:hidden" />
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-[#F3F1EF]">باركود شام كاش — {settings.site_name}</span>
              <button
                type="button"
                onClick={() => setQrExpanded(false)}
                aria-label="إغلاق"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 text-[#9A989E] hover:text-[#F3F1EF] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mx-auto inline-block rounded-2xl bg-white p-4">
              <img src={qrUrl} alt="باركود شام كاش" className="h-72 w-72 object-contain" />
            </div>
            <p className="text-xs text-[#9A989E]">
              امسح الرمز عبر تطبيق شام كاش ثم أرفق صورة الإيصال في صفحة المحفظة.
            </p>
          </div>
        </div>
      ) : null}
    </section>
  );
}
