import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Home,
  LayoutDashboard,
  LayoutGrid,
  Menu,
  Minus,
  Plus,
  ReceiptText,
  Search,
  ShoppingBag,
  Trash2,
  User as UserIcon,
  Wallet,
  X,
} from 'lucide-react';
import { apiFetch, formatMoney, setAuthToken } from './lib/api';
import { auth, firebaseSignOut, subscribeFirebaseAuth } from './lib/firebase';
import { syncFavoritesToFirestore, syncUserProfileToFirestore } from './lib/firebaseSync';
import {
  CART_STORAGE_KEY,
  findCategoryByKind,
  hydrateStoredCart,
  parseProductQtyMeta,
  serializeCartEntries,
} from './lib/storeUtils';
import type {
  Announcement,
  CartItem,
  Category,
  NotificationItem,
  PaymentMethod,
  Product,
  SortOption,
  StoreSettings,
  User,
} from './types';
import { BrandEmblem, SmartImage } from './components/LuxuryFallbackVisual';
import { BrandSplashScreen } from './components/BrandSplashScreen';
import { AnnouncementMarquee } from './components/AnnouncementMarquee';
import { SmartUserDrawer, type DrawerNavKey } from './components/SmartUserDrawer';
import { HomeView } from './components/HomeView';
import { StoreCatalogView } from './components/StoreCatalogView';
import { ProductDetailView } from './components/ProductDetailView';
import { UserDashboardView } from './components/UserDashboardView';
import { FavoritesView } from './components/FavoritesView';
import { SupportModal } from './components/SupportModal';
import { AuthViews, type AuthMode } from './components/AuthViews';
import { CartCheckoutModal } from './components/CartCheckoutModal';
import { MyOrdersView } from './components/MyOrdersView';
import { WalletView } from './components/WalletView';
import { AdminDashboard } from './components/AdminDashboard';
import { QuickBuySheet } from './components/QuickBuySheet';
import { ToastContainer, type ToastItem } from './components/Toast';

type AppPage =
  | 'home'
  | 'store'
  | 'product'
  | 'dashboard'
  | 'orders'
  | 'wallet'
  | 'favorites'
  | 'auth'
  | 'admin';

const DEFAULT_SETTINGS: StoreSettings = {
  site_name: 'IDLEB GAMS',
  site_description:
    'منصة رقمية فاخرة لشحن الألعاب والتطبيقات والبطاقات الرقمية بسرعة وأمان عالٍ.',
  site_logo: '/src/assets/images/logo_idleb_luxury_1796301664910.jpg',
  hero_image: '/src/assets/images/hero_luxury_esports_1797412707462.jpg',
  hero_title: 'اشحن ألعابك وتطبيقاتك بمعايير فاخرة وسرعة فورية',
  hero_subtitle:
    'منصة رقمية متكاملة لشحن شدات الألعاب، رصيد التطبيقات، والبطاقات الرقمية عبر المحفظة الإلكترونية وشام كاش.',
  primary_color: '#571729',
  accent_color: '#C5A46D',
  currency: 'USD',
  currency_symbol: '$',
  decimal_places: '2',
  default_margin_type: 'percent_margin',
  default_margin_value: '15',
  cart_enabled: 'true',
  maintenance_mode: 'false',
  contact_email: 'support@idlebgams.com',
  contact_phone: '+963 900 000 000',
  instagram_handle: '@xlb_me',
  developer_name: 'MOOHAMED',
  alofoq_base_url: 'https://api.alofoqtech.com',
  ad_bar_enabled: 'true',
  ad_bar_speed: 'medium',
  ad_bar_shimmer: 'true',
};

export default function App() {
  const [page, setPage] = useState<AppPage>('home');
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [user, setUser] = useState<User | null>(null);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  const [settings, setSettings] = useState<StoreSettings>(DEFAULT_SETTINGS);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<number[]>([]);
  const [maintenance, setMaintenance] = useState(false);
  const [loadingStore, setLoadingStore] = useState(true);
  const [storeBootstrapDone, setStoreBootstrapDone] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [siteRevealed, setSiteRevealed] = useState(false);
  const [splashDone, setSplashDone] = useState(false);

  // Store & PDP state
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyOffers, setOnlyOffers] = useState(false);
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [sortOption, setSortOption] = useState<SortOption>('popular');
  const [activeProduct, setActiveProduct] = useState<Product | null>(null);
  const [quickBuyProduct, setQuickBuyProduct] = useState<Product | null>(null);
  const [storeAutoFocusSearch, setStoreAutoFocusSearch] = useState(false);

  const storeScrollYRef = useRef(0);
  const cameFromStoreRef = useRef(false);
  const cartHydratedRef = useRef(false);

  // Wallet & Orders state
  const [walletTab, setWalletTab] = useState<'topups' | 'transactions'>('topups');
  const [highlightedOrderId, setHighlightedOrderId] = useState<number | null>(null);

  // Cart & Modals & Drawers & Toasts
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [cartCheckoutOpen, setCartCheckoutOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [supportOpen, setSupportOpen] = useState(false);
  const [legalModal, setLegalModal] = useState<'privacy' | 'terms' | 'refund' | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const symbol = settings.currency_symbol || '$';
  const dp = Number(settings.decimal_places || 2);
  const cartEnabled = settings.cart_enabled !== 'false';

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (type: 'success' | 'error' | 'info', message: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-2), { id, type, message }]);
      window.setTimeout(() => {
        dismissToast(id);
      }, 3200);
    },
    [dismissToast]
  );

  const handleRevealStart = useCallback(() => {
    setSiteRevealed(true);
  }, []);

  const handleSplashComplete = useCallback(() => {
    setSiteRevealed(true);
    setSplashDone(true);
  }, []);

  const loadFavorites = useCallback(async (): Promise<number[]> => {
    try {
      const res = await apiFetch<{ favoriteIds: number[] }>('/api/favorites');
      const ids = res.favoriteIds || [];
      setFavoriteIds(ids);
      return ids;
    } catch {
      setFavoriteIds([]);
      return [];
    }
  }, []);

  const loadStoreData = useCallback(async () => {
    setLoadingStore(true);
    try {
      const data = await apiFetch<{
        maintenance: boolean;
        settings: StoreSettings;
        announcements?: Announcement[];
        categories: Category[];
        products: Product[];
        paymentMethods: PaymentMethod[];
      }>('/api/store/bootstrap');
      setMaintenance(data.maintenance);
      setSettings({ ...DEFAULT_SETTINGS, ...data.settings });
      setAnnouncements(data.announcements || []);
      setCategories(data.categories);
      setProducts(data.products);
      setPaymentMethods(data.paymentMethods);
    } catch {
      // resilient defaults
    } finally {
      setLoadingStore(false);
      setStoreBootstrapDone(true);
    }
  }, []);

  const loadSession = useCallback(async () => {
    try {
      const res = await apiFetch<{ user: User | null; unreadNotifications: number }>('/api/auth/me');
      setUser(res.user);
      setUnreadNotifications(res.unreadNotifications || 0);
      if (res.user) {
        const favs = await loadFavorites();
        if (auth.currentUser) {
          void syncUserProfileToFirestore(auth.currentUser, res.user, favs).catch(() => {});
        }
      } else {
        setFavoriteIds([]);
      }
    } catch {
      setUser(null);
      setFavoriteIds([]);
    }
  }, [loadFavorites]);

  const loadNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch<{ notifications: NotificationItem[] }>('/api/notifications');
      setNotifications(res.notifications);
      setUnreadNotifications(res.notifications.filter((n) => !n.is_read).length);
    } catch {
      // ignore
    }
  }, [user]);

  useEffect(() => {
    void loadStoreData();
    const failsafe = window.setTimeout(() => {
      setAuthReady(true);
      setSiteRevealed(true);
      setSplashDone(true);
    }, 3200);

    const unsubscribeAuth = subscribeFirebaseAuth((fbUser) => {
      void (async () => {
        try {
          if (fbUser) {
            const idToken = await fbUser.getIdToken();
            const res = await apiFetch<{
              user: User;
              token: string;
              unreadNotifications: number;
            }>('/api/auth/firebase-session', {
              method: 'POST',
              body: JSON.stringify({ idToken }),
            });
            setAuthToken(res.token);
            setUser(res.user);
            setUnreadNotifications(res.unreadNotifications || 0);
            const favs = await loadFavorites();
            if (fbUser.emailVerified) {
              void syncUserProfileToFirestore(fbUser, res.user, favs).catch(() => {});
            }
          } else {
            await loadSession();
          }
        } catch {
          await loadSession();
        } finally {
          setAuthReady(true);
        }
      })();
    });

    return () => {
      window.clearTimeout(failsafe);
      unsubscribeAuth();
    };
  }, [loadFavorites, loadSession, loadStoreData]);

  // Hydrate cart from localStorage once catalog bootstrap is loaded
  useEffect(() => {
    if (!storeBootstrapDone || cartHydratedRef.current) return;
    try {
      const raw = window.localStorage.getItem(CART_STORAGE_KEY);
      if (raw && products.length > 0) {
        setCart(hydrateStoredCart(raw, products));
      }
    } catch {
      // ignore storage access issues
    } finally {
      cartHydratedRef.current = true;
    }
  }, [storeBootstrapDone, products]);

  // Persist cart entries (without auth tokens) whenever cart changes after hydration
  useEffect(() => {
    if (!cartHydratedRef.current) return;
    try {
      const serialized = serializeCartEntries(cart);
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(serialized));
    } catch {
      // ignore quota/private mode errors
    }
  }, [cart]);

  async function handleLogout() {
    await firebaseSignOut().catch(() => {});
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setAuthToken(null);
    setUser(null);
    setFavoriteIds([]);
    setUnreadNotifications(0);
    setDrawerOpen(false);
    setPage('home');
  }

  const gamesCategory = useMemo(() => findCategoryByKind(categories, 'games'), [categories]);
  const appsCategory = useMemo(() => findCategoryByKind(categories, 'apps'), [categories]);

  const openStore = useCallback(
    (opts?: { categoryId?: number | null; onlyOffers?: boolean; search?: string; focusSearch?: boolean }) => {
      setSelectedCategoryId(opts?.categoryId ?? null);
      setOnlyOffers(Boolean(opts?.onlyOffers));
      if (typeof opts?.search === 'string') {
        setSearchQuery(opts.search);
      }
      setStoreAutoFocusSearch(Boolean(opts?.focusSearch));
      cameFromStoreRef.current = false;
      setPage('store');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  const openProductDetail = useCallback(
    (product: Product) => {
      if (page === 'store') {
        storeScrollYRef.current = window.scrollY;
        cameFromStoreRef.current = true;
      } else {
        cameFromStoreRef.current = false;
      }
      setActiveProduct(product);
      setPage('product');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [page]
  );

  const handleBackFromProduct = useCallback(() => {
    setPage('store');
    if (cameFromStoreRef.current) {
      const targetY = storeScrollYRef.current;
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: targetY, behavior: 'auto' });
      });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const addItemToCart = useCallback(
    (product: Product, quantity: number, customerInputs: Record<string, string>, openDrawerAfter = false) => {
      const qtyMeta = parseProductQtyMeta(product.product_type, product.qty_values_json);
      const serializedInputs = JSON.stringify(customerInputs || {});
      setCart((prev) => {
        if (qtyMeta.mode !== 'specific_package') {
          const idx = prev.findIndex(
            (item) =>
              item.product.id === product.id &&
              JSON.stringify(item.customerInputs || {}) === serializedInputs
          );
          if (idx >= 0) {
            const next = [...prev];
            const existing = next[idx];
            const maxCap = qtyMeta.mode === 'quantity' ? qtyMeta.max : 999;
            next[idx] = {
              ...existing,
              quantity: Math.min(maxCap, existing.quantity + quantity),
            };
            return next;
          }
        }
        return [
          ...prev,
          {
            cartId: `${product.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            product,
            quantity,
            customerInputs,
          },
        ];
      });
      if (openDrawerAfter) {
        setCartOpen(true);
      }
    },
    []
  );

  const stepCartItemQuantity = useCallback((cartId: string, delta: number) => {
    setCart((prev) =>
      prev.map((item) => {
        if (item.cartId !== cartId) return item;
        const meta = parseProductQtyMeta(item.product.product_type, item.product.qty_values_json);
        if (meta.mode === 'specific_package' && meta.options.length > 0) {
          const curIdx = meta.options.indexOf(String(item.quantity));
          const nextIdx = Math.max(0, Math.min(meta.options.length - 1, (curIdx >= 0 ? curIdx : 0) + delta));
          const nextVal = Number(meta.options[nextIdx]);
          return Number.isFinite(nextVal) && nextVal > 0 ? { ...item, quantity: nextVal } : item;
        }
        const minVal = meta.mode === 'quantity' ? meta.min : 1;
        const maxVal = meta.mode === 'quantity' ? meta.max : 999;
        const nextQty = Math.max(minVal, Math.min(maxVal, item.quantity + delta));
        return { ...item, quantity: nextQty };
      })
    );
  }, []);

  const toggleFavorite = useCallback(
    async (productId: number) => {
      if (!user) {
        setAuthMode('login');
        setPage('auth');
        return;
      }
      const exists = favoriteIds.includes(productId);
      setFavoriteIds((prev) =>
        exists ? prev.filter((id) => id !== productId) : [...prev, productId]
      );
      try {
        const res = await apiFetch<{ favoriteIds: number[] }>(`/api/favorites/${productId}`, {
          method: exists ? 'DELETE' : 'POST',
        });
        const nextIds = res.favoriteIds || [];
        setFavoriteIds(nextIds);
        if (auth.currentUser) {
          void syncFavoritesToFirestore(auth.currentUser, nextIds).catch(() => {});
        }
      } catch {
        setFavoriteIds((prev) =>
          exists ? [...prev, productId] : prev.filter((id) => id !== productId)
        );
      }
    },
    [user, favoriteIds]
  );

  const requireAuthAndGo = useCallback(
    (targetPage: AppPage, opts?: { walletTab?: 'topups' | 'transactions'; authMode?: AuthMode }) => {
      if (!user) {
        setAuthMode('login');
        setPage('auth');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (opts?.walletTab) setWalletTab(opts.walletTab);
      if (opts?.authMode) setAuthMode(opts.authMode);
      setPage(targetPage);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [user]
  );

  const handleDrawerNav = useCallback(
    (key: DrawerNavKey) => {
      switch (key) {
        case 'home':
          setPage('home');
          window.scrollTo({ top: 0, behavior: 'smooth' });
          break;
        case 'store_games':
          openStore({ categoryId: gamesCategory?.id ?? null });
          break;
        case 'store_apps':
          openStore({ categoryId: appsCategory?.id ?? null });
          break;
        case 'store':
          openStore({});
          break;
        case 'dashboard':
          requireAuthAndGo('dashboard');
          break;
        case 'orders':
        case 'purchases':
          requireAuthAndGo('orders');
          break;
        case 'wallet':
          requireAuthAndGo('wallet', { walletTab: 'topups' });
          break;
        case 'wallet_history':
          requireAuthAndGo('wallet', { walletTab: 'transactions' });
          break;
        case 'notifications':
          if (!user) {
            setAuthMode('login');
            setPage('auth');
          } else {
            void loadNotifications();
            setNotifOpen(true);
          }
          break;
        case 'favorites':
          setPage('favorites');
          window.scrollTo({ top: 0, behavior: 'smooth' });
          break;
        case 'support':
          setSupportOpen(true);
          break;
        case 'account_settings':
          requireAuthAndGo('auth', { authMode: 'profile' });
          break;
        case 'admin':
          if (user?.role === 'admin') setPage('admin');
          break;
        case 'login':
          setAuthMode('login');
          setPage('auth');
          window.scrollTo({ top: 0, behavior: 'smooth' });
          break;
        case 'register':
          setAuthMode('register');
          setPage('auth');
          window.scrollTo({ top: 0, behavior: 'smooth' });
          break;
      }
    },
    [appsCategory, gamesCategory, loadNotifications, openStore, requireAuthAndGo, user]
  );

  const activeDrawerKey: DrawerNavKey = useMemo(() => {
    if (page === 'home') return 'home';
    if (page === 'store') {
      if (gamesCategory && selectedCategoryId === gamesCategory.id) return 'store_games';
      if (appsCategory && selectedCategoryId === appsCategory.id) return 'store_apps';
      return 'store';
    }
    if (page === 'dashboard') return 'dashboard';
    if (page === 'orders') return 'orders';
    if (page === 'wallet') return walletTab === 'transactions' ? 'wallet_history' : 'wallet';
    if (page === 'favorites') return 'favorites';
    if (page === 'auth') return authMode === 'profile' ? 'account_settings' : 'login';
    if (page === 'admin') return 'admin';
    return 'home';
  }, [appsCategory, authMode, gamesCategory, page, selectedCategoryId, walletTab]);

  const handleAnnouncementSelect = useCallback(
    (ad: Announcement) => {
      if (ad.link_type === 'category') {
        const matched = categories.find(
          (c) => c.slug.includes(ad.link_value) || c.name.includes(ad.link_value)
        );
        openStore({ categoryId: matched?.id ?? null });
      } else if (ad.link_type === 'wallet') {
        requireAuthAndGo('wallet', { walletTab: 'topups' });
      } else if (ad.link_type === 'orders') {
        requireAuthAndGo('orders');
      }
    },
    [categories, openStore, requireAuthAndGo]
  );

  // Admin Dashboard full screen mode
  if (page === 'admin' && user?.role === 'admin') {
    return (
      <>
        {!splashDone ? (
          <BrandSplashScreen
            logoUrl={settings.site_logo}
            siteName={settings.site_name}
            dataReady={storeBootstrapDone && authReady}
            onRevealStart={handleRevealStart}
            onComplete={handleSplashComplete}
          />
        ) : null}
        <AdminDashboard
          currentUser={user}
          settings={settings}
          onRefreshStore={loadStoreData}
          onUserUpdated={(u) => setUser(u)}
          onExitAdmin={() => {
            setPage('home');
            void loadStoreData();
          }}
        />
      </>
    );
  }

  // Maintenance Screen for non-admin visitors
  if (maintenance && user?.role !== 'admin' && page !== 'auth') {
    return (
      <>
        {!splashDone ? (
          <BrandSplashScreen
            logoUrl={settings.site_logo}
            siteName={settings.site_name}
            dataReady={storeBootstrapDone && authReady}
            onRevealStart={handleRevealStart}
            onComplete={handleSplashComplete}
          />
        ) : null}
        <div className="min-h-screen bg-[#0B0B0D] flex items-center justify-center p-6 text-center">
          <div className="surface-card max-w-md rounded-3xl p-8 space-y-5">
            <div className="mx-auto flex justify-center">
              <BrandEmblem logoUrl={settings.site_logo} size={64} />
            </div>
            <h1 className="text-2xl font-bold text-[#F3F1EF]">{settings.site_name} قيد الصيانة</h1>
            <p className="text-sm leading-relaxed text-[#9A989E]">
              نقوم حالياً بإجراء تحديثات تقنية لتعزيز سرعة وأمان المنصة. سنعود للعمل خلال وقت قصير.
            </p>
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setPage('auth');
              }}
              className="min-h-[44px] rounded-xl border border-white/15 px-6 py-2.5 text-xs font-medium text-[#F3F1EF] hover:border-[#C5A46D]/50 cursor-pointer"
            >
              دخول الإدارة
            </button>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      {!splashDone ? (
        <BrandSplashScreen
          logoUrl={settings.site_logo}
          siteName={settings.site_name}
          dataReady={storeBootstrapDone && authReady}
          onRevealStart={handleRevealStart}
          onComplete={handleSplashComplete}
        />
      ) : null}

      <div
        className={`min-h-screen bg-[#0B0B0D] text-[#F3F1EF] flex flex-col transition-opacity duration-500 ease-out ${
          siteRevealed ? 'opacity-100' : 'opacity-0 translate-y-3'
        }`}
      >
        {/* ================= TOP ANNOUNCEMENT BAR + NAVIGATION HEADER ================= */}
        <div className="sticky top-0 z-40 w-full">
          <AnnouncementMarquee
            announcements={announcements}
            enabled={settings.ad_bar_enabled !== 'false'}
            speed={settings.ad_bar_speed || 'medium'}
            shimmerEnabled={settings.ad_bar_shimmer !== 'false'}
            onSelectAnnouncement={handleAnnouncementSelect}
          />
          <header className="glass-nav border-b border-white/[0.07]">
            <div className="mx-auto flex h-12 sm:h-14 max-w-7xl items-center justify-between gap-2 sm:gap-4 px-3 sm:px-6">
              {/* Zone 1: Brand + Smart Drawer Trigger */}
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  aria-label="فتح القائمة الذكية"
                  data-testid="open-drawer-btn"
                  className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl border border-white/[0.09] bg-[#141417] text-[#F3F1EF] hover:border-[#C5A46D]/50 transition-colors cursor-pointer"
                >
                  <Menu className="h-4 w-4 text-[#C5A46D]" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPage('home');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="flex min-h-[40px] items-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <BrandEmblem logoUrl={settings.site_logo} size={28} />
                  <span className="font-display text-sm sm:text-base font-extrabold tracking-wide text-[#F3F1EF]">
                    {settings.site_name}
                  </span>
                </button>
              </div>

              {/* Zone 2: Clean Desktop Navigation Links */}
              <nav className="hidden lg:flex items-center gap-6 text-xs font-semibold text-[#9A989E]">
                <button
                  type="button"
                  onClick={() => {
                    setPage('home');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className={`hover:text-[#F3F1EF] transition-colors whitespace-nowrap cursor-pointer ${
                    page === 'home' ? 'text-[#C5A46D]' : ''
                  }`}
                >
                  الرئيسية
                </button>
                <button
                  type="button"
                  onClick={() => openStore({ categoryId: gamesCategory?.id ?? null })}
                  className={`hover:text-[#F3F1EF] transition-colors whitespace-nowrap cursor-pointer ${
                    page === 'store' && gamesCategory && selectedCategoryId === gamesCategory.id
                      ? 'text-[#C5A46D]'
                      : ''
                  }`}
                >
                  متجر الألعاب
                </button>
                <button
                  type="button"
                  onClick={() => openStore({ categoryId: appsCategory?.id ?? null })}
                  className={`hover:text-[#F3F1EF] transition-colors whitespace-nowrap cursor-pointer ${
                    page === 'store' && appsCategory && selectedCategoryId === appsCategory.id
                      ? 'text-[#C5A46D]'
                      : ''
                  }`}
                >
                  متجر التطبيقات
                </button>
                <button
                  type="button"
                  onClick={() => openStore({ onlyOffers: true })}
                  className={`hover:text-[#F3F1EF] transition-colors whitespace-nowrap cursor-pointer ${
                    page === 'store' && onlyOffers ? 'text-[#C5A46D]' : ''
                  }`}
                >
                  العروض
                </button>
                <button
                  type="button"
                  onClick={() => openStore({})}
                  className={`hover:text-[#F3F1EF] transition-colors whitespace-nowrap cursor-pointer ${
                    page === 'store' && !selectedCategoryId && !onlyOffers ? 'text-[#C5A46D]' : ''
                  }`}
                >
                  جميع المنتجات
                </button>
              </nav>

              {/* Zone 3: Quick Search / Cart / Notifications / Wallet / Auth */}
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => openStore({ focusSearch: true })}
                  aria-label="بحث سريع في المتجر"
                  data-testid="mobile-quick-search-btn"
                  className="lg:hidden flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.08] bg-[#141417] text-[#F3F1EF] hover:border-[#C5A46D]/50 transition-colors cursor-pointer"
                >
                  <Search className="h-4 w-4 text-[#C5A46D]" />
                </button>

                {cartEnabled ? (
                  <button
                    type="button"
                    onClick={() => setCartOpen(true)}
                    aria-label="سلة المشتريات"
                    data-testid="open-cart-btn"
                    className="relative flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl border border-white/[0.08] bg-[#141417] text-[#F3F1EF] hover:border-[#C5A46D]/50 transition-colors cursor-pointer"
                  >
                    <ShoppingBag className="h-4 w-4" />
                    {cart.length > 0 ? (
                      <span className="absolute -top-1 -left-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#571729] border border-[#C5A46D]/50 px-1 text-[10px] font-mono-nums font-bold text-[#F3F1EF]">
                        {cart.length}
                      </span>
                    ) : null}
                  </button>
                ) : null}

                {user ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        void loadNotifications();
                        setNotifOpen(true);
                      }}
                      aria-label="الإشعارات"
                      className="relative flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl border border-white/[0.08] bg-[#141417] text-[#F3F1EF] hover:border-[#C5A46D]/50 transition-colors cursor-pointer"
                    >
                      <Bell className="h-4 w-4" />
                      {unreadNotifications > 0 ? (
                        <span className="absolute -top-1 -left-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#571729] border border-[#C5A46D]/50 px-1 text-[10px] font-mono-nums font-bold text-[#F3F1EF]">
                          {unreadNotifications}
                        </span>
                      ) : null}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setWalletTab('topups');
                        setPage('wallet');
                      }}
                      data-testid="header-wallet-balance"
                      className="hidden sm:inline-flex h-9 sm:h-10 items-center gap-2 rounded-xl border border-[#C5A46D]/35 bg-[#35101B]/45 px-3 text-xs font-semibold text-[#F3F1EF] hover:border-[#C5A46D] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Wallet className="h-3.5 w-3.5 text-[#C5A46D]" />
                      <span dir="ltr" className="font-mono-nums tabular-nums">
                        {formatMoney(user.wallet_balance ?? 0, symbol, dp)}
                      </span>
                    </button>

                    {user.role === 'admin' ? (
                      <button
                        type="button"
                        onClick={() => setPage('admin')}
                        className="hidden md:inline-flex h-9 sm:h-10 items-center gap-1.5 rounded-xl luxury-burgundy px-3.5 text-xs font-semibold text-[#F3F1EF] whitespace-nowrap cursor-pointer"
                      >
                        <LayoutDashboard className="h-3.5 w-3.5 text-[#C5A46D]" />
                        <span>لوحة الإدارة</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setPage('dashboard')}
                        className="hidden md:inline-flex h-9 sm:h-10 items-center gap-1.5 rounded-xl border border-white/[0.09] bg-[#141417] px-3.5 text-xs font-medium text-[#F3F1EF] hover:border-[#C5A46D]/45 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <UserIcon className="h-3.5 w-3.5 text-[#C5A46D]" />
                        <span>حسابي</span>
                      </button>
                    )}
                  </>
                ) : (
                  <div className="hidden sm:flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('login');
                        setPage('auth');
                      }}
                      className="h-9 sm:h-10 rounded-xl border border-white/[0.1] bg-[#141417] px-3.5 text-xs font-semibold text-[#F3F1EF] hover:border-[#C5A46D]/45 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      تسجيل الدخول
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('register');
                        setPage('auth');
                      }}
                      className="h-9 sm:h-10 rounded-xl luxury-burgundy px-3.5 text-xs font-semibold text-[#F3F1EF] whitespace-nowrap cursor-pointer"
                    >
                      إنشاء حساب
                    </button>
                  </div>
                )}
              </div>
            </div>
          </header>
        </div>

        {/* ================= MAIN CONTENT ROUTER ================= */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-3 pt-4 sm:px-6 sm:pt-6 pb-20 lg:pb-10">
          {page === 'auth' ? (
            <AuthViews
              mode={authMode}
              onChangeMode={setAuthMode}
              currentUser={user}
              onAuthSuccess={(u) => {
                setUser(u);
                void loadSession();
                if (u.role === 'admin' && authMode === 'setup-admin') {
                  setPage('admin');
                } else if (authMode !== 'profile') {
                  setPage('home');
                }
              }}
              onBackHome={() => setPage('home')}
            />
          ) : page === 'store' ? (
            <StoreCatalogView
              categories={categories}
              products={products}
              favoriteIds={favoriteIds}
              selectedCategoryId={selectedCategoryId}
              searchQuery={searchQuery}
              onlyOffers={onlyOffers}
              onlyAvailable={onlyAvailable}
              sort={sortOption}
              currencySymbol={symbol}
              decimalPlaces={dp}
              autoFocusSearch={storeAutoFocusSearch}
              onSelectCategory={setSelectedCategoryId}
              onChangeSearch={setSearchQuery}
              onToggleOffers={setOnlyOffers}
              onToggleAvailable={setOnlyAvailable}
              onChangeSort={setSortOption}
              onToggleFavorite={toggleFavorite}
              onOpenProduct={openProductDetail}
              onQuickBuy={(p) => setQuickBuyProduct(p)}
            />
          ) : page === 'product' && activeProduct ? (
            <ProductDetailView
              product={activeProduct}
              allProducts={products}
              settings={settings}
              paymentMethods={paymentMethods}
              currentUser={user}
              favoriteIds={favoriteIds}
              cartEnabled={cartEnabled}
              onBack={handleBackFromProduct}
              onOpenProduct={openProductDetail}
              onQuickBuy={(p) => setQuickBuyProduct(p)}
              onToggleFavorite={toggleFavorite}
              onAddToCart={(product, quantity, customerInputs) => {
                addItemToCart(product, quantity, customerInputs, true);
                addToast('success', `تمت إضافة "${product.name}" إلى السلة`);
              }}
              onRequireLogin={() => {
                setAuthMode('login');
                setPage('auth');
              }}
              onOpenWallet={() => requireAuthAndGo('wallet', { walletTab: 'topups' })}
              onGoToOrders={(orderId) => {
                setHighlightedOrderId(orderId);
                setPage('orders');
                void loadSession();
              }}
              onRefreshSession={loadSession}
              onNotify={addToast}
            />
          ) : page === 'dashboard' && user ? (
            <UserDashboardView
              user={user}
              settings={settings}
              onGoWallet={() => {
                setWalletTab('topups');
                setPage('wallet');
              }}
              onGoOrders={(orderId) => {
                if (orderId) setHighlightedOrderId(orderId);
                setPage('orders');
              }}
              onGoFavorites={() => setPage('favorites')}
              onGoProfile={() => {
                setAuthMode('profile');
                setPage('auth');
              }}
              onBrowseStore={() => openStore({})}
            />
          ) : page === 'orders' && user ? (
            <MyOrdersView
              settings={settings}
              paymentMethods={paymentMethods}
              initialOrderId={highlightedOrderId}
              onGoShop={() => openStore({})}
            />
          ) : page === 'wallet' && user ? (
            <WalletView
              settings={settings}
              initialTab={walletTab}
              onBalanceUpdated={loadSession}
              onGoShop={() => openStore({})}
            />
          ) : page === 'favorites' ? (
            <FavoritesView
              products={products}
              favoriteIds={favoriteIds}
              isLoggedIn={Boolean(user)}
              currencySymbol={symbol}
              decimalPlaces={dp}
              onToggleFavorite={toggleFavorite}
              onOpenProduct={openProductDetail}
              onQuickBuy={(p) => setQuickBuyProduct(p)}
              onBrowseStore={() => openStore({})}
              onRequireLogin={() => {
                setAuthMode('login');
                setPage('auth');
              }}
            />
          ) : loadingStore && products.length === 0 ? (
            <div className="space-y-6">
              <div className="h-[240px] sm:h-[300px] animate-pulse rounded-2xl border border-white/[0.08] bg-[#141417]" />
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-52 animate-pulse rounded-xl border border-white/[0.08] bg-[#141417]"
                  />
                ))}
              </div>
            </div>
          ) : (
            <HomeView
              settings={settings}
              categories={categories}
              products={products}
              favoriteIds={favoriteIds}
              currencySymbol={symbol}
              decimalPlaces={dp}
              onToggleFavorite={toggleFavorite}
              onOpenProduct={openProductDetail}
              onQuickBuy={(p) => setQuickBuyProduct(p)}
              onBrowseStore={openStore}
              onOpenSupport={() => setSupportOpen(true)}
            />
          )}
        </main>

        {/* ================= LUXURY FOOTER ================= */}
        <footer className="border-t border-white/[0.07] bg-[#0B0B0D] pb-20 lg:pb-0">
          <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
              <div className="md:col-span-5 space-y-3">
                <div className="flex items-center gap-3">
                  <BrandEmblem logoUrl={settings.site_logo} size={36} />
                  <div>
                    <p className="font-display text-base font-bold text-[#F3F1EF]">{settings.site_name}</p>
                    <p className="text-xs text-[#C5A46D]">منصة الشحن الرقمي الفاخرة</p>
                  </div>
                </div>
                <p className="max-w-md text-xs leading-relaxed text-[#9A989E]">
                  {settings.site_description}
                </p>
              </div>

              <div className="md:col-span-4 space-y-2.5 text-xs">
                <p className="font-bold text-[#F3F1EF]">روابط سريعة</p>
                <div className="grid grid-cols-2 gap-2 text-[#9A989E]">
                  <button
                    type="button"
                    onClick={() => {
                      setPage('home');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="text-right hover:text-[#C5A46D] cursor-pointer"
                  >
                    الرئيسية
                  </button>
                  <button
                    type="button"
                    onClick={() => openStore({})}
                    className="text-right hover:text-[#C5A46D] cursor-pointer"
                  >
                    المتجر الرقمي
                  </button>
                  <button
                    type="button"
                    onClick={() => openStore({ onlyOffers: true })}
                    className="text-right hover:text-[#C5A46D] cursor-pointer"
                  >
                    العروض والخصومات
                  </button>
                  <button
                    type="button"
                    onClick={() => setSupportOpen(true)}
                    className="text-right hover:text-[#C5A46D] cursor-pointer"
                  >
                    الدعم الفني
                  </button>
                </div>
              </div>

              <div className="md:col-span-3 space-y-2.5 text-xs">
                <p className="font-bold text-[#F3F1EF]">السياسات</p>
                <div className="flex flex-col items-start gap-2 text-[#9A989E]">
                  <button
                    type="button"
                    onClick={() => setLegalModal('privacy')}
                    className="hover:text-[#C5A46D] cursor-pointer"
                  >
                    سياسة الخصوصية
                  </button>
                  <button
                    type="button"
                    onClick={() => setLegalModal('terms')}
                    className="hover:text-[#C5A46D] cursor-pointer"
                  >
                    شروط الاستخدام
                  </button>
                  <button
                    type="button"
                    onClick={() => setLegalModal('refund')}
                    className="hover:text-[#C5A46D] cursor-pointer"
                  >
                    سياسة الاسترجاع
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-8 flex flex-col gap-2 border-t border-white/[0.06] pt-5 text-xs text-[#9A989E] sm:flex-row sm:items-center sm:justify-between">
              <p dir="ltr">© 2026 {settings.site_name} – All Rights Reserved.</p>
              <div className="flex items-center gap-4" dir="ltr">
                <span>Developed by {settings.developer_name || 'MOOHAMED'}</span>
                <span aria-hidden="true">·</span>
                <a
                  href={`https://instagram.com/${(settings.instagram_handle || '@xlb_me').replace('@', '')}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[#F3F1EF] hover:text-[#C5A46D] transition-colors"
                >
                  {settings.instagram_handle || '@xlb_me'}
                </a>
              </div>
            </div>
          </div>
        </footer>

        {/* ================= COMPACT MOBILE BOTTOM BAR (5 TABS) ================= */}
        <nav
          aria-label="التنقل السريع للجوال"
          data-testid="mobile-bottom-nav"
          className="glass-nav fixed bottom-0 inset-x-0 z-40 border-t border-white/[0.08] lg:hidden pb-safe"
        >
          <div className="grid h-12 grid-cols-5 items-center px-1">
            <button
              type="button"
              onClick={() => {
                setPage('home');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                page === 'home' ? 'text-[#C5A46D]' : 'text-[#9A989E]'
              }`}
            >
              <Home className="h-4 w-4" />
              <span className="text-[10px] font-medium">الرئيسية</span>
            </button>

            <button
              type="button"
              onClick={() => openStore({})}
              className={`flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                page === 'store' ? 'text-[#C5A46D]' : 'text-[#9A989E]'
              }`}
            >
              <LayoutGrid className="h-4 w-4" />
              <span className="text-[10px] font-medium">المتجر</span>
            </button>

            <button
              type="button"
              onClick={() => requireAuthAndGo('orders')}
              className={`flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                page === 'orders' ? 'text-[#C5A46D]' : 'text-[#9A989E]'
              }`}
            >
              <ReceiptText className="h-4 w-4" />
              <span className="text-[10px] font-medium">طلباتي</span>
            </button>

            <button
              type="button"
              onClick={() => requireAuthAndGo('wallet', { walletTab: 'topups' })}
              className={`flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                page === 'wallet' ? 'text-[#C5A46D]' : 'text-[#9A989E]'
              }`}
            >
              <Wallet className="h-4 w-4" />
              <span className="text-[10px] font-mono-nums font-medium">
                {user ? formatMoney(user.wallet_balance ?? 0, symbol, dp) : 'المحفظة'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (user) {
                  if (user.role === 'admin') setPage('admin');
                  else setPage('dashboard');
                } else {
                  setAuthMode('login');
                  setPage('auth');
                }
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                page === 'dashboard' || page === 'auth' || page === 'admin'
                  ? 'text-[#C5A46D]'
                  : 'text-[#9A989E]'
              }`}
            >
              <UserIcon className="h-4 w-4" />
              <span className="text-[10px] font-medium">حسابي</span>
            </button>
          </div>
        </nav>

        {/* ================= SMART USER DRAWER ================= */}
        <SmartUserDrawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          user={user}
          activeNav={activeDrawerKey}
          currencySymbol={symbol}
          decimalPlaces={dp}
          unreadNotifications={unreadNotifications}
          favoritesCount={favoriteIds.length}
          onSelectNav={handleDrawerNav}
          onLogout={handleLogout}
        />

        {/* ================= CART DRAWER ================= */}
        {cartOpen ? (
          <div className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end bg-black/75 backdrop-blur-sm">
            <div className="animate-sheet-up flex max-h-[88vh] sm:max-h-full sm:h-full w-full sm:max-w-md flex-col rounded-t-2xl sm:rounded-none border-t sm:border-t-0 sm:border-r border-white/[0.08] bg-[#141417] p-4 sm:p-5 pb-safe">
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3.5">
                <div className="flex items-center gap-2">
                  <h2 className="text-base sm:text-lg font-bold text-[#F3F1EF]">
                    سلة المشتريات ({cart.length})
                  </h2>
                  {cart.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => {
                        setCart([]);
                        addToast('info', 'تم إفراغ السلة');
                      }}
                      className="text-[11px] text-[#9A989E] hover:text-rose-400 cursor-pointer"
                    >
                      إفراغ
                    </button>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => setCartOpen(false)}
                  aria-label="إغلاق السلة"
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.08] text-[#9A989E] hover:text-[#F3F1EF] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto py-3.5 space-y-2.5">
                {cart.length === 0 ? (
                  <div className="py-12 text-center space-y-3">
                    <p className="text-sm font-medium text-[#9A989E]">السلة فارغة حالياً</p>
                    <button
                      type="button"
                      onClick={() => {
                        setCartOpen(false);
                        openStore({});
                      }}
                      className="inline-flex min-h-[38px] items-center rounded-xl luxury-burgundy px-4 py-2 text-xs font-semibold text-[#F3F1EF] cursor-pointer"
                    >
                      تصفح المتجر
                    </button>
                  </div>
                ) : (
                  cart.map((item) => {
                    const inputEntries = Object.entries(item.customerInputs || {}).filter(([, v]) =>
                      String(v).trim()
                    );
                    return (
                      <div
                        key={item.cartId}
                        className="flex items-start gap-2.5 rounded-xl border border-white/[0.08] bg-[#0B0B0D] p-3"
                      >
                        <div className="h-12 w-14 shrink-0 overflow-hidden rounded-lg border border-white/[0.07] bg-[#141417]">
                          <SmartImage
                            src={item.product.image_url}
                            alt={item.product.name}
                            fallbackTitle={item.product.name}
                            className="h-full w-full object-cover"
                          />
                        </div>

                        <div className="min-w-0 flex-1 space-y-1 text-xs">
                          <p className="truncate font-semibold text-[#F3F1EF]">{item.product.name}</p>
                          {inputEntries.length > 0 ? (
                            <p className="truncate text-[10px] text-[#9A989E]">
                              {inputEntries.map(([k, v]) => `${k}: ${v}`).join(' · ')}
                            </p>
                          ) : null}

                          <div className="flex items-center justify-between gap-2 pt-1">
                            <div className="inline-flex items-center rounded-lg border border-white/[0.1] bg-[#141417]">
                              <button
                                type="button"
                                onClick={() => stepCartItemQuantity(item.cartId, -1)}
                                aria-label="إنقاص الكمية"
                                className="flex h-7 w-7 items-center justify-center text-[#9A989E] hover:text-[#F3F1EF] cursor-pointer"
                              >
                                <Minus className="h-3 w-3" />
                              </button>
                              <span className="min-w-[26px] text-center font-mono-nums text-[11px] font-bold text-[#F3F1EF]">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() => stepCartItemQuantity(item.cartId, 1)}
                                aria-label="زيادة الكمية"
                                className="flex h-7 w-7 items-center justify-center text-[#9A989E] hover:text-[#F3F1EF] cursor-pointer"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            </div>

                            <span dir="ltr" className="font-mono-nums font-bold text-[#C5A46D]">
                              {formatMoney(item.product.selling_price * item.quantity, symbol, dp)}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setCart((prev) => prev.filter((x) => x.cartId !== item.cartId))}
                          aria-label="حذف المنتج"
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-rose-400 hover:bg-rose-950/30 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>

              {cart.length > 0 ? (
                <div className="border-t border-white/[0.08] pt-3.5 space-y-2.5">
                  <div className="flex items-center justify-between text-sm font-bold text-[#F3F1EF]">
                    <span>الإجمالي</span>
                    <span dir="ltr" className="font-mono-nums text-[#C5A46D]">
                      {formatMoney(
                        cart.reduce((s, it) => s + it.product.selling_price * it.quantity, 0),
                        symbol,
                        dp
                      )}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCartOpen(false);
                      setCartCheckoutOpen(true);
                    }}
                    className="min-h-[44px] w-full rounded-xl luxury-burgundy py-3 text-xs sm:text-sm font-semibold text-[#F3F1EF] cursor-pointer"
                  >
                    الانتقال إلى إتمام الطلب
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {quickBuyProduct ? (
          <QuickBuySheet
            product={quickBuyProduct}
            settings={settings}
            paymentMethods={paymentMethods}
            currentUser={user}
            cartEnabled={cartEnabled}
            onClose={() => setQuickBuyProduct(null)}
            onOpenFullDetail={(p) => {
              setQuickBuyProduct(null);
              openProductDetail(p);
            }}
            onAddToCart={(product, quantity, customerInputs) => {
              addItemToCart(product, quantity, customerInputs, false);
            }}
            onRequireLogin={() => {
              setQuickBuyProduct(null);
              setAuthMode('login');
              setPage('auth');
            }}
            onOpenWallet={() => {
              setQuickBuyProduct(null);
              requireAuthAndGo('wallet', { walletTab: 'topups' });
            }}
            onOrderComplete={(orderId) => {
              setQuickBuyProduct(null);
              setHighlightedOrderId(orderId);
              setPage('orders');
              void loadSession();
            }}
            onRefreshSession={loadSession}
            onNotify={addToast}
          />
        ) : null}

        {cartCheckoutOpen && cart.length > 0 ? (
          <CartCheckoutModal
            items={cart}
            settings={settings}
            paymentMethods={paymentMethods}
            currentUser={user}
            onClose={() => setCartCheckoutOpen(false)}
            onRequireLogin={() => {
              setCartCheckoutOpen(false);
              setAuthMode('login');
              setPage('auth');
            }}
            onOpenWallet={() => {
              setCartCheckoutOpen(false);
              setWalletTab('topups');
              setPage('wallet');
            }}
            onCheckoutSuccess={(firstOrderId) => {
              setCart([]);
              setCartCheckoutOpen(false);
              setHighlightedOrderId(firstOrderId);
              setPage('orders');
              addToast('success', 'تم إرسال طلبات السلة بنجاح');
              void loadSession();
            }}
          />
        ) : null}

        {/* ================= NOTIFICATIONS DRAWER ================= */}
        {notifOpen ? (
          <div className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end bg-black/75 backdrop-blur-sm">
            <div className="animate-sheet-up flex max-h-[88vh] sm:max-h-full sm:h-full w-full sm:max-w-md flex-col rounded-t-3xl sm:rounded-none border-t sm:border-t-0 sm:border-r border-white/[0.08] bg-[#141417] p-5 sm:p-6 pb-safe">
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
                <h2 className="text-lg font-bold text-[#F3F1EF]">الإشعارات</h2>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch('/api/notifications/read-all', { method: 'POST' });
                      await loadNotifications();
                    }}
                    className="min-h-[40px] px-2 text-xs text-[#C5A46D] hover:text-[#F3F1EF] cursor-pointer"
                  >
                    تحديد الكل كمقروء
                  </button>
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    aria-label="إغلاق الإشعارات"
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.08] text-[#9A989E] cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto py-4 space-y-2.5">
                {notifications.length === 0 ? (
                  <p className="py-12 text-center text-sm text-[#9A989E]">لا توجد إشعارات حالياً</p>
                ) : (
                  notifications.map((n) => (
                    <div
                      key={n.id}
                      onClick={async () => {
                        if (!n.is_read) {
                          await apiFetch(`/api/notifications/${n.id}/read`, { method: 'POST' });
                          await loadNotifications();
                        }
                        if (n.related_order_id && user?.role === 'customer') {
                          setNotifOpen(false);
                          setHighlightedOrderId(n.related_order_id);
                          setPage('orders');
                        }
                      }}
                      className={`rounded-2xl border p-3.5 text-xs cursor-pointer transition-colors ${
                        n.is_read
                          ? 'border-white/[0.05] bg-[#0B0B0D] text-[#9A989E]'
                          : 'border-[#C5A46D]/45 bg-[#35101B]/30 text-[#F3F1EF]'
                      }`}
                    >
                      <p className="font-semibold text-[#F3F1EF]">{n.title}</p>
                      <p className="mt-1 leading-relaxed">{n.message}</p>
                      <p className="mt-2 font-mono-nums text-[10px] text-[#9A989E]">{n.created_at}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        ) : null}

        {supportOpen ? <SupportModal settings={settings} onClose={() => setSupportOpen(false)} /> : null}

        {legalModal ? (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 sm:p-4 backdrop-blur-md">
            <div className="animate-sheet-up w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border border-white/[0.09] bg-[#141417] p-6 pb-safe space-y-4">
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                <h2 className="text-lg font-bold text-[#F3F1EF]">
                  {legalModal === 'privacy'
                    ? 'سياسة الخصوصية'
                    : legalModal === 'terms'
                      ? 'شروط الاستخدام'
                      : 'سياسة الاسترجاع'}
                </h2>
                <button
                  type="button"
                  onClick={() => setLegalModal(null)}
                  aria-label="إغلاق"
                  className="flex h-10 w-10 items-center justify-center rounded-xl p-1.5 text-[#9A989E] hover:text-[#F3F1EF] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="text-sm leading-relaxed text-[#9A989E]">
                {legalModal === 'privacy'
                  ? 'تحترم منصة IDLEB GAMS خصوصية بيانات العملاء وتلتزم بحماية جميع المعلومات الشخصية وإثباتات الدفع وتشفير كلمات المرور وعدم مشاركتها مع أي طرف ثالث غير مخول.'
                  : legalModal === 'terms'
                    ? 'يتحمل العميل مسؤولية التأكد من صحة معرف اللاعب أو بيانات الحساب المدخلة قبل إرسال الطلب. لا يتم تنفيذ أي طلب شحن قبل التحقق اليدوي من إيصال التحويل من الإدارة أو الدفع من المحفظة.'
                    : 'في حال فشل تنفيذ الشحن من مزود الخدمة أو عدم إمكانية التسليم، يحق للعميل استرجاع المبلغ كاملاً إلى محفظته أو إعادة التنفيذ وفق مراجعة فريق الدعم الفني.'}
              </p>
            </div>
          </div>
        ) : null}
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </div>
    </>
  );
}
