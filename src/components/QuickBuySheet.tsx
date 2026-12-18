import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ShoppingBag,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { apiFetch, formatMoney } from '../lib/api';
import {
  generateClientRequestId,
  parseProductParams,
  parseProductQtyMeta,
} from '../lib/storeUtils';
import type { PaymentMethod, Product, StoreSettings, User } from '../types';
import { SmartImage } from './LuxuryFallbackVisual';

const SHAM_CASH_FALLBACK_QR =
  '/assets/aistudio/7865a78f-d7ac-471d-a204-b1e6ff9527f2_73E11C4F-88F4-49AD-8567-7A2769544D53_8d02b028.jpeg';

interface QuickBuySheetProps {
  product: Product;
  settings: StoreSettings;
  paymentMethods: PaymentMethod[];
  currentUser: User | null;
  cartEnabled: boolean;
  onClose: () => void;
  onOpenFullDetail: (product: Product) => void;
  onAddToCart: (product: Product, quantity: number, customerInputs: Record<string, string>) => void;
  onRequireLogin: () => void;
  onOpenWallet: () => void;
  onOrderComplete: (orderId: number) => void;
  onRefreshSession: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function QuickBuySheet({
  product,
  settings,
  paymentMethods,
  currentUser,
  cartEnabled,
  onClose,
  onOpenFullDetail,
  onAddToCart,
  onRequireLogin,
  onOpenWallet,
  onOrderComplete,
  onRefreshSession,
  onNotify,
}: QuickBuySheetProps) {
  const symbol = settings.currency_symbol || '$';
  const dp = Number(settings.decimal_places || 2);

  const parsedParams = useMemo(() => parseProductParams(product.params_json), [product.params_json]);
  const qtyMeta = useMemo(
    () => parseProductQtyMeta(product.product_type, product.qty_values_json),
    [product.product_type, product.qty_values_json]
  );

  const [quantity, setQuantity] = useState<number>(qtyMeta.defaultQuantity);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [step, setStep] = useState<'form' | 'proof' | 'done'>('form');
  const [paymentChoice, setPaymentChoice] = useState<'wallet' | 'manual'>(
    currentUser && Number(currentUser.wallet_balance) >= product.selling_price * qtyMeta.defaultQuantity
      ? 'wallet'
      : 'manual'
  );
  const [selectedPmId, setSelectedPmId] = useState<number>(paymentMethods[0]?.id || 0);
  const [clientRequestId, setClientRequestId] = useState<string>(() => generateClientRequestId());

  const [createdOrderId, setCreatedOrderId] = useState<number | null>(null);
  const [createdOrderNumber, setCreatedOrderNumber] = useState('');
  const [authoritativeTotal, setAuthoritativeTotal] = useState(0);

  const [transferRef, setTransferRef] = useState('');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreview, setProofPreview] = useState('');
  const [copiedAcc, setCopiedAcc] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setQuantity(qtyMeta.defaultQuantity);
    setInputs({});
    setStep('form');
    setClientRequestId(generateClientRequestId());
    setCreatedOrderId(null);
    setCreatedOrderNumber('');
    setTransferRef('');
    setProofFile(null);
    setProofPreview('');
    setError('');
  }, [product.id, qtyMeta.defaultQuantity]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const selectedPm = paymentMethods.find((p) => p.id === selectedPmId) || paymentMethods[0];
  const safeQty = Number.isFinite(quantity) && quantity > 0 ? quantity : 1;
  const estimatedTotal = product.selling_price * safeQty;
  const walletBalance = Number(currentUser?.wallet_balance ?? 0);
  const hasEnoughBalance = walletBalance >= estimatedTotal;

  function validateForm(): string | null {
    if (!product.is_available) return 'هذا المنتج غير متوفر حالياً.';
    if (qtyMeta.mode === 'quantity') {
      if (!Number.isFinite(quantity) || quantity < qtyMeta.min || quantity > qtyMeta.max) {
        return `الكمية المطلوبة يجب أن تكون بين ${qtyMeta.min} و ${qtyMeta.max}`;
      }
    } else if (qtyMeta.mode === 'specific_package') {
      if (!qtyMeta.options.includes(String(quantity))) {
        return 'يرجى اختيار باقة صالحة من الخيارات';
      }
    }
    for (const p of parsedParams) {
      if (!(inputs[p] || '').trim()) {
        return `يرجى إدخال ${p}`;
      }
    }
    return null;
  }

  async function handleCheckoutSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const err = validateForm();
    if (err) {
      setError(err);
      return;
    }
    if (!currentUser) {
      onRequireLogin();
      return;
    }
    if (paymentChoice === 'wallet') {
      if (!hasEnoughBalance) {
        setError('رصيد المحفظة غير كافٍ لإتمام الشراء');
        return;
      }
    } else if (!selectedPm) {
      setError('لا توجد وسيلة دفع مفعلة');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{
        orders: Array<{ id: number; order_number: string; total_price: number }>;
      }>('/api/orders', {
        method: 'POST',
        headers: { 'Idempotency-Key': clientRequestId },
        body: JSON.stringify({
          client_request_id: clientRequestId,
          pay_with_wallet: paymentChoice === 'wallet',
          payment_method_id: paymentChoice === 'wallet' ? undefined : selectedPm?.id,
          items: [
            {
              product_id: product.id,
              quantity,
              customer_inputs: inputs,
            },
          ],
        }),
      });

      const ord = res.orders[0];
      setCreatedOrderId(ord.id);
      setCreatedOrderNumber(ord.order_number);
      setAuthoritativeTotal(ord.total_price);

      if (paymentChoice === 'wallet') {
        await onRefreshSession();
        setStep('done');
        onNotify('success', `تم تنفيذ الطلب ${ord.order_number} من المحفظة بنجاح`);
      } else {
        setStep('proof');
      }
    } catch (e2) {
      setError(e2 instanceof Error ? e2.message : 'تعذر إنشاء الطلب');
    } finally {
      setSubmitting(false);
    }
  }

  function handleAddCart() {
    setError('');
    const err = validateForm();
    if (err) {
      setError(err);
      return;
    }
    onAddToCart(product, quantity, inputs);
    onNotify('success', `تمت إضافة "${product.name}" إلى السلة`);
    onClose();
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) {
      setError('حجم الصورة يجب ألا يتجاوز 5 ميجابايت');
      return;
    }
    setError('');
    setProofFile(f);
    const reader = new FileReader();
    reader.onload = () => setProofPreview(String(reader.result || ''));
    reader.readAsDataURL(f);
  }

  async function handleSubmitProof(e: React.FormEvent) {
    e.preventDefault();
    if (!createdOrderId) return;
    if (!proofFile) {
      setError('يرجى إرفاق صورة إثبات التحويل');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('proof_image', proofFile);
      fd.append('transfer_reference', transferRef);
      await apiFetch(`/api/orders/${createdOrderId}/payment-proof`, {
        method: 'POST',
        body: fd,
      });
      setStep('done');
      onNotify('success', 'تم إرسال إثبات الدفع للمراجعة بنجاح');
    } catch (e2) {
      setError(e2 instanceof Error ? e2.message : 'تعذر رفع إثبات الدفع');
    } finally {
      setSubmitting(false);
    }
  }

  function copyAccount() {
    if (!selectedPm?.account_number) return;
    navigator.clipboard.writeText(selectedPm.account_number).then(() => {
      setCopiedAcc(true);
      setTimeout(() => setCopiedAcc(false), 1600);
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 sm:p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`شراء سريع: ${product.name}`}
      data-testid="quick-buy-sheet"
    >
      <div className="animate-sheet-up max-h-[92vh] w-full sm:max-w-lg overflow-y-auto rounded-t-2xl sm:rounded-2xl border-t sm:border border-white/[0.1] bg-[#141417] shadow-2xl pb-safe">
        {/* Sheet Header */}
        <div className="sticky top-0 z-10 border-b border-white/[0.08] bg-[#141417]/95 px-4 pt-2 pb-3 backdrop-blur-md">
          <div className="mx-auto mb-2 h-1 w-9 rounded-full bg-white/15 sm:hidden" />
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-10 w-12 shrink-0 overflow-hidden rounded-lg border border-white/[0.08] bg-[#0B0B0D]">
                <SmartImage
                  src={product.image_url}
                  alt={product.name}
                  fallbackTitle={product.name}
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] text-[#C5A46D] truncate">
                  {product.category_name || 'شحن فوري'}
                </p>
                <h2 className="truncate text-sm font-bold text-[#F3F1EF]">{product.name}</h2>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق نافذة الشراء السريع"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] text-[#9A989E] hover:text-[#F3F1EF] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="p-4 space-y-4">
          {error ? (
            <div className="rounded-lg border border-rose-500/30 bg-rose-950/35 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          ) : null}

          {step === 'form' ? (
            <form onSubmit={handleCheckoutSubmit} className="space-y-4">
              {/* Price Row */}
              <div className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-[#0B0B0D] px-3.5 py-2.5 text-xs">
                <div>
                  <span className="text-[#9A989E]">سعر الوحدة: </span>
                  <span dir="ltr" className="font-mono-nums font-semibold text-[#F3F1EF]">
                    {formatMoney(product.selling_price, symbol, dp)}
                  </span>
                </div>
                <div>
                  <span className="text-[#9A989E]">الإجمالي: </span>
                  <span dir="ltr" className="font-mono-nums text-sm font-bold text-[#C5A46D]">
                    {formatMoney(estimatedTotal, symbol, dp)}
                  </span>
                </div>
              </div>

              {/* Quantity / Package */}
              {qtyMeta.mode === 'specific_package' ? (
                <div>
                  <label className="mb-1.5 block text-[11px] font-semibold text-[#9A989E]">
                    اختر الفئة / الكمية
                  </label>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                    {qtyMeta.options.map((opt) => {
                      const active = String(quantity) === opt;
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setQuantity(Number(opt))}
                          className={`rounded-lg border px-2.5 py-2 font-mono-nums text-xs font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'border-[#C5A46D] bg-[#35101B]/65 text-[#F3F1EF]'
                              : 'border-white/[0.08] bg-[#0B0B0D] text-[#9A989E]'
                          }`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : qtyMeta.mode === 'quantity' ? (
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[#9A989E]">
                    الكمية ({qtyMeta.min} – {qtyMeta.max})
                  </label>
                  <input
                    type="number"
                    min={qtyMeta.min}
                    max={qtyMeta.max}
                    value={quantity}
                    onChange={(e) => setQuantity(Number(e.target.value))}
                    className="w-full rounded-lg border border-white/[0.1] bg-[#0B0B0D] px-3 py-2 font-mono-nums text-sm text-[#F3F1EF] outline-none focus:border-[#C5A46D]"
                  />
                </div>
              ) : null}

              {/* Customer Inputs */}
              {parsedParams.map((field) => (
                <div key={field}>
                  <label className="mb-1 block text-[11px] font-semibold text-[#9A989E]">
                    {field}
                  </label>
                  <input
                    type="text"
                    value={inputs[field] || ''}
                    onChange={(e) => setInputs((prev) => ({ ...prev, [field]: e.target.value }))}
                    placeholder={`أدخل ${field}`}
                    className="w-full rounded-lg border border-white/[0.1] bg-[#0B0B0D] px-3 py-2 text-xs sm:text-sm text-[#F3F1EF] placeholder:text-[#9A989E]/50 outline-none focus:border-[#C5A46D]"
                  />
                </div>
              ))}

              {/* Payment Choice */}
              <div className="space-y-2">
                <label className="block text-[11px] font-semibold text-[#9A989E]">
                  طريقة الدفع
                </label>
                <div className="grid gap-2 sm:grid-cols-2">
                  {currentUser ? (
                    <button
                      type="button"
                      onClick={() => setPaymentChoice('wallet')}
                      className={`flex items-center justify-between rounded-xl border p-3 text-right cursor-pointer ${
                        paymentChoice === 'wallet'
                          ? 'border-[#C5A46D]/60 bg-[#35101B]/45 text-[#F3F1EF]'
                          : 'border-white/[0.08] bg-[#0B0B0D] text-[#9A989E]'
                      }`}
                    >
                      <div>
                        <p className="flex items-center gap-1.5 text-xs font-bold text-[#F3F1EF]">
                          <Wallet className="h-3.5 w-3.5 text-[#C5A46D]" />
                          <span>المحفظة</span>
                        </p>
                        <p
                          dir="ltr"
                          className={`mt-0.5 text-right font-mono-nums text-[11px] ${
                            hasEnoughBalance ? 'text-emerald-400' : 'text-amber-300'
                          }`}
                        >
                          {formatMoney(walletBalance, symbol, dp)}
                        </p>
                      </div>
                      {paymentChoice === 'wallet' ? (
                        <CheckCircle2 className="h-4 w-4 text-[#C5A46D]" />
                      ) : null}
                    </button>
                  ) : null}

                  {paymentMethods.map((pm) => {
                    const active = paymentChoice === 'manual' && selectedPm?.id === pm.id;
                    return (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => {
                          setPaymentChoice('manual');
                          setSelectedPmId(pm.id);
                        }}
                        className={`flex items-center justify-between rounded-xl border p-3 text-right cursor-pointer ${
                          active
                            ? 'border-[#C5A46D]/60 bg-[#35101B]/45 text-[#F3F1EF]'
                            : 'border-white/[0.08] bg-[#0B0B0D] text-[#9A989E]'
                        }`}
                      >
                        <div>
                          <p className="text-xs font-bold text-[#F3F1EF]">{pm.name}</p>
                          <p className="mt-0.5 text-[10px] text-[#9A989E]">تحويل وإرفاق إيصال</p>
                        </div>
                        {active ? <CheckCircle2 className="h-4 w-4 text-[#C5A46D]" /> : null}
                      </button>
                    );
                  })}
                </div>

                {paymentChoice === 'wallet' && currentUser && !hasEnoughBalance ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-950/20 px-3 py-2 text-[11px] text-amber-200">
                    <span>رصيد المحفظة غير كافٍ</span>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenWallet();
                      }}
                      className="rounded-md luxury-burgundy px-2.5 py-1 text-[11px] font-semibold text-[#F3F1EF] cursor-pointer"
                    >
                      شحن المحفظة
                    </button>
                  </div>
                ) : null}
              </div>

              {/* Submit + Cart + Detail */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={
                    submitting ||
                    !product.is_available ||
                    (paymentChoice === 'wallet' && !hasEnoughBalance)
                  }
                  className="flex-1 min-h-[40px] rounded-xl luxury-burgundy px-4 py-2 text-xs font-semibold text-[#F3F1EF] disabled:opacity-45 cursor-pointer"
                >
                  {submitting
                    ? 'جارٍ التنفيذ...'
                    : !currentUser
                      ? 'سجّل الدخول لإتمام الشراء'
                      : paymentChoice === 'wallet'
                        ? 'شراء فوري من المحفظة'
                        : 'متابعة للدفع'}
                </button>

                {cartEnabled ? (
                  <button
                    type="button"
                    disabled={!product.is_available}
                    onClick={handleAddCart}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#0B0B0D] px-3.5 py-2 text-xs font-semibold text-[#F3F1EF] hover:border-[#C5A46D]/45 disabled:opacity-45 cursor-pointer"
                  >
                    <ShoppingBag className="h-3.5 w-3.5 text-[#C5A46D]" />
                    <span>للسلة</span>
                  </button>
                ) : null}
              </div>

              <div className="text-center">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenFullDetail(product);
                  }}
                  className="text-[11px] text-[#9A989E] hover:text-[#C5A46D] cursor-pointer"
                >
                  عرض صفحة المنتج الكاملة
                </button>
              </div>
            </form>
          ) : step === 'proof' ? (
            <form onSubmit={handleSubmitProof} className="space-y-4">
              <div className="rounded-xl border border-[#C5A46D]/30 bg-[#0B0B0D] p-3.5 space-y-3">
                <div className="flex items-center justify-between border-b border-white/[0.06] pb-2.5">
                  <div>
                    <p className="text-[11px] text-[#9A989E]">المبلغ المطلوب</p>
                    <p dir="ltr" className="font-mono-nums text-lg font-bold text-[#C5A46D]">
                      {formatMoney(authoritativeTotal, symbol, dp)}
                    </p>
                  </div>
                  <div className="text-left">
                    <p className="text-[11px] text-[#9A989E]">رقم الطلب</p>
                    <p dir="ltr" className="font-mono-nums text-xs font-semibold text-[#F3F1EF]">
                      {createdOrderNumber}
                    </p>
                  </div>
                </div>

                {selectedPm ? (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1 text-xs">
                      <p className="font-semibold text-[#F3F1EF]">{selectedPm.account_holder}</p>
                      <div className="flex items-center gap-1.5">
                        <code dir="ltr" className="rounded bg-[#141417] px-2 py-1 font-mono-nums text-xs text-[#F3F1EF]">
                          {selectedPm.account_number}
                        </code>
                        <button
                          type="button"
                          onClick={copyAccount}
                          className="inline-flex items-center gap-1 rounded border border-white/10 bg-[#141417] px-2 py-1 text-[11px] text-[#F3F1EF] cursor-pointer"
                        >
                          {copiedAcc ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3 text-[#C5A46D]" />}
                          <span>{copiedAcc ? 'تم' : 'نسخ'}</span>
                        </button>
                      </div>
                    </div>
                    {selectedPm.qr_image_url || selectedPm.code === 'sham_cash' ? (
                      <div className="rounded-lg bg-white p-1.5">
                        <img
                          src={selectedPm.qr_image_url || SHAM_CASH_FALLBACK_QR}
                          alt="باركود شام كاش"
                          referrerPolicy="no-referrer"
                          className="h-20 w-20 object-contain"
                        />
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#9A989E]">
                  رقم العملية (اختياري)
                </label>
                <input
                  type="text"
                  value={transferRef}
                  onChange={(e) => setTransferRef(e.target.value)}
                  placeholder="أدخل مرجع التحويل"
                  className="w-full rounded-lg border border-white/[0.1] bg-[#0B0B0D] px-3 py-2 font-mono-nums text-xs text-[#F3F1EF] outline-none focus:border-[#C5A46D]"
                />
              </div>

              <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-white/20 bg-[#0B0B0D] p-4 text-center hover:border-[#C5A46D]">
                {proofPreview ? (
                  <img src={proofPreview} alt="معاينة الإيصال" className="max-h-36 rounded-lg object-contain" />
                ) : (
                  <>
                    <Upload className="h-5 w-5 text-[#C5A46D]" />
                    <span className="mt-1.5 text-xs font-medium text-[#F3F1EF]">إرفاق صورة الإيصال</span>
                  </>
                )}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="min-h-[40px] w-full rounded-xl luxury-burgundy py-2.5 text-xs font-semibold text-[#F3F1EF] disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'جارٍ الإرسال...' : 'إرسال إثبات الدفع'}
              </button>
            </form>
          ) : (
            <div className="py-4 text-center space-y-3.5">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-500/35 bg-emerald-500/10 text-emerald-400">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-[#F3F1EF]">تم استلام الطلب بنجاح</h3>
                <p className="text-xs text-[#9A989E]">
                  رقم الطلب: <span dir="ltr" className="font-mono-nums font-bold text-[#C5A46D]">{createdOrderNumber}</span>
                </p>
              </div>
              <div className="flex items-center justify-center gap-2 pt-1">
                {createdOrderId ? (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOrderComplete(createdOrderId);
                    }}
                    className="min-h-[38px] rounded-xl luxury-burgundy px-4 py-2 text-xs font-semibold text-[#F3F1EF] cursor-pointer"
                  >
                    عرض في طلباتي
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[38px] rounded-xl border border-white/[0.1] bg-[#0B0B0D] px-4 py-2 text-xs font-semibold text-[#F3F1EF] cursor-pointer"
                >
                  متابعة التسوق
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
