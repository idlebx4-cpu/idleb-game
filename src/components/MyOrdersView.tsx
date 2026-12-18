import { useEffect, useState } from 'react';
import { Eye, RefreshCw, Upload, X, FileCheck2 } from 'lucide-react';
import { apiFetch, formatMoney } from '../lib/api';
import { auth } from '../lib/firebase';
import { syncOrderToFirestore } from '../lib/firebaseSync';
import type { OrderRecord, PaymentMethod, StoreSettings } from '../types';
import { OrderStatusBadge, PaymentStatusLabel } from './StatusText';

interface MyOrdersViewProps {
  settings: StoreSettings;
  paymentMethods: PaymentMethod[];
  initialOrderId?: number | null;
  onGoShop: () => void;
}

export function MyOrdersView({
  settings,
  paymentMethods,
  initialOrderId,
  onGoShop,
}: MyOrdersViewProps) {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [transferRef, setTransferRef] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const symbol = settings.currency_symbol || '$';
  const dp = Number(settings.decimal_places || 2);

  async function loadOrders() {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ orders: OrderRecord[] }>('/api/orders/my');
      setOrders(res.orders);
      if (auth.currentUser?.emailVerified) {
        const fbUser = auth.currentUser;
        for (const ord of res.orders.slice(0, 10)) {
          void syncOrderToFirestore(fbUser, ord).catch(() => {});
        }
      }
      if (initialOrderId) {
        const found = res.orders.find((o) => o.id === initialOrderId);
        if (found) setSelectedOrder(found);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر تحميل الطلبات');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialOrderId]);

  async function handleUploadProof(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedOrder || !proofFile) return;
    setUploading(true);
    setError('');
    setNotice('');
    try {
      const fd = new FormData();
      fd.append('proof_image', proofFile);
      fd.append('transfer_reference', transferRef);
      await apiFetch(`/api/orders/${selectedOrder.id}/payment-proof`, {
        method: 'POST',
        body: fd,
      });
      setNotice('تم إرسال إثبات الدفع بنجاح وهو الآن قيد المراجعة.');
      setProofFile(null);
      setTransferRef('');
      await loadOrders();
      const updated = await apiFetch<{ order: OrderRecord }>(`/api/orders/${selectedOrder.id}`);
      setSelectedOrder(updated.order);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'فشل رفع الإثبات');
    } finally {
      setUploading(false);
    }
  }

  function parseInputs(jsonStr: string): Record<string, string> {
    try {
      return JSON.parse(jsonStr || '{}');
    } catch {
      return {};
    }
  }

  const shamCash = paymentMethods[0];

  return (
    <section className="mx-auto max-w-6xl px-1 sm:px-2 py-4 sm:py-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#F3F1EF]">طلباتي</h1>
          <p className="mt-1 text-xs sm:text-sm text-[#9A989E]">
            تابع حالة الدفع والتنفيذ لجميع طلباتك في IDLEB GAMS لحظة بلحظة.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={loadOrders}
            className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#141417] px-4 py-2.5 text-xs font-medium text-[#F3F1EF] hover:border-[#C5A46D] transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>تحديث القائمة</span>
          </button>
          <button
            type="button"
            onClick={onGoShop}
            className="rounded-xl burgundy-gradient px-4 py-2.5 text-xs font-semibold text-[#F3F1EF] hover:opacity-95 cursor-pointer whitespace-nowrap"
          >
            طلب جديد
          </button>
        </div>
      </div>

      {error ? (
        <div className="mb-5 rounded-xl border border-rose-500/30 bg-rose-950/30 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-24 animate-pulse rounded-2xl border border-white/10 bg-[#141417]" />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <div className="surface-card rounded-2xl p-12 text-center">
          <p className="text-base font-semibold text-[#F3F1EF]">لا توجد طلبات حتى الآن</p>
          <p className="mt-2 text-sm text-[#9A989E]">
            تصفح منتجات الشحن الرقمية وابدأ أول طلب لك عبر شام كاش.
          </p>
          <button
            type="button"
            onClick={onGoShop}
            className="mt-6 rounded-xl burgundy-gradient px-6 py-3 text-sm font-semibold text-[#F3F1EF] cursor-pointer"
          >
            استكشف المنتجات
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((ord) => (
            <div
              key={ord.id}
              className="surface-card surface-card-hover flex flex-col gap-4 rounded-2xl p-5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#9A989E]">
                  <span className="font-mono-nums font-semibold text-[#F3F1EF]">{ord.order_number}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{ord.created_at}</span>
                  <span aria-hidden="true">·</span>
                  <span>{ord.payment_method_name}</span>
                </div>
                <h3 className="text-base font-semibold text-[#F3F1EF]">{ord.product_name}</h3>
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <span className="text-[#9A989E]">
                    الكمية: <span className="font-mono-nums text-[#F3F1EF]">{ord.quantity}</span>
                  </span>
                  <span className="text-[#9A989E]">
                    الدفع: <PaymentStatusLabel status={ord.payment_status} />
                  </span>
                  <span className="text-[#9A989E]">
                    الحالة: <OrderStatusBadge status={ord.order_status} />
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 border-t border-white/10 pt-3 sm:border-t-0 sm:pt-0">
                <div className="text-right sm:text-left">
                  <p className="text-xs text-[#9A989E]">الإجمالي</p>
                  <p className="text-lg font-bold font-mono-nums text-[#F3F1EF]">
                    {formatMoney(ord.total_price, symbol, dp)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setNotice('');
                    setError('');
                    setSelectedOrder(ord);
                  }}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#0B0B0D] px-4 py-2.5 text-xs font-medium text-[#F3F1EF] hover:border-[#C5A46D] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>التفاصيل</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Order Details Modal */}
      {selectedOrder ? (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 sm:p-4 backdrop-blur-md">
          <div className="animate-sheet-up max-h-[92vh] w-full sm:max-w-2xl overflow-y-auto rounded-t-3xl sm:rounded-3xl border-t sm:border border-white/10 bg-[#141417] p-5 sm:p-6 pb-safe shadow-2xl">
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-white/15 sm:hidden" />
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-[#F3F1EF]">
                  تفاصيل الطلب <span className="font-mono-nums">{selectedOrder.order_number}</span>
                </h2>
                <p className="mt-0.5 text-xs text-[#9A989E]">{selectedOrder.created_at}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                aria-label="إغلاق"
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 text-[#9A989E] hover:text-[#F3F1EF] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {notice ? (
              <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-950/30 px-4 py-3 text-sm text-emerald-200">
                {notice}
              </div>
            ) : null}

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-white/10 bg-[#0B0B0D] p-4 space-y-2">
                <p className="text-xs text-[#9A989E]">المنتج</p>
                <p className="text-sm font-semibold text-[#F3F1EF]">{selectedOrder.product_name}</p>
                <p className="text-xs text-[#9A989E]">
                  الكمية: <span className="font-mono-nums text-[#F3F1EF]">{selectedOrder.quantity}</span>
                </p>
                <p className="text-xs text-[#9A989E]">
                  المبلغ الإجمالي:{' '}
                  <span className="font-mono-nums font-semibold text-[#F3F1EF]">
                    {formatMoney(selectedOrder.total_price, symbol, dp)}
                  </span>
                </p>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#0B0B0D] p-4 space-y-2">
                <p className="text-xs text-[#9A989E]">حالة الطلب والدفع</p>
                <div>
                  <OrderStatusBadge status={selectedOrder.order_status} />
                </div>
                <p className="text-xs text-[#9A989E]">
                  طريقة الدفع: <span className="text-[#F3F1EF]">{selectedOrder.payment_method_name}</span>
                </p>
                {selectedOrder.provider_order_id ? (
                  <p className="text-xs text-[#9A989E]">
                    مرجع التنفيذ: <span className="font-mono-nums text-[#F3F1EF]">{selectedOrder.provider_order_id}</span>
                  </p>
                ) : null}
              </div>
            </div>

            {/* Customer inputs */}
            <div className="mt-4 rounded-xl border border-white/10 bg-[#0B0B0D] p-4">
              <p className="mb-2 text-xs font-semibold text-[#9A989E]">البيانات المدخلة للشحن</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {Object.entries(parseInputs(selectedOrder.customer_inputs_json)).map(([k, v]) => (
                  <div key={k} className="text-xs">
                    <span className="text-[#9A989E]">{k}: </span>
                    <span className="font-mono-nums font-medium text-[#F3F1EF]">{v}</span>
                  </div>
                ))}
              </div>
            </div>

            {selectedOrder.admin_notes || selectedOrder.rejection_reason ? (
              <div className="mt-4 rounded-xl border border-[#C5A46D]/40 bg-[#35101B]/20 p-4 text-xs text-[#F3F1EF]">
                <span className="font-semibold">ملاحظة الإدارة: </span>
                {selectedOrder.rejection_reason || selectedOrder.admin_notes}
              </div>
            ) : null}

            {selectedOrder.proof_image_url ? (
              <div className="mt-4 rounded-xl border border-white/10 bg-[#0B0B0D] p-4">
                <div className="mb-2 flex items-center justify-between text-xs text-[#9A989E]">
                  <span className="inline-flex items-center gap-1.5">
                    <FileCheck2 className="h-4 w-4 text-[#C5A46D]" />
                    إثبات الدفع المرفق
                  </span>
                  {selectedOrder.transfer_reference ? (
                    <span className="font-mono-nums text-[#F3F1EF]">
                      المرجع: {selectedOrder.transfer_reference}
                    </span>
                  ) : null}
                </div>
                <img
                  src={selectedOrder.proof_image_url}
                  alt="إثبات التحويل"
                  className="max-h-56 rounded-lg object-contain border border-white/10"
                />
              </div>
            ) : null}

            {/* Allow proof upload if awaiting_payment or rejected */}
            {(selectedOrder.payment_status === 'awaiting_payment' ||
              selectedOrder.payment_status === 'rejected') && (
              <form onSubmit={handleUploadProof} className="mt-5 space-y-3 border-t border-white/10 pt-5">
                <p className="text-sm font-semibold text-[#F3F1EF]">
                  {selectedOrder.payment_status === 'rejected'
                    ? 'إعادة رفع إثبات التحويل'
                    : 'رفع إثبات التحويل عبر شام كاش'}
                </p>
                {shamCash ? (
                  <p className="text-xs text-[#9A989E]">
                    حساب التحويل ({shamCash.account_holder}):{' '}
                    <span className="font-mono-nums text-[#F3F1EF]">{shamCash.account_number}</span>
                  </p>
                ) : null}
                <input
                  type="text"
                  value={transferRef}
                  onChange={(e) => setTransferRef(e.target.value)}
                  placeholder="رقم العملية أو مرجع التحويل"
                  className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-4 py-2.5 text-sm text-[#F3F1EF]"
                />
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 bg-[#0B0B0D] py-4 text-xs text-[#F3F1EF] hover:border-[#C5A46D]">
                  <Upload className="h-4 w-4 text-[#C5A46D]" />
                  <span>{proofFile ? proofFile.name : 'اختر صورة إثبات التحويل'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>
                <button
                  type="submit"
                  disabled={!proofFile || uploading}
                  className="w-full rounded-xl burgundy-gradient py-3 text-sm font-semibold text-[#F3F1EF] disabled:opacity-50 cursor-pointer"
                >
                  {uploading ? 'جارٍ الرفع...' : 'إرسال إثبات الدفع'}
                </button>
              </form>
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}
