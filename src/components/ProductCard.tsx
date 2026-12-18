import { Heart, ShoppingBag } from 'lucide-react';
import type { Product } from '../types';
import { formatMoney } from '../lib/api';
import { computeDiscountPercent } from '../lib/storeUtils';
import { SmartImage } from './LuxuryFallbackVisual';

interface ProductCardProps {
  product: Product;
  currencySymbol: string;
  decimalPlaces: number;
  isFavorite?: boolean;
  onToggleFavorite?: (productId: number) => void;
  onOpenProduct: (product: Product) => void;
  onQuickBuy?: (product: Product) => void;
}

export function ProductCard({
  product,
  currencySymbol,
  decimalPlaces,
  isFavorite = false,
  onToggleFavorite,
  onOpenProduct,
  onQuickBuy,
}: ProductCardProps) {
  const discountPct = computeDiscountPercent(product.selling_price, product.compare_at_price);
  const hasComparePrice = discountPct > 0 && Number(product.compare_at_price) > product.selling_price;
  const available = Boolean(product.is_available);

  return (
    <article
      data-testid={`product-card-${product.id}`}
      className="group surface-card surface-card-hover flex min-w-0 flex-col overflow-hidden rounded-xl sm:rounded-2xl"
    >
      {/* Product Visual */}
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#0E0E11]">
        <button
          type="button"
          onClick={() => onOpenProduct(product)}
          aria-label={`عرض تفاصيل ${product.name}`}
          className="block h-full w-full cursor-pointer text-right"
        >
          <SmartImage
            src={product.image_url}
            alt={product.name}
            fallbackTitle={product.name}
            className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#141417]/80 via-transparent to-transparent" />
        </button>

        {/* Discount tag only when discounted/offer */}
        {discountPct > 0 ? (
          <span className="pointer-events-none absolute top-2 right-2 rounded-md border border-[#C5A46D]/45 bg-[#35101B]/90 px-1.5 py-0.5 font-mono-nums text-[10px] font-semibold text-[#C5A46D]">
            -{discountPct}%
          </span>
        ) : product.offer_badge ? (
          <span className="pointer-events-none absolute top-2 right-2 max-w-[90px] truncate rounded-md border border-[#C5A46D]/35 bg-[#141417]/90 px-1.5 py-0.5 text-[10px] font-medium text-[#C5A46D]">
            {product.offer_badge}
          </span>
        ) : null}

        {onToggleFavorite ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(product.id);
            }}
            aria-label={isFavorite ? `إزالة ${product.name} من المفضلة` : `إضافة ${product.name} إلى المفضلة`}
            className={`absolute top-2 left-2 flex h-7 w-7 items-center justify-center rounded-lg border backdrop-blur-md transition-colors cursor-pointer ${
              isFavorite
                ? 'border-[#C5A46D]/55 bg-[#35101B]/90 text-[#C5A46D]'
                : 'border-white/15 bg-black/55 text-[#F3F1EF]/75 hover:border-[#C5A46D]/45 hover:text-[#F3F1EF]'
            }`}
          >
            <Heart className={`h-3.5 w-3.5 ${isFavorite ? 'fill-current' : ''}`} />
          </button>
        ) : null}
      </div>

      {/* Compact Product Body */}
      <div className="flex flex-1 flex-col p-2.5 sm:p-3">
        <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-[11px] text-[#9A989E]">
          <span className="truncate">{product.category_name || 'خدمات رقمية'}</span>
          <span className={`shrink-0 font-medium ${available ? 'text-emerald-400' : 'text-rose-400'}`}>
            {available ? 'متاح' : 'نفذت'}
          </span>
        </div>

        <button
          type="button"
          onClick={() => onOpenProduct(product)}
          className="mt-1 text-right text-xs sm:text-[13px] font-bold leading-snug text-[#F3F1EF] hover:text-[#C5A46D] transition-colors line-clamp-1 cursor-pointer"
        >
          {product.name}
        </button>

        {/* Price & Direct Action */}
        <div className="mt-auto flex items-center justify-between gap-1.5 border-t border-white/[0.06] pt-2.5 mt-2.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-1.5">
              <span
                dir="ltr"
                className="font-mono-nums text-xs sm:text-sm font-bold text-[#F3F1EF] tabular-nums"
              >
                {formatMoney(product.selling_price, currencySymbol, decimalPlaces)}
              </span>
              {hasComparePrice ? (
                <span
                  dir="ltr"
                  className="font-mono-nums text-[10px] text-[#9A989E] line-through tabular-nums"
                >
                  {formatMoney(product.compare_at_price!, currencySymbol, decimalPlaces)}
                </span>
              ) : null}
            </div>
          </div>

          <button
            type="button"
            disabled={!available}
            onClick={() => {
              if (onQuickBuy) {
                onQuickBuy(product);
              } else {
                onOpenProduct(product);
              }
            }}
            aria-label={`شراء ${product.name}`}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg luxury-burgundy px-2.5 py-1.5 text-[11px] font-semibold text-[#F3F1EF] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
          >
            <ShoppingBag className="h-3 w-3 text-[#C5A46D]" />
            <span>{available ? 'شراء' : 'نفذت'}</span>
          </button>
        </div>
      </div>
    </article>
  );
}
