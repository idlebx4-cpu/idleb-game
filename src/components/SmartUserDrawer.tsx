import { useEffect } from 'react';
import {
  Bell,
  Gamepad2,
  Headphones,
  Heart,
  History,
  Home,
  LayoutDashboard,
  LayoutGrid,
  LogIn,
  LogOut,
  Plus,
  Receipt,
  Settings,
  ShieldCheck,
  Smartphone,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import type { User } from '../types';
import { formatMoney } from '../lib/api';

export type DrawerNavKey =
  | 'home'
  | 'store_games'
  | 'store_apps'
  | 'store'
  | 'dashboard'
  | 'orders'
  | 'purchases'
  | 'wallet'
  | 'wallet_history'
  | 'notifications'
  | 'favorites'
  | 'support'
  | 'account_settings'
  | 'admin'
  | 'login'
  | 'register';

interface SmartUserDrawerProps {
  open: boolean;
  onClose: () => void;
  user: User | null;
  activeNav: DrawerNavKey;
  currencySymbol: string;
  decimalPlaces: number;
  unreadNotifications: number;
  favoritesCount: number;
  onSelectNav: (key: DrawerNavKey) => void;
  onLogout: () => void;
}

export function SmartUserDrawer({
  open,
  onClose,
  user,
  activeNav,
  currencySymbol,
  decimalPlaces,
  unreadNotifications,
  favoritesCount,
  onSelectNav,
  onLogout,
}: SmartUserDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const initials = user?.full_name
    ? user.full_name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() || '')
        .join('')
    : 'IG';

  const navItems: Array<{
    key: DrawerNavKey;
    label: string;
    icon: typeof Home;
    badge?: number;
  }> = [
    { key: 'home', label: 'الرئيسية', icon: Home },
    { key: 'store_games', label: 'متجر الألعاب', icon: Gamepad2 },
    { key: 'store_apps', label: 'متجر التطبيقات', icon: Smartphone },
    { key: 'store', label: 'جميع المنتجات', icon: LayoutGrid },
    { key: 'dashboard', label: 'لوحة المستخدم', icon: LayoutDashboard },
    { key: 'orders', label: 'طلباتي', icon: Receipt },
    { key: 'purchases', label: 'سجل المشتريات', icon: History },
    { key: 'wallet', label: 'المحفظة', icon: Wallet },
    { key: 'notifications', label: 'الإشعارات', icon: Bell, badge: unreadNotifications },
    { key: 'favorites', label: 'المفضلة', icon: Heart, badge: favoritesCount },
    { key: 'support', label: 'الدعم الفني', icon: Headphones },
    { key: 'account_settings', label: 'إعدادات الحساب', icon: Settings },
  ];

  if (user?.role === 'admin') {
    navItems.push({ key: 'admin', label: 'لوحة الإدارة', icon: ShieldCheck });
  }

  return (
    <div
      className={`fixed inset-0 z-50 transition-opacity duration-250 ${
        open ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
      }`}
      aria-hidden={!open}
    >
      {/* Backdrop */}
      <div
        onClick={onClose}
        className="absolute inset-0 bg-black/75 backdrop-blur-sm"
      />

      {/* Drawer Panel (RTL right side) */}
      <aside
        aria-label="قائمة المستخدم الذكية"
        data-testid="smart-user-drawer"
        className={`absolute top-0 right-0 flex h-full w-full max-w-[340px] flex-col border-l border-white/[0.08] bg-[#0E0E11] shadow-[0_24px_80px_rgba(0,0,0,0.92)] transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          open ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {/* Top Close & Title */}
        <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
          <div>
            <p className="text-[11px] font-medium tracking-wider text-[#C5A46D]">
              القائمة الذكية
            </p>
            <h2 className="text-sm font-bold text-[#F3F1EF]">حسابك والتنقل السريع</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق القائمة"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.08] bg-[#141417] text-[#9A989E] hover:border-[#C5A46D]/40 hover:text-[#F3F1EF] transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3.5">
          {/* 1. Account Section */}
          <section className="rounded-2xl border border-white/[0.08] bg-[#141417] p-3.5">
            {user ? (
              <div className="flex items-center gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[#C5A46D]/40 bg-gradient-to-br from-[#35101B] to-[#571729] font-display text-sm font-bold text-[#F3F1EF]">
                  {initials}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-bold text-[#F3F1EF]">
                      {user.full_name}
                    </p>
                    <span className="shrink-0 rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                      {user.is_active ? 'نشط' : 'مقيد'}
                    </span>
                  </div>
                  <p dir="ltr" className="truncate text-right text-xs text-[#9A989E] mt-0.5">
                    {user.email}
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/[0.1] bg-[#1A1A1F] font-display text-xs font-bold text-[#C5A46D]">
                    IG
                  </div>
                  <div>
                    <p className="text-sm font-bold text-[#F3F1EF]">مرحباً بك في IDLEB GAMS</p>
                    <p className="text-xs text-[#9A989E]">سجّل دخولك للوصول إلى محفظتك وطلباتك</p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectNav('login');
                      onClose();
                    }}
                    className="flex items-center justify-center gap-1.5 rounded-xl luxury-burgundy py-2 text-xs font-semibold text-[#F3F1EF]"
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    تسجيل الدخول
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectNav('register');
                      onClose();
                    }}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#1A1A1F] py-2 text-xs font-semibold text-[#F3F1EF] hover:border-[#C5A46D]/40"
                  >
                    <UserPlus className="h-3.5 w-3.5 text-[#C5A46D]" />
                    حساب جديد
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* 2. Wallet Section */}
          <section className="rounded-2xl border border-[#C5A46D]/25 bg-gradient-to-br from-[#191518] via-[#141417] to-[#35101B]/45 p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[#9A989E]">رصيد المحفظة الحالي</span>
              <Wallet className="h-4 w-4 text-[#C5A46D]" />
            </div>
            <p
              dir="ltr"
              className="mt-1.5 text-right font-mono-nums text-xl font-bold text-[#F3F1EF] tabular-nums"
            >
              {user ? formatMoney(user.wallet_balance || 0, currencySymbol, decimalPlaces) : formatMoney(0, currencySymbol, decimalPlaces)}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  onSelectNav('wallet');
                  onClose();
                }}
                className="flex items-center justify-center gap-1.5 rounded-xl luxury-burgundy py-2 text-xs font-semibold text-[#F3F1EF]"
              >
                <Plus className="h-3.5 w-3.5" />
                شحن الرصيد
              </button>
              <button
                type="button"
                onClick={() => {
                  onSelectNav('wallet_history');
                  onClose();
                }}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#141417] py-2 text-xs font-medium text-[#F3F1EF] hover:border-[#C5A46D]/40 transition-colors"
              >
                <History className="h-3.5 w-3.5 text-[#C5A46D]" />
                سجل المعاملات
              </button>
            </div>
          </section>

          {/* 3. Quick Navigation */}
          <section>
            <p className="mb-1.5 px-1 text-[11px] font-semibold tracking-wide text-[#9A989E]">
              التنقل السريع
            </p>
            <nav className="space-y-0.5">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeNav === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      onSelectNav(item.key);
                      onClose();
                    }}
                    className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-[13px] transition-colors ${
                      isActive
                        ? 'border border-[#C5A46D]/30 bg-[#35101B]/65 font-semibold text-[#F3F1EF]'
                        : 'border border-transparent text-[#9A989E] hover:bg-white/[0.04] hover:text-[#F3F1EF]'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon
                        className={`h-4 w-4 ${
                          isActive ? 'text-[#C5A46D]' : 'text-[#9A989E]'
                        }`}
                      />
                      <span>{item.label}</span>
                    </span>
                    {typeof item.badge === 'number' && item.badge > 0 ? (
                      <span className="rounded-md border border-[#C5A46D]/30 bg-[#35101B]/70 px-1.5 py-0.5 font-mono-nums text-[10px] font-semibold text-[#C5A46D]">
                        {item.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </nav>
          </section>
        </div>

        {/* 4. Logout Footer */}
        {user ? (
          <div className="border-t border-white/[0.07] p-4">
            <button
              type="button"
              onClick={() => {
                onLogout();
                onClose();
              }}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 py-2.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/20 transition-colors"
            >
              <LogOut className="h-4 w-4" />
              تسجيل الخروج
            </button>
          </div>
        ) : null}
      </aside>
    </div>
  );
}
