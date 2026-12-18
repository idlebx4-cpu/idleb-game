import { useMemo, useState } from 'react';
import { X, Upload, Copy, Check, ShoppingBag, ShieldAlert, Wallet } from 'lucide-react';
import { apiFetch, formatMoney } from '../lib/api';
import type { PaymentMethod, Product, StoreSettings, User } from '../types';
import { SmartImage } from './LuxuryFallbackVisual';

const SHAM_CASH_FALLBACK_QR =
  '/assets/aistudio/7865a78f-d7ac-471d-a204-b1e6ff9527f2_73E11C4F-88F4-49AD-8567-7A2769544D53_8d02b028.jpeg';

interface ProductCheckoutModalProps {
  product: Product;
  settings: StoreSettings;
  paymentMethods: PaymentMethod[];
  currentUser: User | null;
  cartEnabled: boolean;
  onClose: () => void;
  onAddToCart: (product: Product, quantity: number, customerInputs: Record<string, string>) => void;
  onRequireLogin: () => void;
  onOpenWallet: () => void;
  onOrderCompleted: (orderId: number) => void;
}

export function ProductCheckoutModal({
  product,
  settings,
  paymentMethods,
  currentUser,
  cartEnabled,
  onClose,
  onAddToCart,
  onRequireLogin,
  onOpenWallet,
  onOrderCompleted,
}: ProductCheckoutModalProps) {
  const dp = Number(settings.decimal_places || 2);
  const symbol = settings.currency_symbol || '$';

  const parsedParams = useMemo<string[]>(() => {
    try {
      const arr = JSON.parse(product.params_json || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }, [product.params_json]);

  const qtyMeta = useMemo(() => {
    if (!product.qty_values_json) {
      return { mode: 'package' as const, fixed: 1 };
    }
    try {
      const parsed = JSON.parse(product.qty_values_json);
      if (Array.isArray(parsed)) {
        return { mode: 'specific_package' as const, options: parsed.map(String) };
      }
      if (parsed && typeof parsed === 'object') {
        return {
          mode: 'quantity' as const,
          min: Number(parsed.min || 1),
          max: Number(parsed.max || 10000),
        };
      }
    } catch {
      // fallback
    }
    return { mode: 'package' as const, fixed: 1 };
  }, [product.qty_values_json]);

  const initialQty =
    qtyMeta.mode === 'package'
      ? 1
      : qtyMeta.mode === 'specific_package'
        ? Number(qtyMeta.options[0] || 1)
        : qtyMeta.min;

  const [quantity, setQuantity] = useState<number>(initialQty);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [step, setStep] = useState<'configure' | 'pay'>('configure');

  const [paymentChoice, setPaymentChoice] = useState<'manual' | 'wallet'>('manual');
  const [selectedPmId, setSelectedPmId] = useState<number>(paymentMethods[0]?.id || 0);
  const [createdOrderId, setCreatedOrderId] = useState<number | null>(null);
  const [createdOrderNumber, setCreatedOrderNumber] = useState<string>('');
  const [authoritativeTotal, setAuthoritativeTotal] = useState<number>(0);

  const [transferRef, setTransferRef] = useState('');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreview, setProofPreview] = useState<string>('');
  const [copiedAcc, setCopiedAcc] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const selectedPm = paymentMethods.find((p) => p.id === selectedPmId) || paymentMethods[0];
  const estimatedTotal = product.selling_price * (Number.isFinite(quantity) ? quantity : 1);
  const walletBalance = Number(currentUser?.wallet_balance ?? 0);
  const hasEnoughBalance = walletBalance >= estimatedTotal;

  function validateInputs(): string | null {
    if (qtyMeta.mode === 'quantity') {
      if (!Number.isFinite(quantity) || quantity < qtyMeta.min || quantity > qtyMeta.max) {
        return `يجب أن تكون الكمية بين ${qtyMeta.min} و ${qtyMeta.max}`;
      }
    } else if (qtyMeta.mode === 'specific_package') {
      if (!qtyMeta.options.includes(String(quantity))) {
        return 'يرجى اختيار باقة صالحة من الخيارات المتاحة';
      }
    }
    for (const paramName of parsedParams) {
      if (!(inputs[paramName] || '').trim()) {
        return `يرجى إدخال ${paramName}`;
      }
    }
    return null;
  }

  async function handleProceedToPay() {
    setError('');
    const err = validateInputs();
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
        setError('رصيد محفظتك غير كافٍ. يمكنك شحن الرصيد عبر شام كاش أولاً.');
        return;
      }
    } else if (!selectedPm) {
      setError('لا توجد طريقة دفع متاحة حالياً');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{
        orders: Array<{ id: number; order_number: string; total_price: number }>;
        paid_with_wallet?: boolean;
      }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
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
      if (paymentChoice === 'wallet') {
        onOrderCompleted(ord.id);
        return;
      }
      setCreatedOrderId(ord.id);
      setCreatedOrderNumber(ord.order_number);
      setAuthoritativeTotal(ord.total_price);
      setStep('pay');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر إنشاء الطلب');
    } finally {
      setSubmitting(false);
    }
  }

  function handleAddCart() {
    setError('');
    const err = validateInputs();
    if (err) {
      setError(err);
      return;
    }
    onAddToCart(product, quantity, inputs);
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
      setError('يرجى رفع صورة إثبات التحويل للمراجعة');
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

      onOrderCompleted(createdOrderId);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'فشل رفع إثبات الدفع');
    } finally {
      setSubmitting(false);
    }
  }

  function copyAccountNumber() {
    if (!selectedPm?.account_number) return;
    navigator.clipboard.writeText(selectedPm.account_number).then(() => {
      setCopiedAcc(true);
      setTimeout(() => setCopiedAcc(false), 1800);
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 sm:p-4 backdrop-blur-md">
      <div className="animate-sheet-up relative max-h-[92vh] w-full sm:max-w-2xl overflow-y-auto rounded-t-3xl sm:rounded-3xl border-t sm:border border-white/[0.09] bg-[#141417] shadow-2xl pb-safe">
        <div className="sticky top-0 z-10 border-b border-white/[0.08] bg-[#141417]/95 px-5 sm:px-6 pt-2.5 pb-4 sm:py-4 backdrop-blur-md">
          <div className="mx-auto mb-2.5 h-1.5 w-10 rounded-full bg-white/15 sm:hidden" />
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="truncate text-base sm:text-lg font-bold text-[#F3F1EF]">
                {step === 'configure' ? product.name : `إتمام الدفع — طلب ${createdOrderNumber}`}
              </h2>
              <p className="text-xs text-[#9A989E]">
                {step === 'configure'
                  ? product.category_name || 'منتج رقمي'
                  : 'الدفع اليدوي الآمن عبر شام كاش'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق النافذة"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] text-[#9A989E] hover:border-[#C5A46D]/40 hover:text-[#F3F1EF] transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="p-5 sm:p-6">
          {error ? (
            <div className="mb-5 rounded-xl border border-rose-500/30 bg-rose-950/30 px-4 py-3 text-sm text-rose-200">
              {error}
            </div>
          ) : null}

          {step === 'configure' ? (
            <div className="grid gap-6 md:grid-cols-5">
              <div className="md:col-span-2">
                <div className="overflow-hidden rounded-xl border border-white/10 aspect-[4/3] bg-[#0B0B0D]">
                  <SmartImage src={product.image_url} alt={product.name} fallbackTitle={product.name} />
                </div>
                <div className="mt-4 space-y-2 border-t border-white/10 pt-4">
                  <div className="flex items-center justify-between text-xs text-[#9A989E]">
                    <span>سعر الوحدة</span>
                    <span className="font-mono-nums font-semibold text-[#F3F1EF]">
                      {formatMoney(product.selling_price, symbol, dp)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-sm font-semibold text-[#F3F1EF]">
                    <span>الإجمالي المستحق</span>
                    <span className="font-mono-nums text-lg text-[#F3F1EF]">
                      {formatMoney(estimatedTotal, symbol, dp)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="md:col-span-3 space-y-5">
                {product.description ? (
                  <p className="text-sm leading-relaxed text-[#9A989E]">{product.description}</p>
                ) : null}

                {/* Quantity controls based on product_type */}
                {qtyMeta.mode === 'package' ? (
                  <div className="rounded-xl border border-white/10 bg-[#0B0B0D] px-4 py-3 text-xs text-[#9A989E]">
                    نوع الباقة: <span className="font-semibold text-[#F3F1EF]">باقة ثابتة (الكمية: 1)</span>
                  </div>
                ) : qtyMeta.mode === 'specific_package' ? (
                  <div>
                    <label className="mb-2 block text-xs font-medium text-[#9A989E]">اختر الكمية / الباقة المتاحة</label>
                    <div className="grid grid-cols-3 gap-2">
                      {qtyMeta.options.map((opt) => {
                        const active = String(quantity) === opt;
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => setQuantity(Number(opt))}
                            className={`rounded-xl border px-3 py-2.5 text-sm font-mono-nums font-semibold transition-colors cursor-pointer ${
                              active
                                ? 'border-[#C5A46D] bg-[#35101B]/50 text-[#F3F1EF]'
                                : 'border-white/10 bg-[#0B0B0D] text-[#9A989E] hover:border-white/25'
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#9A989E]">
                      الكمية المطلوبة (الحد الأدنى {qtyMeta.min} — الحد الأقصى {qtyMeta.max})
                    </label>
                    <input
                      type="number"
                      min={qtyMeta.min}
                      max={qtyMeta.max}
                      value={quantity}
                      onChange={(e) => setQuantity(Number(e.target.value))}
                      className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-4 py-3 text-sm font-mono-nums text-[#F3F1EF] focus:border-[#C5A46D] focus:outline-none"
                    />
                  </div>
                )}

                {/* Dynamic params */}
                {parsedParams.map((field) => (
                  <div key={field}>
                    <label className="mb-1.5 block text-xs font-medium text-[#9A989E]">{field}</label>
                    <input
                      type="text"
                      value={inputs[field] || ''}
                      onChange={(e) => setInputs((prev) => ({ ...prev, [field]: e.target.value }))}
                      placeholder={`أدخل ${field}`}
                      className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-4 py-3 text-sm text-[#F3F1EF] placeholder:text-[#9A989E]/50 focus:border-[#C5A46D] focus:outline-none"
                    />
                  </div>
                ))}

                {/* Payment Method selector */}
                <div>
                  <label className="mb-2 block text-xs font-medium text-[#9A989E]">طريقة الدفع</label>
                  <div className="space-y-2">
                    {currentUser ? (
                      <button
                        type="button"
                        onClick={() => setPaymentChoice('wallet')}
                        className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-right transition-colors cursor-pointer ${
                          paymentChoice === 'wallet'
                            ? 'border-[#C5A46D] bg-[#35101B]/30 text-[#F3F1EF]'
                            : 'border-white/10 bg-[#0B0B0D] text-[#9A989E]'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2 text-sm font-semibold">
                          <Wallet className="h-4 w-4 text-[#C5A46D]" />
                          <span>الدفع من رصيد المحفظة</span>
                        </span>
                        <span className={`text-xs font-mono-nums ${hasEnoughBalance ? 'text-emerald-400' : 'text-amber-300'}`}>
                          الرصيد: {formatMoney(walletBalance, symbol, dp)}
                        </span>
                      </button>
                    ) : null}

                    {paymentMethods.map((pm) => (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => {
                          setPaymentChoice('manual');
                          setSelectedPmId(pm.id);
                        }}
                        className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-right transition-colors cursor-pointer ${
                          paymentChoice === 'manual' && selectedPm?.id === pm.id
                            ? 'border-[#C5A46D] bg-[#35101B]/30 text-[#F3F1EF]'
                            : 'border-white/10 bg-[#0B0B0D] text-[#9A989E]'
                        }`}
                      >
                        <span className="text-sm font-semibold">{pm.name}</span>
                        <span className="text-xs text-[#9A989E]">تحويل يدوي موثق</span>
                      </button>
                    ))}
                  </div>

                  {paymentChoice === 'wallet' && currentUser && !hasEnoughBalance ? (
                    <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-950/20 px-3.5 py-2.5 text-xs text-amber-200">
                      <span>رصيدك الحالي غير كافٍ لإتمام هذا الطلب.</span>
                      <button
                        type="button"
                        onClick={onOpenWallet}
                        className="rounded-lg bg-[#571729] px-3 py-1.5 text-[11px] font-semibold text-[#F3F1EF] hover:bg-[#571729] cursor-pointer whitespace-nowrap"
                      >
                        شحن الرصيد عبر شام كاش
                      </button>
                    </div>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    disabled={
                      submitting ||
                      !product.is_available ||
                      (paymentChoice === 'wallet' && !hasEnoughBalance)
                    }
                    onClick={handleProceedToPay}
                    className="flex-1 rounded-xl burgundy-gradient px-5 py-3.5 text-sm font-semibold text-[#F3F1EF] hover:opacity-95 disabled:opacity-50 transition-opacity cursor-pointer whitespace-nowrap"
                  >
                    {submitting
                      ? 'جارٍ تنفيذ الطلب...'
                      : !currentUser
                        ? 'سجّل الدخول لإتمام الشراء'
                        : paymentChoice === 'wallet'
                          ? 'دفع فوري من رصيد المحفظة'
                          : 'تأكيد الطلب والانتقال للدفع'}
                  </button>

                  {cartEnabled ? (
                    <button
                      type="button"
                      disabled={!product.is_available}
                      onClick={handleAddCart}
                      className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#0B0B0D] px-4 py-3.5 text-sm font-medium text-[#F3F1EF] hover:border-[#C5A46D] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <ShoppingBag className="h-4 w-4" />
                      <span>أضف للسلة</span>
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmitProof} className="space-y-6">
              <div className="rounded-xl border border-[#C5A46D]/40 bg-[#35101B]/15 p-5">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
                  <div>
                    <p className="text-xs text-[#9A989E]">المبلغ المطلوب تحويله</p>
                    <p className="mt-1 text-2xl font-bold font-mono-nums text-[#F3F1EF]">
                      {formatMoney(authoritativeTotal, symbol, dp)}
                    </p>
                  </div>
                  <div className="text-left">
                    <p className="text-xs text-[#9A989E]">رقم الطلب</p>
                    <p className="mt-1 text-sm font-mono-nums font-semibold text-[#F3F1EF]">
                      {createdOrderNumber}
                    </p>
                  </div>
                </div>

                {selectedPm ? (
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2.5">
                      <div>
                        <p className="text-xs text-[#9A989E]">وسيلة الدفع</p>
                        <p className="text-sm font-semibold text-[#F3F1EF]">{selectedPm.name}</p>
                      </div>
                      <div>
                        <p className="text-xs text-[#9A989E]">اسم صاحب الحساب</p>
                        <p className="text-sm font-semibold text-[#F3F1EF]">{selectedPm.account_holder}</p>
                      </div>
                      <div>
                        <p className="text-xs text-[#9A989E]">رقم الحساب / المحفظة</p>
                        <div className="mt-1 flex items-center gap-2">
                          <code
                            dir="ltr"
                            className="rounded-lg border border-white/10 bg-[#0B0B0D] px-3 py-1.5 text-sm font-mono-nums text-[#F3F1EF]"
                          >
                            {selectedPm.account_number}
                          </code>
                          <button
                            type="button"
                            onClick={copyAccountNumber}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#0B0B0D] px-2.5 py-1.5 text-xs text-[#F3F1EF] hover:border-[#C5A46D] cursor-pointer"
                          >
                            {copiedAcc ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                            <span>{copiedAcc ? 'تم النسخ' : 'نسخ'}</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    {selectedPm.qr_image_url || selectedPm.code === 'sham_cash' ? (
                      <div className="flex flex-col items-center justify-center rounded-xl border border-white/10 bg-[#0B0B0D] p-3">
                        <div className="rounded-xl bg-white p-2">
                          <img
                            src={selectedPm.qr_image_url || SHAM_CASH_FALLBACK_QR}
                            alt="رمز QR للتحويل"
                            referrerPolicy="no-referrer"
                            className="h-32 w-32 object-contain"
                          />
                        </div>
                        <span className="mt-2 text-xs text-[#9A989E]">امسح رمز شام كاش</span>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {selectedPm?.instructions ? (
                  <p className="mt-4 border-t border-white/10 pt-3 text-xs leading-relaxed text-[#9A989E]">
                    {selectedPm.instructions}
                  </p>
                ) : null}
              </div>

              <div className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#9A989E]">
                    رقم العملية / مرجع التحويل (اختياري)
                  </label>
                  <input
                    type="text"
                    value={transferRef}
                    onChange={(e) => setTransferRef(e.target.value)}
                    placeholder="أدخل رقم إشعار التحويل إن وجد"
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
                        alt="معاينة إثبات الدفع"
                        className="max-h-48 rounded-lg object-contain"
                      />
                    ) : (
                      <>
                        <Upload className="h-7 w-7 text-[#C5A46D]" />
                        <span className="mt-2 text-sm font-medium text-[#F3F1EF]">اضغط لرفع صورة الإيصال</span>
                        <span className="mt-1 text-xs text-[#9A989E]">سيتم مراجعة الإيصال من الإدارة قبل بدء الشحن</span>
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
              </div>

              <div className="flex items-start gap-2.5 rounded-xl border border-white/10 bg-[#0B0B0D] px-4 py-3 text-xs text-[#9A989E]">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#C5A46D]" />
                <span>
                  لا يتم تأكيد الدفع أو تنفيذ عملية الشحن إلا بعد مراجعة صورة الإيصال والموافقة عليها من إدارة المتجر.
                </span>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl burgundy-gradient py-3.5 text-sm font-semibold text-[#F3F1EF] hover:opacity-95 disabled:opacity-50 transition-opacity cursor-pointer"
              >
                {submitting ? 'جارٍ رفع الإثبات...' : 'إرسال إثبات الدفع للمراجعة'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
