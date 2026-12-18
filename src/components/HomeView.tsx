import { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Clock,
  CreditCard,
  Headphones,
  Layers,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  Sparkles,
  Wallet,
  Zap,
} from 'lucide-react';
import type { Category, Product, StoreSettings } from '../types';
import { findCategoryByKind, isOfferProduct } from '../lib/storeUtils';
import { ProductCard } from './ProductCard';
import { SmartImage } from './LuxuryFallbackVisual';

interface HomeViewProps {
  settings: StoreSettings;
  categories: Category[];
  products: Product[];
  favoriteIds: number[];
  currencySymbol: string;
  decimalPlaces: number;
  onToggleFavorite: (productId: number) => void;
  onOpenProduct: (product: Product) => void;
  onQuickBuy: (product: Product) => void;
  onBrowseStore: (opts?: { categoryId?: number | null; onlyOffers?: boolean }) => void;
  onOpenSupport: () => void;
}

const HERO_FALLBACK = '/src/assets/images/hero_luxury_esports_1797412707462.jpg';

const FAQ_ITEMS = [
  {
    q: 'كم يستغرق تنفيذ طلب شحن الألعاب والتطبيقات؟',
    a: 'الطلبات المدفوعة عبر رصيد المحفظة تُنفذ مباشرة وبشكل آلي للمنتجات المتصلة بالخادم خلال ثوانٍ، بينما تُراجع طلبات شام كاش وتُعتمد بسرعة على مدار اليوم.',
  },
  {
    q: 'كيف أشحن رصيد محفظتي عبر شام كاش؟',
    a: 'افتح قسم المحفظة، امسح باركود شام كاش أو انسخ رقم الحساب، حوّل المبلغ ثم أرفق صورة الإيصال ليُضاف الرصيد فور المراجعة.',
  },
  {
    q: 'هل يمكنني متابعة حالة طلبي خطوة بخطوة؟',
    a: 'نعم، يوفر قسم طلباتي سجلّاً دقيقاً لكل طلب وحالة الدفع والتنفيذ مع إشعارات فورية عند كل تحديث.',
  },
  {
    q: 'ماذا أفعل إذا أدخلت معرف لاعب خاطئ أو احتجت مساعدة؟',
    a: 'تواصل مباشرة مع فريق الدعم الفني عبر نافذة الدعم مع إرسال رقم الطلب المرجعي.',
  },
];

export function HomeView({
  settings,
  categories,
  products,
  favoriteIds,
  currencySymbol,
  decimalPlaces,
  onToggleFavorite,
  onOpenProduct,
  onQuickBuy,
  onBrowseStore,
  onOpenSupport,
}: HomeViewProps) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const heroImage = settings.hero_image?.trim() || HERO_FALLBACK;
  const gamesCat = findCategoryByKind(categories, 'games');
  const appsCat = findCategoryByKind(categories, 'apps');

  const bestsellingGames = products
    .filter((p) => (gamesCat ? p.category_id === gamesCat.id : true))
    .sort((a, b) => Number(b.is_bestseller) - Number(a.is_bestseller) || a.sort_order - b.sort_order)
    .slice(0, 4);

  const popularApps = products
    .filter((p) => (appsCat ? p.category_id === appsCat.id : !gamesCat || p.category_id !== gamesCat.id))
    .sort((a, b) => Number(b.is_featured) - Number(a.is_featured) || a.sort_order - b.sort_order)
    .slice(0, 4);

  const latestProducts = [...products]
    .sort((a, b) => b.id - a.id)
    .slice(0, 4);

  const offerProducts = products.filter((p) => isOfferProduct(p)).slice(0, 4);

  const homeCategories = categories.filter((c) => c.show_on_home !== 0).slice(0, 6);

  return (
    <div className="space-y-8 sm:space-y-12 pb-8">
      {/* 1. COMPACT CINEMATIC HERO */}
      <section className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#141417]">
        <div className="relative min-h-[210px] sm:min-h-[270px] lg:min-h-[300px] w-full overflow-hidden">
          <SmartImage
            src={heroImage}
            alt={settings.site_name}
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B0B0D] via-[#0B0B0D]/75 to-[#0B0B0D]/30" />
          <div className="absolute inset-0 bg-gradient-to-l from-[#0B0B0D]/90 via-[#0B0B0D]/45 to-transparent" />

          <div className="relative z-10 flex min-h-[210px] sm:min-h-[270px] lg:min-h-[300px] items-end sm:items-center">
            <div className="w-full p-4 sm:p-8 lg:p-10">
              <div className="max-w-xl space-y-2.5 sm:space-y-3.5">
                <p className="text-[11px] font-semibold tracking-wider text-[#C5A46D]">
                  {settings.site_name} · شحن رقمي فوري
                </p>
                <h1 className="text-xl sm:text-3xl lg:text-4xl font-extrabold leading-tight text-[#F3F1EF]">
                  {settings.hero_title || 'اشحن ألعابك وتطبيقاتك بمعايير فاخرة وسرعة فورية'}
                </h1>
                <p className="max-w-xl text-xs sm:text-sm leading-relaxed text-[#9A989E] line-clamp-2">
                  {settings.hero_subtitle ||
                    'منصة رقمية متكاملة لشحن شدات الألعاب، رصيد التطبيقات، والبطاقات الرقمية عبر المحفظة الإلكترونية وشام كاش.'}
                </p>
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => onBrowseStore({})}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl luxury-burgundy px-4 py-2 text-xs font-semibold text-[#F3F1EF] cursor-pointer"
                  >
                    <span>استكشف المتجر</span>
                    <ArrowLeft className="h-3.5 w-3.5 text-[#C5A46D]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onBrowseStore({ onlyOffers: true })}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#C5A46D]/35 bg-[#0B0B0D]/80 px-4 py-2 text-xs font-semibold text-[#F3F1EF] hover:border-[#C5A46D] transition-colors cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[#C5A46D]" />
                    <span>العروض</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. HORIZONTAL MAIN CATEGORIES STRIP */}
      {homeCategories.length > 0 ? (
        <section className="space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base sm:text-lg font-bold text-[#F3F1EF]">أقسام المتجر</h2>
            <button
              type="button"
              onClick={() => onBrowseStore({})}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#C5A46D] hover:text-[#F3F1EF] cursor-pointer"
            >
              <span>عرض الكل</span>
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
            {homeCategories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => onBrowseStore({ categoryId: cat.id })}
                className="group surface-card surface-card-hover flex items-center gap-2.5 overflow-hidden rounded-xl p-2 text-right cursor-pointer"
              >
                <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-[#0B0B0D]">
                  <SmartImage
                    src={cat.image_url}
                    alt={cat.name}
                    fallbackTitle={cat.name}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-[#F3F1EF] group-hover:text-[#C5A46D] transition-colors">
                    {cat.name}
                  </p>
                  {typeof cat.product_count === 'number' ? (
                    <p className="font-mono-nums text-[10px] text-[#9A989E]">
                      {cat.product_count} منتج
                    </p>
                  ) : null}
                </div>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {/* 3. BESTSELLING GAMES */}
      {bestsellingGames.length > 0 ? (
        <section className="space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base sm:text-lg font-bold text-[#F3F1EF]">الألعاب الأكثر مبيعاً</h2>
            <button
              type="button"
              onClick={() => onBrowseStore({ categoryId: gamesCat?.id ?? null })}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#C5A46D] hover:text-[#F3F1EF] cursor-pointer"
            >
              <span>متجر الألعاب</span>
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
            {bestsellingGames.map((p) => (
              <ProductCard
                key={p.id}
                product={p}
                currencySymbol={currencySymbol}
                decimalPlaces={decimalPlaces}
                isFavorite={favoriteIds.includes(p.id)}
                onToggleFavorite={onToggleFavorite}
                onOpenProduct={onOpenProduct}
                onQuickBuy={onQuickBuy}
              />
            ))}
          </div>
        </section>
      ) : null}

      {/* 4. MOST REQUESTED APPS */}
      {popularApps.length > 0 ? (
        <section className="space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base sm:text-lg font-bold text-[#F3F1EF]">التطبيقات والبطاقات</h2>
            <button
              type="button"
              onClick={() => onBrowseStore({ categoryId: appsCat?.id ?? null })}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#C5A46D] hover:text-[#F3F1EF] cursor-pointer"
            >
              <span>تصفح المزيد</span>
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
            {popularApps.map((p) => (
              <ProductCard
                key={p.id}
                product={p}
                currencySymbol={currencySymbol}
                decimalPlaces={decimalPlaces}
                isFavorite={favoriteIds.includes(p.id)}
                onToggleFavorite={onToggleFavorite}
                onOpenProduct={onOpenProduct}
                onQuickBuy={onQuickBuy}
              />
            ))}
          </div>
        </section>
      ) : null}

      {/* 5. OFFERS & DISCOUNTS */}
      {offerProducts.length > 0 ? (
        <section className="rounded-2xl border border-[#C5A46D]/20 bg-gradient-to-b from-[#161215] to-[#111114] p-3.5 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base sm:text-lg font-bold text-[#F3F1EF]">العروض والخصومات</h2>
            <button
              type="button"
              onClick={() => onBrowseStore({ onlyOffers: true })}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#C5A46D] hover:text-[#F3F1EF] cursor-pointer"
            >
              <span>كل العروض</span>
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
            {offerProducts.map((p) => (
              <ProductCard
                key={p.id}
                product={p}
                currencySymbol={currencySymbol}
                decimalPlaces={decimalPlaces}
                isFavorite={favoriteIds.includes(p.id)}
                onToggleFavorite={onToggleFavorite}
                onOpenProduct={onOpenProduct}
                onQuickBuy={onQuickBuy}
              />
            ))}
          </div>
        </section>
      ) : null}

      {/* 6. LATEST PRODUCTS */}
      {latestProducts.length > 0 ? (
        <section className="space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base sm:text-lg font-bold text-[#F3F1EF]">أحدث المنتجات</h2>
            <button
              type="button"
              onClick={() => onBrowseStore({})}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#C5A46D] hover:text-[#F3F1EF] cursor-pointer"
            >
              <span>تصفح المتجر</span>
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
            {latestProducts.map((p) => (
              <ProductCard
                key={p.id}
                product={p}
                currencySymbol={currencySymbol}
                decimalPlaces={decimalPlaces}
                isFavorite={favoriteIds.includes(p.id)}
                onToggleFavorite={onToggleFavorite}
                onOpenProduct={onOpenProduct}
                onQuickBuy={onQuickBuy}
              />
            ))}
          </div>
        </section>
      ) : null}

      {/* 7. COMPACT PLATFORM ADVANTAGES + HOW IT WORKS */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-6 surface-card rounded-2xl p-4 sm:p-5 space-y-3.5">
          <h2 className="text-base font-bold text-[#F3F1EF]">مميزات المنصة</h2>
          <div className="grid grid-cols-2 gap-2.5">
            {[
              { icon: Zap, title: 'تنفيذ سريع ودقيق', desc: 'شحن مباشر وفوري خلال دقائق.' },
              { icon: ShieldCheck, title: 'أمان وموثوقية', desc: 'حماية كاملة ومنع تكرار الخصم.' },
              { icon: Wallet, title: 'محفظة وشام كاش', desc: 'شحن المحفظة والدفع بضغطة زر.' },
              { icon: Headphones, title: 'دعم متواصل', desc: 'متابعة مباشرة لجميع طلباتك.' },
            ].map((feat) => {
              const Icon = feat.icon;
              return (
                <div key={feat.title} className="rounded-xl border border-white/[0.06] bg-[#0B0B0D] p-3 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <Icon className="h-4 w-4 shrink-0 text-[#C5A46D]" />
                    <h3 className="text-xs font-bold text-[#F3F1EF]">{feat.title}</h3>
                  </div>
                  <p className="text-[11px] leading-relaxed text-[#9A989E]">{feat.desc}</p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-6 surface-card rounded-2xl p-4 sm:p-5 space-y-3.5">
          <h2 className="text-base font-bold text-[#F3F1EF]">طريقة الشحن</h2>
          <div className="grid grid-cols-2 gap-2.5">
            {[
              { step: '01', icon: Layers, title: 'اختر الباقة', desc: 'حدد اللعبة أو التطبيق المطلوب.' },
              { step: '02', icon: Lock, title: 'أدخل البيانات', desc: 'أدخل معرف اللاعب أو الحساب.' },
              { step: '03', icon: CreditCard, title: 'ادفع بأمان', desc: 'من رصيد المحفظة أو شام كاش.' },
              { step: '04', icon: CheckCircle2, title: 'استلم الشحن', desc: 'تنفيذ سريع وإشعار فوري.' },
            ].map((s) => {
              const Icon = s.icon;
              return (
                <div key={s.step} className="rounded-xl border border-white/[0.06] bg-[#0B0B0D] p-3 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono-nums text-[11px] font-bold text-[#C5A46D]">{s.step}</span>
                    <Icon className="h-3.5 w-3.5 text-[#9A989E]" />
                  </div>
                  <h3 className="text-xs font-bold text-[#F3F1EF]">{s.title}</h3>
                  <p className="text-[11px] leading-relaxed text-[#9A989E]">{s.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 8. COMPACT FAQ & SUPPORT */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-4 surface-card rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-[#F3F1EF]">
            <Clock className="h-4 w-4 text-[#C5A46D]" />
            <span>الأسئلة والدعم الفني</span>
          </div>
          <div className="space-y-1 text-xs text-[#9A989E]">
            <p className="flex items-center gap-2">
              <Mail className="h-3.5 w-3.5 text-[#C5A46D]" />
              <span dir="ltr">{settings.contact_email || 'support@idlebgams.com'}</span>
            </p>
            <p className="flex items-center gap-2">
              <Phone className="h-3.5 w-3.5 text-[#C5A46D]" />
              <span dir="ltr">{settings.contact_phone || '+963 900 000 000'}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenSupport}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-xl border border-[#C5A46D]/35 bg-[#35101B]/55 px-3.5 py-2 text-xs font-semibold text-[#F3F1EF] hover:border-[#C5A46D] cursor-pointer"
          >
            <Headphones className="h-3.5 w-3.5 text-[#C5A46D]" />
            <span>تواصل مع الدعم</span>
          </button>
        </div>

        <div className="lg:col-span-8 space-y-2">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q} className="surface-card rounded-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-right cursor-pointer"
                >
                  <span className="text-xs sm:text-sm font-bold text-[#F3F1EF]">{item.q}</span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-[#C5A46D] transition-transform duration-200 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen ? (
                  <div className="border-t border-white/[0.06] px-4 py-3 text-xs leading-relaxed text-[#9A989E]">
                    {item.a}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
