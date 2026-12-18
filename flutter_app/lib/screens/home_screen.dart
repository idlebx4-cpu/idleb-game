import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import '../core/theme.dart';
import '../models/models.dart';
import '../providers/app_state.dart';
import '../widgets/product_card.dart';

class HomeScreen extends StatelessWidget {
  final AppState appState;
  final void Function(ProductItem product) onOpenProduct;
  final void Function({int? categoryId, bool onlyOffers}) onBrowseStore;

  const HomeScreen({
    super.key,
    required this.appState,
    required this.onOpenProduct,
    required this.onBrowseStore,
  });

  @override
  Widget build(BuildContext context) {
    final products = appState.products;
    final categories = appState.categories.where((c) => c.showOnHome).toList();
    final gamesCat = appState.categories.where(
      (c) => c.slug.contains('game') || c.name.contains('ألعاب'),
    );
    final appsCat = appState.categories.where(
      (c) => c.slug.contains('app') || c.name.contains('تطبيق'),
    );
    final gamesCatId = gamesCat.isNotEmpty ? gamesCat.first.id : null;
    final appsCatId = appsCat.isNotEmpty ? appsCat.first.id : null;

    final bestsellingGames = products
        .where((p) => gamesCatId == null || p.categoryId == gamesCatId)
        .take(4)
        .toList();
    final popularApps = products
        .where((p) => appsCatId == null ? p.categoryId != gamesCatId : p.categoryId == appsCatId)
        .take(4)
        .toList();
    final offerProducts = products.where((p) => p.isOffer).take(4).toList();
    final latestProducts = [...products]..sort((a, b) => b.id.compareTo(a.id));

    return RefreshIndicator(
      color: LuxuryColors.gold,
      backgroundColor: LuxuryColors.bgSecondary,
      onRefresh: () async {
        await appState.loadBootstrap();
        await appState.loadSession();
      },
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 28),
        children: [
          // 1. Cinematic Hero
          Container(
            height: 250,
            decoration: BoxDecoration(
              color: LuxuryColors.bgSecondary,
              borderRadius: BorderRadius.circular(22),
              border: Border.all(color: LuxuryColors.hairline),
            ),
            clipBehavior: Clip.antiAlias,
            child: Stack(
              fit: StackFit.expand,
              children: [
                if (appState.heroImage.isNotEmpty)
                  CachedNetworkImage(
                    imageUrl: appState.api.resolveUrl(appState.heroImage),
                    fit: BoxFit.cover,
                    errorWidget: (_, __, ___) =>
                        Container(color: LuxuryColors.burgundyDeep),
                  )
                else
                  Container(color: LuxuryColors.burgundyDeep),
                Container(
                  decoration: const BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.bottomCenter,
                      end: Alignment.topCenter,
                      colors: [Color(0xF00B0B0D), Color(0x880B0B0D)],
                    ),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.all(20),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.end,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '${appState.siteName} — الشحن الرقمي الفاخر',
                        style: const TextStyle(
                          color: LuxuryColors.gold,
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        appState.heroTitle,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          color: LuxuryColors.textPrimary,
                          fontSize: 20,
                          fontWeight: FontWeight.w800,
                          height: 1.25,
                        ),
                      ),
                      const SizedBox(height: 14),
                      Row(
                        children: [
                          ElevatedButton(
                            style: ElevatedButton.styleFrom(
                              backgroundColor: LuxuryColors.burgundyPrimary,
                              foregroundColor: LuxuryColors.textPrimary,
                              padding: const EdgeInsets.symmetric(
                                  horizontal: 16, vertical: 10),
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(12),
                                side: BorderSide(
                                    color: LuxuryColors.gold.withOpacity(0.4)),
                              ),
                            ),
                            onPressed: () => onBrowseStore(),
                            child: const Text('استكشف المتجر',
                                style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700)),
                          ),
                          const SizedBox(width: 10),
                          OutlinedButton(
                            style: OutlinedButton.styleFrom(
                              foregroundColor: LuxuryColors.textPrimary,
                              side: BorderSide(
                                  color: LuxuryColors.gold.withOpacity(0.45)),
                              padding: const EdgeInsets.symmetric(
                                  horizontal: 14, vertical: 10),
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(12),
                              ),
                            ),
                            onPressed: () => onBrowseStore(onlyOffers: true),
                            child: const Text('العروض',
                                style: TextStyle(fontSize: 12.5)),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),

          if (categories.isNotEmpty) ...[
            const SizedBox(height: 24),
            _SectionHeader(
              eyebrow: 'التصنيفات',
              title: 'أقسام المتجر',
              actionLabel: 'عرض الكل',
              onAction: () => onBrowseStore(),
            ),
            const SizedBox(height: 12),
            SizedBox(
              height: 118,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: categories.length,
                separatorBuilder: (_, __) => const SizedBox(width: 12),
                itemBuilder: (context, idx) {
                  final cat = categories[idx];
                  return InkWell(
                    onTap: () => onBrowseStore(categoryId: cat.id),
                    borderRadius: BorderRadius.circular(16),
                    child: Container(
                      width: 165,
                      decoration: BoxDecoration(
                        color: LuxuryColors.bgSecondary,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: LuxuryColors.hairline),
                      ),
                      clipBehavior: Clip.antiAlias,
                      child: Stack(
                        fit: StackFit.expand,
                        children: [
                          if (cat.imageUrl.isNotEmpty)
                            CachedNetworkImage(
                              imageUrl: appState.api.resolveUrl(cat.imageUrl),
                              fit: BoxFit.cover,
                              errorWidget: (_, __, ___) =>
                                  Container(color: LuxuryColors.bgCanvas),
                            ),
                          Container(
                            decoration: const BoxDecoration(
                              gradient: LinearGradient(
                                begin: Alignment.bottomCenter,
                                end: Alignment.topCenter,
                                colors: [Color(0xEE0B0B0D), Color(0x440B0B0D)],
                              ),
                            ),
                          ),
                          Padding(
                            padding: const EdgeInsets.all(12),
                            child: Column(
                              mainAxisAlignment: MainAxisAlignment.end,
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  cat.name,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                    color: LuxuryColors.textPrimary,
                                    fontSize: 13.5,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                                Text(
                                  '${cat.productCount} منتج',
                                  style: const TextStyle(
                                    color: LuxuryColors.gold,
                                    fontSize: 10.5,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  );
                },
              ),
            ),
          ],

          if (bestsellingGames.isNotEmpty) ...[
            const SizedBox(height: 24),
            _SectionHeader(
              eyebrow: 'الأكثر اختياراً',
              title: 'الألعاب الأكثر مبيعاً',
              actionLabel: 'متجر الألعاب',
              onAction: () => onBrowseStore(categoryId: gamesCatId),
            ),
            const SizedBox(height: 12),
            _ProductGrid(
              products: bestsellingGames,
              appState: appState,
              onOpenProduct: onOpenProduct,
            ),
          ],

          if (popularApps.isNotEmpty) ...[
            const SizedBox(height: 24),
            _SectionHeader(
              eyebrow: 'خدمات البث والتواصل',
              title: 'التطبيقات الأكثر طلباً',
              actionLabel: 'متجر التطبيقات',
              onAction: () => onBrowseStore(categoryId: appsCatId),
            ),
            const SizedBox(height: 12),
            _ProductGrid(
              products: popularApps,
              appState: appState,
              onOpenProduct: onOpenProduct,
            ),
          ],

          if (offerProducts.isNotEmpty) ...[
            const SizedBox(height: 24),
            _SectionHeader(
              eyebrow: 'تخفيضات مختارة',
              title: 'العروض والخصومات',
              actionLabel: 'كل العروض',
              onAction: () => onBrowseStore(onlyOffers: true),
            ),
            const SizedBox(height: 12),
            _ProductGrid(
              products: offerProducts,
              appState: appState,
              onOpenProduct: onOpenProduct,
            ),
          ],

          if (latestProducts.isNotEmpty) ...[
            const SizedBox(height: 24),
            _SectionHeader(
              eyebrow: 'مضاف حديثاً',
              title: 'أحدث المنتجات',
              actionLabel: 'جميع المنتجات',
              onAction: () => onBrowseStore(),
            ),
            const SizedBox(height: 12),
            _ProductGrid(
              products: latestProducts.take(4).toList(),
              appState: appState,
              onOpenProduct: onOpenProduct,
            ),
          ],
        ],
      ),
    );
  }
}

class _SectionHeader extends StatelessWidget {
  final String eyebrow;
  final String title;
  final String actionLabel;
  final VoidCallback onAction;

  const _SectionHeader({
    required this.eyebrow,
    required this.title,
    required this.actionLabel,
    required this.onAction,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      crossAxisAlignment: CrossAxisAlignment.end,
      children: [
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              eyebrow,
              style: const TextStyle(
                color: LuxuryColors.gold,
                fontSize: 10.5,
                fontWeight: FontWeight.w600,
              ),
            ),
            const SizedBox(height: 2),
            Text(
              title,
              style: const TextStyle(
                color: LuxuryColors.textPrimary,
                fontSize: 17,
                fontWeight: FontWeight.w800,
              ),
            ),
          ],
        ),
        TextButton(
          onPressed: onAction,
          child: Text(
            actionLabel,
            style: const TextStyle(
              color: LuxuryColors.gold,
              fontSize: 12,
              fontWeight: FontWeight.w600,
            ),
          ),
        ),
      ],
    );
  }
}

class _ProductGrid extends StatelessWidget {
  final List<ProductItem> products;
  final AppState appState;
  final void Function(ProductItem) onOpenProduct;

  const _ProductGrid({
    required this.products,
    required this.appState,
    required this.onOpenProduct,
  });

  @override
  Widget build(BuildContext context) {
    return GridView.builder(
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      itemCount: products.length,
      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
        crossAxisCount: 2,
        mainAxisSpacing: 12,
        crossAxisSpacing: 12,
        childAspectRatio: 0.67,
      ),
      itemBuilder: (context, idx) => LuxuryProductCard(
        product: products[idx],
        appState: appState,
        onTap: () => onOpenProduct(products[idx]),
      ),
    );
  }
}
