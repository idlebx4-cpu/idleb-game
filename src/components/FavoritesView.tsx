import { ArrowRight, Heart } from 'lucide-react';
import type { Product } from '../types';
import { ProductCard } from './ProductCard';

interface FavoritesViewProps {
  products: Product[];
  favoriteIds: number[];
  isLoggedIn: boolean;
  currencySymbol: string;
  decimalPlaces: number;
  onToggleFavorite: (productId: number) => void;
  onOpenProduct: (product: Product) => void;
  onQuickBuy: (product: Product) => void;
  onBrowseStore: () => void;
  onRequireLogin: () => void;
}

export function FavoritesView({
  products,
  favoriteIds,
  isLoggedIn,
  currencySymbol,
  decimalPlaces,
  onToggleFavorite,
  onOpenProduct,
  onQuickBuy,
  onBrowseStore,
  onRequireLogin,
}: FavoritesViewProps) {
  const favoriteProducts = products.filter((p) => favoriteIds.includes(p.id));

  return (
    <div className="space-y-5 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#F3F1EF]">المنتجات المفضلة</h1>
        </div>
        <button
          type="button"
          onClick={onBrowseStore}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#141417] px-3.5 py-1.5 text-xs font-semibold text-[#F3F1EF] hover:border-[#C5A46D]/40 cursor-pointer"
        >
          <ArrowRight className="h-3.5 w-3.5 text-[#C5A46D]" />
          <span>تصفح المتجر</span>
        </button>
      </div>

      {!isLoggedIn ? (
        <div className="surface-card rounded-2xl p-8 text-center space-y-3">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-[#C5A46D]/30 bg-[#35101B]/60 text-[#C5A46D]">
            <Heart className="h-5 w-5" />
          </div>
          <h2 className="text-base font-bold text-[#F3F1EF]">سجّل دخولك لحفظ مفضلتك</h2>
          <p className="mx-auto max-w-md text-xs text-[#9A989E]">
            احفظ الألعاب والبطاقات المفضلة لديك في حسابك للوصول السريع والشراء الفوري.
          </p>
          <button
            type="button"
            onClick={onRequireLogin}
            className="min-h-[38px] rounded-xl luxury-burgundy px-5 py-2 text-xs font-semibold text-[#F3F1EF] cursor-pointer"
          >
            تسجيل الدخول
          </button>
        </div>
      ) : favoriteProducts.length === 0 ? (
        <div className="surface-card rounded-2xl p-8 text-center space-y-3">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-white/[0.08] bg-[#0B0B0D] text-[#9A989E]">
            <Heart className="h-5 w-5" />
          </div>
          <h2 className="text-base font-bold text-[#F3F1EF]">قائمة المفضلة فارغة حالياً</h2>
          <p className="text-xs text-[#9A989E]">اضغط على أيقونة القلب في أي منتج لإضافته هنا.</p>
          <button
            type="button"
            onClick={onBrowseStore}
            className="min-h-[38px] rounded-xl luxury-burgundy px-5 py-2 text-xs font-semibold text-[#F3F1EF] cursor-pointer"
          >
            استكشف المنتجات
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
          {favoriteProducts.map((p) => (
            <ProductCard
              key={p.id}
              product={p}
              currencySymbol={currencySymbol}
              decimalPlaces={decimalPlaces}
              isFavorite
              onToggleFavorite={onToggleFavorite}
              onOpenProduct={onOpenProduct}
              onQuickBuy={onQuickBuy}
            />
          ))}
        </div>
      )}
    </div>
  );
}
