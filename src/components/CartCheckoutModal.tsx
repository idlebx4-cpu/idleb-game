import { useState } from 'react';
import { X, Upload, Copy, Check, ShieldAlert, CheckCircle2, Wallet } from 'lucide-react';
import { apiFetch, formatMoney } from '../lib/api';
import { generateClientRequestId } from '../lib/storeUtils';
import type { CartItem, PaymentMethod, StoreSettings, User } from '../types';

const SHAM_CASH_FALLBACK_QR =
  '/assets/aistudio/7865a78f-d7ac-471d-a204-b1e6ff9527f2_73E11C4F-88F4-49AD-8567-7A2769544D53_8d02b028.jpeg';

interface CartCheckoutModalProps {
  items: CartItem[];
  settings: StoreSettings;
  paymentMethods: PaymentMethod[];
  currentUser: User | null;
  onClose: () => void;
  onRequireLogin: () => void;
  onOpenWallet: () => void;
  onCheckoutSuccess: (createdOrderId: number) => void;
}

export function CartCheckoutModal({
  items,
  settings,
  paymentMethods,
  currentUser,
  onClose,
  onRequireLogin,
  onOpenWallet,
  onCheckoutSuccess,
}: CartCheckoutModalProps) {
  const symbol = settings.currency_symbol || '$';
  const dp = Number(settings.decimal_places || 2);

  const [paymentChoice, setPaymentChoice] = useState<'manual' | 'wallet'>('manual');
  const [selectedPmId, setSelectedPmId] = useState<number>(paymentMethods[0]?.id || 0);
  const [transferRef, setTransferRef] = useState('');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreview, setProofPreview] = useState('');
  const [copiedAcc, setCopiedAcc] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [clientRequestId] = useState<string>(() => generateClientRequestId());

  const selectedPm = paymentMethods.find((p) => p.id === selectedPmId) || paymentMethods[0];
  const totalAmount = items.reduce(
    (sum, item) => sum + item.product.selling_price * item.quantity,
    0
  );
  const walletBalance = Number(currentUser?.wallet_balance ?? 0);
  const hasEnoughBalance = walletBalance >= totalAmount;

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

  function copyAccount() {
    if (!selectedPm?.account_number) return;
    navigator.clipboard.writeText(selectedPm.account_number).then(() => {
      setCopiedAcc(true);
      setTimeout(() => setCopiedAcc(false), 1800);
    });
  }

  async function handleSubmitCheckout(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    if (!currentUser) {
      onRequireLogin();
      return;
    }

    if (paymentChoice === 'wallet') {
      if (!hasEnoughBalance) {
        setError('رصيد محفظتك غير كافٍ لإتمام الطلب. اشحن الرصيد عبر شام كاش أولاً.');
        return;
      }
      setSubmitting(true);
      try {
        const orderRes = await apiFetch<{
          orders: Array<{ id: number; order_number: string; total_price: number }>;
        }>('/api/orders', {
          method: 'POST',
          headers: { 'Idempotency-Key': clientRequestId },
          body: JSON.stringify({
            client_request_id: clientRequestId,
            pay_with_wallet: true,
            items: items.map((it) => ({
              product_id: it.product.id,
              quantity: it.quantity,
              customer_inputs: it.customerInputs,
            })),
          }),
        });
        onCheckoutSuccess(orderRes.orders[0]?.id);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'تعذر إتمام الدفع من المحفظة');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!selectedPm) {
      setError('يرجى اختيار وسيلة الدفع');
      return;
    }
    if (!proofFile) {
      setError('يرجى إرفاق صورة إثبات التحويل الرقمي عبر شام كاش لإتمام الطلب');
      return;
    }

    setSubmitting(true);
    try {
      const orderRes = await apiFetch<{
        orders: Array<{ id: number; order_number: string; total_price: number }>;
      }>('/api/orders', {
        method: 'POST',
        headers: { 'Idempotency-Key': clientRequestId },
        body: JSON.stringify({
          client_request_id: clientRequestId,
          payment_method_id: selectedPm.id,
          items: items.map((it) => ({
            product_id: it.product.id,
            quantity: it.quantity,
            customer_inputs: it.customerInputs,
          })),
        }),
      });

      for (const ord of orderRes.orders) {
        const fd = new FormData();
        fd.append('proof_image', proofFile);
        fd.append('transfer_reference', transferRef);
        await apiFetch(`/api/orders/${ord.id}/payment-proof`, {
          method: 'POST',
          body: fd,
        });
      }

      onCheckoutSuccess(orderRes.orders[0]?.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إرسال الطلب وإثبات الدفع');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 sm:p-4 backdrop-blur-md">
      <div className="animate-sheet-up max-h-[92vh] w-full sm:max-w-3xl overflow-y-auto rounded-t-3xl sm:rounded-3xl border-t sm:border border-white/[0.09] bg-[#141417] shadow-2xl pb-safe">
        <div className="sticky top-0 z-10 border-b border-white/[0.08] bg-[#141417]/95 px-5 sm:px-6 pt-2.5 pb-4 sm:py-4 backdrop-blur-md">
          <div className="mx-auto mb-2.5 h-1.5 w-10 rounded-full bg-white/15 sm:hidden" />
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="truncate text-base sm:text-lg font-bold text-[#F3F1EF]">إتمام الطلب</h2>
              <p className="text-xs text-[#9A989E]">
                ادفع من محفظتك فوراً أو عبر شام كاش مع إرفاق الإيصال
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] text-[#9A989E] hover:border-[#C5A46D]/40 hover:text-[#F3F1EF] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmitCheckout} className="p-5 sm:p-6 space-y-6">
          {error ? (
            <div className="rounded-xl border border-rose-500/30 bg-rose-950/30 px-4 py-3 text-sm text-rose-200">
              {error}
            </div>
          ) : null}

          {/* Order Summary */}
          <div className="rounded-xl border border-white/10 bg-[#0B0B0D] p-4 space-y-3">
            <p className="text-xs font-semibold text-[#9A989E]">ملخص المنتجات ({items.length})</p>
            <div className="divide-y divide-white/5">
              {items.map((it) => (
                <div key={it.cartId} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <p className="font-semibold text-[#F3F1EF]">{it.product.name}</p>
                    <p className="text-[#9A989E]">
                      الكمية: <span className="font-mono-nums">{it.quantity}</span>
                      {' · '}
                      {Object.entries(it.customerInputs)
                        .map(([k, v]) => `${k}: ${v}`)
                        .join(' / ')}
                    </p>
                  </div>
                  <span className="font-mono-nums font-semibold text-[#F3F1EF]">
                    {formatMoney(it.product.selling_price * it.quantity, symbol, dp)}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between border-t border-white/10 pt-3">
              <span className="text-sm font-semibold text-[#F3F1EF]">المبلغ الإجمالي المستحق</span>
              <span className="text-xl font-bold font-mono-nums text-[#F3F1EF]">
                {formatMoney(totalAmount, symbol, dp)}
              </span>
            </div>
          </div>

          {/* Payment Method Selection */}
          <div>
            <label className="mb-2 block text-xs font-semibold text-[#9A989E]">
              اختيار وسيلة الدفع
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              {currentUser ? (
                <button
                  type="button"
                  onClick={() => setPaymentChoice('wallet')}
                  className={`flex items-center justify-between rounded-xl border p-4 text-right transition-colors cursor-pointer ${
                    paymentChoice === 'wallet'
                      ? 'border-[#C5A46D] bg-[#35101B]/30 text-[#F3F1EF]'
                      : 'border-white/10 bg-[#0B0B0D] text-[#9A989E] hover:border-white/25'
                  }`}
                >
                  <div>
                    <p className="text-sm font-bold text-[#F3F1EF] flex items-center gap-1.5">
                      <Wallet className="h-4 w-4 text-[#C5A46D]" />
                      <span>رصيد المحفظة</span>
                    </p>
                    <p className={`mt-0.5 text-[11px] font-mono-nums ${hasEnoughBalance ? 'text-emerald-400' : 'text-amber-300'}`}>
                      المتاح: {formatMoney(walletBalance, symbol, dp)}
                    </p>
                  </div>
                  {paymentChoice === 'wallet' ? <CheckCircle2 className="h-4 w-4 text-[#C5A46D]" /> : null}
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
                    className={`flex items-center justify-between rounded-xl border p-4 text-right transition-colors cursor-pointer ${
                      active
                        ? 'border-[#C5A46D] bg-[#35101B]/30 text-[#F3F1EF]'
                        : 'border-white/10 bg-[#0B0B0D] text-[#9A989E] hover:border-white/25'
                    }`}
                  >
                    <div>
                      <p className="text-sm font-bold text-[#F3F1EF]">{pm.name}</p>
                      <p className="mt-0.5 text-[11px] text-[#9A989E]">تحويل يدوي موثق</p>
                    </div>
                    {active ? <CheckCircle2 className="h-4 w-4 text-[#C5A46D]" /> : null}
                  </button>
                );
              })}
            </div>
          </div>

          {paymentChoice === 'wallet' ? (
            <div className="rounded-xl border border-[#C5A46D]/40 bg-[#35101B]/15 p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-[#F3F1EF]">الدفع المباشر من رصيد محفظتك</p>
                  <p className="mt-1 text-xs text-[#9A989E]">
                    سيتم خصم المبلغ وتأكيد الطلب فوراً دون الحاجة لانتظار مراجعة الإيصال.
                  </p>
                </div>
                {!hasEnoughBalance ? (
                  <button
                    type="button"
                    onClick={onOpenWallet}
                    className="rounded-xl burgundy-gradient px-4 py-2 text-xs font-semibold text-[#F3F1EF] cursor-pointer whitespace-nowrap"
                  >
                    إضافة رصيد عبر شام كاش
                  </button>
                ) : null}
              </div>
            </div>
          ) : (
            <>
              {/* Sham Cash Account Info */}
              {selectedPm ? (
                <div className="rounded-xl border border-[#C5A46D]/40 bg-[#35101B]/15 p-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2.5">
                      <div>
                        <p className="text-xs text-[#9A989E]">اسم صاحب الحساب</p>
                        <p className="text-sm font-semibold text-[#F3F1EF]">{selectedPm.account_holder}</p>
                      </div>
                      <div>
                        <p className="text-xs text-[#9A989E]">رقم حساب شام كاش للتحويل</p>
                        <div className="mt-1 flex items-center gap-2">
                          <code
                            dir="ltr"
                            className="rounded-lg border border-white/10 bg-[#0B0B0D] px-3 py-1.5 text-sm font-mono-nums text-[#F3F1EF]"
                          >
                            {selectedPm.account_number}
                          </code>
                          <button
                            type="button"
                            onClick={copyAccount}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#0B0B0D] px-2.5 py-1.5 text-xs text-[#F3F1EF] cursor-pointer"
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
                            alt="QR التحويل"
                            referrerPolicy="no-referrer"
                            className="h-28 w-28 object-contain"
                          />
                        </div>
                        <span className="mt-2 text-[11px] text-[#9A989E]">امسح باركود شام كاش</span>
                      </div>
                    ) : null}
                  </div>
                  {selectedPm.instructions ? (
                    <p className="mt-4 border-t border-white/10 pt-3 text-xs leading-relaxed text-[#9A989E]">
                      {selectedPm.instructions}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {/* Dedicated Transfer Proof Upload Fields */}
              <div className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#9A989E]">
                    رقم العملية / مرجع التحويل الرقمي (إن توفر)
                  </label>
                  <input
                    type="text"
                    value={transferRef}
                    onChange={(e) => setTransferRef(e.target.value)}
                    placeholder="مثال: SC-9928341"
                    className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-4 py-3 text-sm font-mono-nums text-[#F3F1EF] focus:border-[#C5A46D] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#9A989E]">
                    رفع إثبات التحويل الرقمي (صورة الإيصال عبر شام كاش)
                  </label>
                  <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-white/20 bg-[#0B0B0D] p-6 text-center hover:border-[#C5A46D] transition-colors">
                    {proofPreview ? (
                      <img
                        src={proofPreview}
                        alt="معاينة إثبات التحويل"
                        className="max-h-48 rounded-lg object-contain"
                      />
                    ) : (
                      <>
                        <Upload className="h-7 w-7 text-[#C5A46D]" />
                        <span className="mt-2 text-sm font-medium text-[#F3F1EF]">
                          اختر أو اسحب صورة إثبات التحويل هنا
                        </span>
                        <span className="mt-1 text-xs text-[#9A989E]">
                          JPG, PNG, WEBP — بحد أقصى 5 ميجابايت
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
              </div>

              <div className="flex items-start gap-2.5 rounded-xl border border-white/10 bg-[#0B0B0D] px-4 py-3 text-xs text-[#9A989E]">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#C5A46D]" />
                <span>
                  سيتم حفظ الطلب في قاعدة البيانات بحالة «بانتظار مراجعة الدفع»، ولن يبدأ تنفيذ الشحن إلا بعد موافقة الإدارة على الإيصال.
                </span>
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={submitting || (paymentChoice === 'wallet' && !hasEnoughBalance)}
            className="w-full rounded-xl burgundy-gradient py-3.5 text-sm font-semibold text-[#F3F1EF] hover:opacity-95 disabled:opacity-50 transition-opacity cursor-pointer"
          >
            {submitting
              ? 'جارٍ تنفيذ العملية...'
              : !currentUser
                ? 'سجّل الدخول لإتمام الطلب'
                : paymentChoice === 'wallet'
                  ? 'تأكيد والدفع من رصيد المحفظة'
                  : 'تأكيد وإرسال الطلب للمراجعة'}
          </button>
        </form>
      </div>
    </div>
  );
}
