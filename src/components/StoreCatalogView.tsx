import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpDown, RefreshCw, Search, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { filterAndSortProducts } from '../lib/storeUtils';
import type { Category, Product, SortOption, StoreProductsResponse } from '../types';
import { ProductCard } from './ProductCard';

interface StoreCatalogViewProps {
  categories: Category[];
  products: Product[];
  favoriteIds: number[];
  selectedCategoryId: number | null;
  searchQuery: string;
  onlyOffers: boolean;
  onlyAvailable: boolean;
  sort: SortOption;
  currencySymbol: string;
  decimalPlaces: number;
  autoFocusSearch?: boolean;
  onSelectCategory: (catId: number | null) => void;
  onChangeSearch: (q: string) => void;
  onToggleOffers: (val: boolean) => void;
  onToggleAvailable: (val: boolean) => void;
  onChangeSort: (sort: SortOption) => void;
  onToggleFavorite: (productId: number) => void;
  onOpenProduct: (product: Product) => void;
  onQuickBuy: (product: Product) => void;
}

const PAGE_LIMIT = 24;

export function StoreCatalogView({
  categories,
  products,
  favoriteIds,
  selectedCategoryId,
  searchQuery,
  onlyOffers,
  onlyAvailable,
  sort,
  currencySymbol,
  decimalPlaces,
  autoFocusSearch = false,
  onSelectCategory,
  onChangeSearch,
  onToggleOffers,
  onToggleAvailable,
  onChangeSort,
  onToggleFavorite,
  onOpenProduct,
  onQuickBuy,
}: StoreCatalogViewProps) {
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  // Debounced text search for API scalability
  const [debouncedSearch, setDebouncedSearch] = useState(searchQuery);
  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(searchQuery), 240);
    return () => window.clearTimeout(t);
  }, [searchQuery]);

  const searchInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (autoFocusSearch) {
      searchInputRef.current?.focus();
    }
  }, [autoFocusSearch]);

  const [page, setPage] = useState(1);
  const [items, setItems] = useState<Product[]>([]);
  const [total, setTotal] = useState(products.length);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [fetchError, setFetchError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  // Instant local fallback slice while network responds or if filters match initial cache
  const localFallback = useMemo(
    () =>
      filterAndSortProducts(products, {
        categoryId: selectedCategoryId,
        search: debouncedSearch,
        onlyOffers,
        onlyAvailable,
        minPrice: minPrice.trim() !== '' ? Number(minPrice) : null,
        maxPrice: maxPrice.trim() !== '' ? Number(maxPrice) : null,
        sort,
      }),
    [products, selectedCategoryId, debouncedSearch, onlyOffers, onlyAvailable, minPrice, maxPrice, sort]
  );

  // Reset to page 1 when filters change
  useEffect(() => {
    setPage(1);
  }, [selectedCategoryId, debouncedSearch, onlyOffers, onlyAvailable, minPrice, maxPrice, sort]);

  useEffect(() => {
    const controller = new AbortController();
    const isFirstPage = page === 1;
    if (isFirstPage) setLoading(true);
    else setLoadingMore(true);
    setFetchError('');

    const params = new URLSearchParams();
    params.set('page', String(page));
    params.set('limit', String(PAGE_LIMIT));
    params.set('sort', sort);
    if (selectedCategoryId) params.set('category_id', String(selectedCategoryId));
    if (debouncedSearch.trim()) params.set('search', debouncedSearch.trim());
    if (onlyOffers) params.set('only_offers', 'true');
    if (onlyAvailable) params.set('only_available', 'true');
    if (minPrice.trim() !== '' && Number.isFinite(Number(minPrice))) {
      params.set('min_price', minPrice.trim());
    }
    if (maxPrice.trim() !== '' && Number.isFinite(Number(maxPrice))) {
      params.set('max_price', maxPrice.trim());
    }

    apiFetch<StoreProductsResponse>(`/api/store/products?${params.toString()}`, {
      signal: controller.signal,
    })
      .then((res) => {
        setItems((prev) => {
          if (page === 1) return res.items;
          const seen = new Set(prev.map((x) => x.id));
          return [...prev, ...res.items.filter((x) => !seen.has(x.id))];
        });
        setTotal(res.total);
        setHasMore(res.hasMore);
      })
      .catch((err) => {
        if (err instanceof Error && err.name === 'AbortError') return;
        setFetchError(err instanceof Error ? err.message : 'تعذر تحميل المنتجات');
      })
      .finally(() => {
        setLoading(false);
        setLoadingMore(false);
      });

    return () => controller.abort();
  }, [
    page,
    selectedCategoryId,
    debouncedSearch,
    onlyOffers,
    onlyAvailable,
    minPrice,
    maxPrice,
    sort,
    reloadTick,
  ]);

  const displayedItems = items.length > 0 || !loading ? items : localFallback.slice(0, PAGE_LIMIT);
  const activeCategory = categories.find((c) => c.id === selectedCategoryId);

  function resetAllFilters() {
    onSelectCategory(null);
    onChangeSearch('');
    onToggleOffers(false);
    onToggleAvailable(false);
    setMinPrice('');
    setMaxPrice('');
  }

  return (
    <div className="space-y-4 sm:space-y-5 pb-10">
      {/* Compact Search & Filter Header */}
      <div className="surface-card rounded-2xl p-3.5 sm:p-5 space-y-3.5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-baseline justify-between gap-3">
            <h1 className="text-lg sm:text-xl font-bold text-[#F3F1EF]">
              {onlyOffers
                ? 'العروض والخصومات'
                : activeCategory
                  ? activeCategory.name
                  : 'المتجر الرقمي'}
            </h1>
            <span className="font-mono-nums text-xs text-[#9A989E]">
              {total} منتج
            </span>
          </div>

          <div className="flex items-center gap-2 w-full md:w-auto">
            <div className="relative flex-1 md:w-72">
              <Search className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#9A989E]" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => onChangeSearch(e.target.value)}
                placeholder="ابحث عن لعبة، تطبيق، أو بطاقة..."
                aria-label="ابحث في المتجر"
                className="w-full rounded-xl border border-white/[0.09] bg-[#0B0B0D] py-2 pr-9 pl-8 text-xs sm:text-sm text-[#F3F1EF] placeholder-[#9A989E]/70 outline-none focus:border-[#C5A46D]"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => onChangeSearch('')}
                  aria-label="مسح البحث"
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#9A989E] hover:text-[#F3F1EF] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>

            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              aria-expanded={showFilters}
              aria-label="خيارات التصفية"
              className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium cursor-pointer transition-colors ${
                showFilters || minPrice || maxPrice
                  ? 'border-[#C5A46D]/60 bg-[#35101B]/60 text-[#F3F1EF]'
                  : 'border-white/[0.09] bg-[#0B0B0D] text-[#9A989E] hover:text-[#F3F1EF]'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#C5A46D]" />
              <span className="hidden sm:inline">السعر</span>
            </button>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          <button
            type="button"
            onClick={() => {
              onSelectCategory(null);
              onToggleOffers(false);
            }}
            className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              selectedCategoryId === null && !onlyOffers
                ? 'luxury-burgundy text-[#F3F1EF]'
                : 'border border-white/[0.08] bg-[#0B0B0D] text-[#9A989E] hover:text-[#F3F1EF]'
            }`}
          >
            الكل
          </button>

          {categories.map((cat) => {
            const active = selectedCategoryId === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  onSelectCategory(cat.id);
                  onToggleOffers(false);
                }}
                className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'luxury-burgundy text-[#F3F1EF]'
                    : 'border border-white/[0.08] bg-[#0B0B0D] text-[#9A989E] hover:text-[#F3F1EF]'
                }`}
              >
                {cat.name}
              </button>
            );
          })}
        </div>

        {/* Secondary Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onToggleOffers(!onlyOffers)}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                onlyOffers
                  ? 'border border-[#C5A46D]/50 bg-[#35101B]/70 text-[#C5A46D]'
                  : 'border border-white/[0.08] bg-[#0B0B0D] text-[#9A989E] hover:text-[#F3F1EF]'
              }`}
            >
              <Sparkles className="h-3 w-3" />
              <span>العروض</span>
            </button>

            <button
              type="button"
              onClick={() => onToggleAvailable(!onlyAvailable)}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                onlyAvailable
                  ? 'border border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : 'border border-white/[0.08] bg-[#0B0B0D] text-[#9A989E] hover:text-[#F3F1EF]'
              }`}
            >
              <span>المتوفر فقط</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <ArrowUpDown className="h-3.5 w-3.5 text-[#C5A46D]" />
            <select
              value={sort}
              onChange={(e) => onChangeSort(e.target.value as SortOption)}
              aria-label="ترتيب المنتجات"
              className="rounded-lg border border-white/[0.09] bg-[#0B0B0D] px-2.5 py-1 text-[11px] sm:text-xs text-[#F3F1EF] outline-none focus:border-[#C5A46D]"
            >
              <option value="popular">الأكثر طلباً</option>
              <option value="newest">الأحدث</option>
              <option value="price_asc">الأقل سعراً</option>
              <option value="price_desc">الأعلى سعراً</option>
            </select>
          </div>
        </div>

        {/* Collapsible Price Range Filter */}
        {showFilters ? (
          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 border-t border-white/[0.06] pt-3 text-xs">
            <div className="flex items-center gap-1.5">
              <label className="text-[11px] text-[#9A989E] shrink-0">من ({currencySymbol})</label>
              <input
                type="number"
                min="0"
                step="0.5"
                dir="ltr"
                value={minPrice}
                onChange={(e) => setMinPrice(e.target.value)}
                placeholder="0"
                className="w-full sm:w-24 rounded-lg border border-white/[0.09] bg-[#0B0B0D] px-2.5 py-1.5 font-mono-nums text-xs text-[#F3F1EF] outline-none focus:border-[#C5A46D]"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <label className="text-[11px] text-[#9A989E] shrink-0">إلى ({currencySymbol})</label>
              <input
                type="number"
                min="0"
                step="0.5"
                dir="ltr"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                placeholder="100"
                className="w-full sm:w-24 rounded-lg border border-white/[0.09] bg-[#0B0B0D] px-2.5 py-1.5 font-mono-nums text-xs text-[#F3F1EF] outline-none focus:border-[#C5A46D]"
              />
            </div>
            {(minPrice || maxPrice) ? (
              <button
                type="button"
                onClick={() => {
                  setMinPrice('');
                  setMaxPrice('');
                }}
                className="col-span-2 sm:col-span-1 text-[11px] text-[#C5A46D] hover:underline cursor-pointer"
              >
                مسح السعر
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Error Banner */}
      {fetchError ? (
        <div className="surface-card flex items-center justify-between gap-3 rounded-xl border-rose-500/30 p-3.5 text-xs text-rose-200">
          <span>{fetchError}</span>
          <button
            type="button"
            onClick={() => setReloadTick((n) => n + 1)}
            className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-3 py-1.5 text-xs text-[#F3F1EF] cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>إعادة المحاولة</span>
          </button>
        </div>
      ) : null}

      {/* Product Grid */}
      {loading && items.length === 0 ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5 sm:gap-3.5">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
            <div
              key={n}
              className="h-52 animate-pulse rounded-xl border border-white/[0.07] bg-[#141417]"
            />
          ))}
        </div>
      ) : displayedItems.length === 0 ? (
        <div className="surface-card rounded-2xl p-8 sm:p-10 text-center space-y-3">
          <p className="text-sm sm:text-base font-bold text-[#F3F1EF]">
            لا توجد منتجات مطابقة لخيارات البحث
          </p>
          <p className="text-xs text-[#9A989E]">جرّب إزالة الفلاتر أو البحث بكلمة أخرى.</p>
          <button
            type="button"
            onClick={resetAllFilters}
            className="mt-1 inline-flex min-h-[38px] items-center justify-center rounded-xl luxury-burgundy px-4 py-2 text-xs font-semibold text-[#F3F1EF] cursor-pointer"
          >
            إعادة ضبط الفلاتر
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5 sm:gap-3.5">
            {displayedItems.map((p) => (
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

          {hasMore ? (
            <div className="flex justify-center pt-3">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[#C5A46D]/35 bg-[#141417] px-6 py-2 text-xs font-semibold text-[#F3F1EF] hover:border-[#C5A46D] disabled:opacity-50 cursor-pointer"
              >
                {loadingMore ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin text-[#C5A46D]" />
                ) : null}
                <span>
                  {loadingMore
                    ? 'جارٍ التحميل...'
                    : `تحميل المزيد (${displayedItems.length} / ${total})`}
                </span>
              </button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
