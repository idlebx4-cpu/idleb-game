import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Heart,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Upload,
  Wallet,
  Zap,
} from 'lucide-react';
import { apiFetch, formatMoney } from '../lib/api';
import {
  computeDiscountPercent,
  generateClientRequestId,
  parseProductParams,
  parseProductQtyMeta,
} from '../lib/storeUtils';
import type { PaymentMethod, Product, StoreSettings, User } from '../types';
import { SmartImage } from './LuxuryFallbackVisual';
import { ProductCard } from './ProductCard';

const SHAM_CASH_FALLBACK_QR =
  '/assets/aistudio/7865a78f-d7ac-471d-a204-b1e6ff9527f2_73E11C4F-88F4-49AD-8567-7A2769544D53_8d02b028.jpeg';

interface ProductDetailViewProps {
  product: Product;
  allProducts: Product[];
  settings: StoreSettings;
  paymentMethods: PaymentMethod[];
  currentUser: User | null;
  favoriteIds: number[];
  cartEnabled: boolean;
  onBack: () => void;
  onOpenProduct: (product: Product) => void;
  onQuickBuy: (product: Product) => void;
  onToggleFavorite: (productId: number) => void;
  onAddToCart: (product: Product, quantity: number, customerInputs: Record<string, string>) => void;
  onRequireLogin: () => void;
  onOpenWallet: () => void;
  onGoToOrders: (orderId: number) => void;
  onRefreshSession: () => Promise<void>;
  onNotify?: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function ProductDetailView({
  product,
  allProducts,
  settings,
  paymentMethods,
  currentUser,
  favoriteIds,
  cartEnabled,
  onBack,
  onOpenProduct,
  onQuickBuy,
  onToggleFavorite,
  onAddToCart,
  onRequireLogin,
  onOpenWallet,
  onGoToOrders,
  onRefreshSession,
  onNotify,
}: ProductDetailViewProps) {
  const dp = Number(settings.decimal_places || 2);
  const symbol = settings.currency_symbol || '$';

  const parsedParams = useMemo(() => parseProductParams(product.params_json), [product.params_json]);
  const qtyMeta = useMemo(
    () => parseProductQtyMeta(product.product_type, product.qty_values_json),
    [product.product_type, product.qty_values_json]
  );

  const [quantity, setQuantity] = useState<number>(qtyMeta.defaultQuantity);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [step, setStep] = useState<'configure' | 'pay' | 'success'>('configure');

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
    setStep('configure');
    setClientRequestId(generateClientRequestId());
    setCreatedOrderId(null);
    setCreatedOrderNumber('');
    setProofFile(null);
    setProofPreview('');
    setTransferRef('');
    setError('');
  }, [product.id, qtyMeta.defaultQuantity]);

  const selectedPm = paymentMethods.find((p) => p.id === selectedPmId) || paymentMethods[0];
  const safeQty = Number.isFinite(quantity) && quantity > 0 ? quantity : 1;
  const estimatedTotal = product.selling_price * safeQty;
  const walletBalance = Number(currentUser?.wallet_balance ?? 0);
  const hasEnoughBalance = walletBalance >= estimatedTotal;
  const discountPct = computeDiscountPercent(product.selling_price, product.compare_at_price);
  const isFav = favoriteIds.includes(product.id);

  const relatedProducts = useMemo(() => {
    return allProducts
      .filter((p) => p.id !== product.id && (p.category_id === product.category_id || p.is_featured))
      .slice(0, 4);
  }, [allProducts, product.id, product.category_id]);

  function validateInputs(): string | null {
    if (!product.is_available) {
      return 'هذا المنتج غير متوفر حالياً للشحن.';
    }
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

  async function handleConfirmOrder() {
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
        setStep('success');
        onNotify?.('success', `تم تنفيذ الطلب ${ord.order_number} بنجاح`);
      } else {
        setStep('pay');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر إنشاء الطلب');
    } finally {
      setSubmitting(false);
    }
  }

  function handleAddCartClick() {
    setError('');
    const err = validateInputs();
    if (err) {
      setError(err);
      return;
    }
    onAddToCart(product, quantity, inputs);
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

      setStep('success');
      onNotify?.('success', 'تم إرسال إثبات التحويل للمراجعة بنجاح');
    } catch (e2) {
      setError(e2 instanceof Error ? e2.message : 'فشل رفع إثبات الدفع');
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
    <div className="space-y-8 pb-10" data-testid="product-detail-page">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#141417] px-3.5 py-1.5 text-xs font-semibold text-[#F3F1EF] hover:border-[#C5A46D]/40 transition-colors cursor-pointer"
        >
          <ArrowRight className="h-3.5 w-3.5 text-[#C5A46D]" />
          <span>العودة للمتجر</span>
        </button>

        <button
          type="button"
          onClick={() => onToggleFavorite(product.id)}
          className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
            isFav
              ? 'border-[#C5A46D]/50 bg-[#35101B]/65 text-[#C5A46D]'
              : 'border-white/[0.08] bg-[#141417] text-[#9A989E] hover:text-[#F3F1EF]'
          }`}
        >
          <Heart className={`h-3.5 w-3.5 ${isFav ? 'fill-current' : ''}`} />
          <span>{isFav ? 'في المفضلة' : 'مفضلة'}</span>
        </button>
      </div>

      {/* Main Container */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Product Info */}
        <div className="lg:col-span-5 surface-card overflow-hidden rounded-2xl">
          <div className="relative aspect-[16/10] w-full bg-[#0B0B0D]">
            <SmartImage
              src={product.image_url}
              alt={product.name}
              fallbackTitle={product.name}
              className="h-full w-full object-cover"
            />
            {discountPct > 0 ? (
              <span className="absolute top-3 right-3 rounded-md border border-[#C5A46D]/40 bg-[#35101B]/95 px-2 py-0.5 font-mono-nums text-[11px] font-semibold text-[#C5A46D]">
                -{discountPct}%
              </span>
            ) : null}
          </div>

          <div className="p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-[#C5A46D] font-medium">
                {product.category_name || 'خدمات رقمية'}
              </span>
              <span className={product.is_available ? 'text-emerald-400' : 'text-rose-400'}>
                {product.is_available ? 'متاح الآن' : 'غير متوفر'}
              </span>
            </div>

            <h1 className="text-lg sm:text-xl font-extrabold text-[#F3F1EF]">{product.name}</h1>

            <p className="text-xs sm:text-sm leading-relaxed text-[#9A989E]">
              {product.description || 'شحن رسمي ومباشر مع حماية كاملة للحساب ومتابعة لحظية لحالة الطلب.'}
            </p>

            <div className="grid grid-cols-2 gap-2 border-t border-white/[0.06] pt-3 text-[11px] text-[#9A989E]">
              <div className="flex items-center gap-1.5">
                <Zap className="h-3.5 w-3.5 text-[#C5A46D]" />
                <span>تنفيذ سريع ومضمون</span>
              </div>
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-[#C5A46D]" />
                <span>شحن آمن 100%</span>
              </div>
            </div>
          </div>
        </div>

        {/* Interactive Purchase Flow */}
        <div className="lg:col-span-7 surface-card rounded-2xl p-4 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 border-b border-white/[0.06] pb-3 text-[11px] sm:text-xs">
            <span className={step === 'configure' ? 'font-bold text-[#C5A46D]' : 'text-[#9A989E]'}>
              1. الباقة والدفع
            </span>
            <span className="text-[#9A989E]/40">/</span>
            <span className={step === 'pay' ? 'font-bold text-[#C5A46D]' : 'text-[#9A989E]'}>
              2. إثبات التحويل
            </span>
            <span className="text-[#9A989E]/40">/</span>
            <span className={step === 'success' ? 'font-bold text-[#C5A46D]' : 'text-[#9A989E]'}>
              3. التأكيد
            </span>
          </div>

          {error ? (
            <div className="rounded-xl border border-rose-500/30 bg-rose-950/30 px-3.5 py-2.5 text-xs sm:text-sm text-rose-200">
              {error}
            </div>
          ) : null}

          {step === 'configure' ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-[#0B0B0D] p-3.5">
                <div>
                  <p className="text-[11px] text-[#9A989E]">سعر الوحدة</p>
                  <div className="mt-0.5 flex items-baseline gap-2">
                    <span dir="ltr" className="font-mono-nums text-lg font-bold text-[#F3F1EF]">
                      {formatMoney(product.selling_price, symbol, dp)}
                    </span>
                    {discountPct > 0 && Number(product.compare_at_price) > product.selling_price ? (
                      <span dir="ltr" className="font-mono-nums text-xs text-[#9A989E] line-through">
                        {formatMoney(product.compare_at_price!, symbol, dp)}
                      </span>
                    ) : null}
                  </div>
                </div>
                <div className="text-left">
                  <p className="text-[11px] text-[#9A989E]">الإجمالي</p>
                  <p dir="ltr" className="mt-0.5 font-mono-nums text-lg font-bold text-[#C5A46D]">
                    {formatMoney(estimatedTotal, symbol, dp)}
                  </p>
                </div>
              </div>

              {qtyMeta.mode === 'specific_package' ? (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#9A989E]">
                    اختر الفئة / الكمية المتاحة
                  </label>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                    {qtyMeta.options.map((opt) => {
                      const active = String(quantity) === opt;
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setQuantity(Number(opt))}
                          className={`rounded-xl border px-3 py-2 font-mono-nums text-xs font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'border-[#C5A46D] bg-[#35101B]/65 text-[#F3F1EF]'
                              : 'border-white/[0.08] bg-[#0B0B0D] text-[#9A989E] hover:border-white/25'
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
                  <label className="mb-1 block text-xs font-semibold text-[#9A989E]">
                    الكمية المطلوبة (من {qtyMeta.min} إلى {qtyMeta.max})
                  </label>
                  <input
                    type="number"
                    min={qtyMeta.min}
                    max={qtyMeta.max}
                    value={quantity}
                    onChange={(e) => setQuantity(Number(e.target.value))}
                    className="w-full rounded-xl border border-white/[0.09] bg-[#0B0B0D] px-3.5 py-2.5 font-mono-nums text-sm text-[#F3F1EF] outline-none focus:border-[#C5A46D]"
                  />
                </div>
              ) : null}

              {parsedParams.map((field) => (
                <div key={field}>
                  <label className="mb-1 block text-xs font-semibold text-[#9A989E]">{field}</label>
                  <input
                    type="text"
                    value={inputs[field] || ''}
                    onChange={(e) => setInputs((prev) => ({ ...prev, [field]: e.target.value }))}
                    placeholder={`أدخل ${field} بدقة`}
                    className="w-full rounded-xl border border-white/[0.09] bg-[#0B0B0D] px-3.5 py-2.5 text-sm text-[#F3F1EF] placeholder:text-[#9A989E]/50 outline-none focus:border-[#C5A46D]"
                  />
                </div>
              ))}

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[#9A989E]">وسيلة الدفع</label>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {currentUser ? (
                    <button
                      type="button"
                      onClick={() => setPaymentChoice('wallet')}
                      className={`flex items-center justify-between rounded-xl border p-3 text-right transition-colors cursor-pointer ${
                        paymentChoice === 'wallet'
                          ? 'border-[#C5A46D]/60 bg-[#35101B]/45 text-[#F3F1EF]'
                          : 'border-white/[0.08] bg-[#0B0B0D] text-[#9A989E] hover:border-white/20'
                      }`}
                    >
                      <div>
                        <p className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#F3F1EF]">
                          <Wallet className="h-4 w-4 text-[#C5A46D]" />
                          <span>رصيد المحفظة</span>
                        </p>
                        <p
                          dir="ltr"
                          className={`mt-0.5 text-right font-mono-nums text-[11px] ${
                            hasEnoughBalance ? 'text-emerald-400' : 'text-amber-300'
                          }`}
                        >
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
                        className={`flex items-center justify-between rounded-xl border p-3 text-right transition-colors cursor-pointer ${
                          active
                            ? 'border-[#C5A46D]/60 bg-[#35101B]/45 text-[#F3F1EF]'
                            : 'border-white/[0.08] bg-[#0B0B0D] text-[#9A989E] hover:border-white/20'
                        }`}
                      >
                        <div>
                          <p className="text-xs sm:text-sm font-bold text-[#F3F1EF]">{pm.name}</p>
                          <p className="mt-0.5 text-[11px] text-[#9A989E]">تحويل يدوي وإيصال</p>
                        </div>
                        {active ? <CheckCircle2 className="h-4 w-4 text-[#C5A46D]" /> : null}
                      </button>
                    );
                  })}
                </div>

                {paymentChoice === 'wallet' && currentUser && !hasEnoughBalance ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-950/20 px-3.5 py-2.5 text-xs text-amber-200">
                    <span>رصيد محفظتك الحالي لا يغطي قيمة الطلب.</span>
                    <button
                      type="button"
                      onClick={onOpenWallet}
                      className="rounded-lg luxury-burgundy px-3 py-1 font-semibold text-[#F3F1EF] cursor-pointer"
                    >
                      شحن الرصيد
                    </button>
                  </div>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={
                    submitting ||
                    !product.is_available ||
                    (paymentChoice === 'wallet' && !hasEnoughBalance)
                  }
                  onClick={handleConfirmOrder}
                  className="flex-1 min-h-[42px] rounded-xl luxury-burgundy px-5 py-2.5 text-xs sm:text-sm font-semibold text-[#F3F1EF] disabled:opacity-45 cursor-pointer"
                >
                  {submitting
                    ? 'جارٍ تنفيذ الطلب...'
                    : !currentUser
                      ? 'سجّل الدخول لإتمام الطلب'
                      : paymentChoice === 'wallet'
                        ? 'تأكيد والدفع الفوري'
                        : 'تأكيد والمتابعة للدفع'}
                </button>

                {cartEnabled ? (
                  <button
                    type="button"
                    disabled={!product.is_available}
                    onClick={handleAddCartClick}
                    className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#0B0B0D] px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#F3F1EF] hover:border-[#C5A46D]/45 disabled:opacity-45 cursor-pointer"
                  >
                    <ShoppingBag className="h-4 w-4 text-[#C5A46D]" />
                    <span>أضف للسلة</span>
                  </button>
                ) : null}
              </div>
            </div>
          ) : step === 'pay' ? (
            <form onSubmit={handleSubmitProof} className="space-y-4">
              <div className="rounded-xl border border-[#C5A46D]/30 bg-[#0B0B0D] p-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-3">
                  <div>
                    <p className="text-[11px] text-[#9A989E]">المبلغ المطلوب تحويله</p>
                    <p dir="ltr" className="font-mono-nums text-xl font-bold text-[#C5A46D]">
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
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div className="space-y-2 text-xs">
                      <div>
                        <p className="text-[#9A989E]">صاحب الحساب</p>
                        <p className="font-semibold text-[#F3F1EF]">{selectedPm.account_holder}</p>
                      </div>
                      <div>
                        <p className="text-[#9A989E]">رقم الحساب</p>
                        <div className="mt-1 flex items-center gap-2">
                          <code
                            dir="ltr"
                            className="rounded-lg border border-white/[0.09] bg-[#141417] px-2.5 py-1 font-mono-nums text-xs text-[#F3F1EF]"
                          >
                            {selectedPm.account_number}
                          </code>
                          <button
                            type="button"
                            onClick={copyAccountNumber}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/[0.09] bg-[#141417] px-2 py-1 text-[11px] text-[#F3F1EF] cursor-pointer"
                          >
                            {copiedAcc ? (
                              <Check className="h-3 w-3 text-emerald-400" />
                            ) : (
                              <Copy className="h-3 w-3 text-[#C5A46D]" />
                            )}
                            <span>{copiedAcc ? 'تم' : 'نسخ'}</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    {selectedPm.qr_image_url || selectedPm.code === 'sham_cash' ? (
                      <div className="flex flex-col items-center justify-center rounded-xl border border-white/[0.08] bg-[#141417] p-2.5">
                        <div className="rounded-lg bg-white p-1.5">
                          <img
                            src={selectedPm.qr_image_url || SHAM_CASH_FALLBACK_QR}
                            alt="رمز QR شام كاش"
                            referrerPolicy="no-referrer"
                            className="h-24 w-24 object-contain"
                          />
                        </div>
                        <span className="mt-1.5 text-[11px] text-[#9A989E]">امسح رمز شام كاش</span>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#9A989E]">
                    رقم العملية / مرجع التحويل (اختياري)
                  </label>
                  <input
                    type="text"
                    value={transferRef}
                    onChange={(e) => setTransferRef(e.target.value)}
                    placeholder="أدخل رقم إشعار التحويل"
                    className="w-full rounded-xl border border-white/[0.09] bg-[#0B0B0D] px-3.5 py-2.5 font-mono-nums text-xs sm:text-sm text-[#F3F1EF] outline-none focus:border-[#C5A46D]"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#9A989E]">
                    صورة إثبات التحويل (JPG / PNG / WEBP)
                  </label>
                  <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-white/20 bg-[#0B0B0D] p-5 text-center hover:border-[#C5A46D] transition-colors">
                    {proofPreview ? (
                      <img src={proofPreview} alt="معاينة الإيصال" className="max-h-40 rounded-lg object-contain" />
                    ) : (
                      <>
                        <Upload className="h-6 w-6 text-[#C5A46D]" />
                        <span className="mt-1.5 text-xs font-medium text-[#F3F1EF]">
                          اضغط لإرفاق صورة الإيصال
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

              <div className="flex items-start gap-2 rounded-xl border border-white/[0.08] bg-[#0B0B0D] px-3.5 py-2.5 text-[11px] text-[#9A989E]">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#C5A46D]" />
                <span>لن يتم تنفيذ الشحن إلا بعد مراجعة صورة الإيصال من الإدارة.</span>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="min-h-[42px] w-full rounded-xl luxury-burgundy py-2.5 text-xs sm:text-sm font-semibold text-[#F3F1EF] disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'جارٍ إرسال الإثبات...' : 'إرسال إثبات الدفع للمراجعة'}
              </button>
            </form>
          ) : (
            <div className="py-5 text-center space-y-4">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-500/35 bg-emerald-500/10 text-emerald-400">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-[#F3F1EF]">
                  {paymentChoice === 'wallet'
                    ? 'تم تأكيد الطلب والدفع من المحفظة'
                    : 'تم إرسال الطلب وإثبات التحويل بنجاح'}
                </h2>
                <p className="text-xs text-[#9A989E]">
                  رقم الطلب:{' '}
                  <span dir="ltr" className="font-mono-nums font-bold text-[#C5A46D]">
                    {createdOrderNumber}
                  </span>
                </p>
                <p className="text-xs text-[#9A989E]">
                  الإجمالي:{' '}
                  <span dir="ltr" className="font-mono-nums font-semibold text-[#F3F1EF]">
                    {formatMoney(authoritativeTotal, symbol, dp)}
                  </span>
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                {createdOrderId ? (
                  <button
                    type="button"
                    onClick={() => onGoToOrders(createdOrderId)}
                    className="min-h-[40px] rounded-xl luxury-burgundy px-5 py-2 text-xs font-semibold text-[#F3F1EF] cursor-pointer"
                  >
                    عرض الطلب في طلباتي
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={onBack}
                  className="min-h-[40px] rounded-xl border border-white/[0.1] bg-[#0B0B0D] px-5 py-2 text-xs font-semibold text-[#F3F1EF] hover:border-[#C5A46D]/45 cursor-pointer"
                >
                  متابعة التسوق
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Related Products */}
      {relatedProducts.length > 0 ? (
        <section className="space-y-3.5">
          <h2 className="text-base sm:text-lg font-bold text-[#F3F1EF]">منتجات ذات صلة</h2>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
            {relatedProducts.map((p) => (
              <ProductCard
                key={p.id}
                product={p}
                currencySymbol={symbol}
                decimalPlaces={dp}
                isFavorite={favoriteIds.includes(p.id)}
                onToggleFavorite={onToggleFavorite}
                onOpenProduct={onOpenProduct}
                onQuickBuy={onQuickBuy}
              />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
