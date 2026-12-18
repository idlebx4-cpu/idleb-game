import { useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  CheckCircle2,
  Clock,
  Heart,
  Package,
  RefreshCw,
  ShoppingBag,
  User as UserIcon,
  Wallet,
} from 'lucide-react';
import { apiFetch, formatMoney } from '../lib/api';
import type { DashboardPayload, StoreSettings, User } from '../types';
import { OrderStatusBadge } from './StatusText';

interface UserDashboardViewProps {
  user: User;
  settings: StoreSettings;
  onGoWallet: () => void;
  onGoOrders: (orderId?: number) => void;
  onGoFavorites: () => void;
  onGoProfile: () => void;
  onBrowseStore: () => void;
}

export function UserDashboardView({
  user,
  settings,
  onGoWallet,
  onGoOrders,
  onGoFavorites,
  onGoProfile,
  onBrowseStore,
}: UserDashboardViewProps) {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const symbol = settings.currency_symbol || '$';
  const dp = Number(settings.decimal_places || 2);

  async function loadDashboard() {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<DashboardPayload>('/api/account/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل لوحة المستخدم');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDashboard();
  }, []);

  const stats = data?.stats;

  return (
    <div className="space-y-8 pb-12" data-testid="user-dashboard-view">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div>
          <p className="text-[11px] font-semibold tracking-wider text-[#C5A46D]">لوحة التحكم الشخصية</p>
          <h1 className="mt-1 text-2xl font-bold text-[#F3F1EF]">
            أهلاً بك، {user.full_name}
          </h1>
          <p className="mt-1 text-xs text-[#9A989E]">
            ملخص محفظتك، طلباتك، ومعاملاتك الأخيرة في مكان واحد.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={loadDashboard}
            className="inline-flex items-center gap-2 rounded-xl border border-white/[0.09] bg-[#141417] px-4 py-2.5 text-xs font-medium text-[#F3F1EF] hover:border-[#C5A46D]/45"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-[#C5A46D] ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </button>
          <button
            type="button"
            onClick={onBrowseStore}
            className="inline-flex items-center gap-2 rounded-xl luxury-burgundy px-4 py-2.5 text-xs font-semibold text-[#F3F1EF]"
          >
            <ShoppingBag className="h-3.5 w-3.5 text-[#C5A46D]" />
            <span>تسوق الآن</span>
          </button>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-rose-500/30 bg-rose-950/30 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      ) : null}

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-[#C5A46D]/30 bg-gradient-to-br from-[#191518] via-[#141417] to-[#35101B]/50 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[#9A989E]">الرصيد الحالي</span>
            <Wallet className="h-4 w-4 text-[#C5A46D]" />
          </div>
          <p dir="ltr" className="text-right font-mono-nums text-2xl font-bold text-[#F3F1EF] tabular-nums">
            {formatMoney(data?.wallet_balance ?? user.wallet_balance, symbol, dp)}
          </p>
          <button
            type="button"
            onClick={onGoWallet}
            className="text-xs font-semibold text-[#C5A46D] hover:text-[#F3F1EF] transition-colors"
          >
            شحن الرصيد أو عرض السجل
          </button>
        </div>

        <div className="surface-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[#9A989E]">إجمالي الطلبات</span>
            <Package className="h-4 w-4 text-[#C5A46D]" />
          </div>
          <p className="font-mono-nums text-2xl font-bold text-[#F3F1EF] tabular-nums">
            {stats?.total_orders ?? 0}
          </p>
          <p className="text-xs text-[#9A989E]">
            مجموع الإنفاق:{' '}
            <span dir="ltr" className="font-mono-nums text-[#F3F1EF]">
              {formatMoney(stats?.total_spent ?? 0, symbol, dp)}
            </span>
          </p>
        </div>

        <div className="surface-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[#9A989E]">الطلبات المكتملة</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="font-mono-nums text-2xl font-bold text-emerald-400 tabular-nums">
            {stats?.completed_orders ?? 0}
          </p>
          <button
            type="button"
            onClick={() => onGoOrders()}
            className="text-xs text-[#9A989E] hover:text-[#F3F1EF]"
          >
            عرض سجل الطلبات
          </button>
        </div>

        <div className="surface-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[#9A989E]">طلبات قيد التنفيذ</span>
            <Clock className="h-4 w-4 text-amber-300" />
          </div>
          <p className="font-mono-nums text-2xl font-bold text-amber-300 tabular-nums">
            {(stats?.processing_orders ?? 0) + (stats?.pending_orders ?? 0)}
          </p>
          <button
            type="button"
            onClick={onGoFavorites}
            className="inline-flex items-center gap-1.5 text-xs text-[#9A989E] hover:text-[#C5A46D]"
          >
            <Heart className="h-3.5 w-3.5 text-[#C5A46D]" />
            <span>المفضلة ({stats?.favorites_count ?? 0})</span>
          </button>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Recent Orders */}
        <div className="lg:col-span-7 surface-card rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-white/[0.07] pb-3.5">
            <h2 className="text-base font-bold text-[#F3F1EF]">آخر الطلبات</h2>
            <button
              type="button"
              onClick={() => onGoOrders()}
              className="text-xs font-semibold text-[#C5A46D] hover:text-[#F3F1EF]"
            >
              عرض الكل
            </button>
          </div>

          {!data?.recentOrders.length ? (
            <div className="py-8 text-center text-xs text-[#9A989E]">
              لا توجد طلبات مسجلة حتى الآن.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {data.recentOrders.map((ord) => (
                <div
                  key={ord.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3.5"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs text-[#9A989E]">
                      <span dir="ltr" className="font-mono-nums font-semibold text-[#F3F1EF]">
                        {ord.order_number}
                      </span>
                      <span>·</span>
                      <span>{ord.created_at.slice(0, 16)}</span>
                    </div>
                    <p className="text-sm font-semibold text-[#F3F1EF]">{ord.product_name}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <OrderStatusBadge status={ord.order_status} />
                    <span dir="ltr" className="font-mono-nums text-sm font-bold text-[#F3F1EF]">
                      {formatMoney(ord.total_price, symbol, dp)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onGoOrders(ord.id)}
                      className="rounded-lg border border-white/[0.09] bg-[#0B0B0D] px-2.5 py-1 text-[11px] text-[#F3F1EF] hover:border-[#C5A46D]/45"
                    >
                      عرض
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right Column: Recent Transactions + Notifications + Account Info */}
        <div className="lg:col-span-5 space-y-6">
          {/* Recent Wallet Transactions */}
          <div className="surface-card rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.07] pb-3">
              <h2 className="text-sm font-bold text-[#F3F1EF]">آخر المعاملات المالية</h2>
              <button
                type="button"
                onClick={onGoWallet}
                className="text-xs font-semibold text-[#C5A46D] hover:text-[#F3F1EF]"
              >
                المحفظة
              </button>
            </div>
            {!data?.recentTransactions.length ? (
              <p className="py-4 text-center text-xs text-[#9A989E]">
                لا توجد حركات مالية بعد.
              </p>
            ) : (
              <div className="space-y-3">
                {data.recentTransactions.map((tx) => {
                  const credit = tx.amount >= 0;
                  return (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-[#0B0B0D] px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-[#F3F1EF]">
                          {tx.description}
                        </p>
                        <p className="text-[11px] font-mono-nums text-[#9A989E]">
                          {tx.created_at}
                        </p>
                      </div>
                      <span
                        dir="ltr"
                        className={`inline-flex shrink-0 items-center gap-1 font-mono-nums text-xs font-bold ${
                          credit ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {credit ? (
                          <ArrowDownLeft className="h-3 w-3" />
                        ) : (
                          <ArrowUpRight className="h-3 w-3" />
                        )}
                        {credit ? '+' : '-'}
                        {formatMoney(Math.abs(tx.amount), symbol, dp)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Recent Notifications */}
          <div className="surface-card rounded-2xl p-5 space-y-3.5">
            <div className="flex items-center justify-between border-b border-white/[0.07] pb-3">
              <h2 className="flex items-center gap-2 text-sm font-bold text-[#F3F1EF]">
                <Bell className="h-4 w-4 text-[#C5A46D]" />
                <span>آخر الإشعارات</span>
              </h2>
              {stats?.unread_notifications ? (
                <span className="font-mono-nums text-[11px] font-semibold text-[#C5A46D]">
                  {stats.unread_notifications} غير مقروء
                </span>
              ) : null}
            </div>
            {!data?.recentNotifications.length ? (
              <p className="py-3 text-center text-xs text-[#9A989E]">لا توجد إشعارات حالياً.</p>
            ) : (
              <div className="space-y-2.5">
                {data.recentNotifications.map((n) => (
                  <div
                    key={n.id}
                    className="rounded-xl border border-white/[0.06] bg-[#0B0B0D] p-3 text-xs"
                  >
                    <p className="font-semibold text-[#F3F1EF]">{n.title}</p>
                    <p className="mt-1 text-[#9A989E]">{n.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Account Info */}
          <div className="surface-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-white/[0.07] pb-3">
              <h2 className="flex items-center gap-2 text-sm font-bold text-[#F3F1EF]">
                <UserIcon className="h-4 w-4 text-[#C5A46D]" />
                <span>معلومات الحساب</span>
              </h2>
              <button
                type="button"
                onClick={onGoProfile}
                className="text-xs font-semibold text-[#C5A46D] hover:text-[#F3F1EF]"
              >
                تعديل
              </button>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between gap-3">
                <span className="text-[#9A989E]">الاسم الكامل</span>
                <span className="font-semibold text-[#F3F1EF]">{user.full_name}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[#9A989E]">البريد الإلكتروني</span>
                <span dir="ltr" className="font-mono-nums text-[#F3F1EF]">
                  {user.email}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[#9A989E]">رقم الهاتف</span>
                <span dir="ltr" className="font-mono-nums text-[#F3F1EF]">
                  {user.phone || '—'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
