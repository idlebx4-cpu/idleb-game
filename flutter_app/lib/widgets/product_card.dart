import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import '../core/theme.dart';
import '../models/models.dart';
import '../providers/app_state.dart';

class LuxuryProductCard extends StatelessWidget {
  final ProductItem product;
  final AppState appState;
  final VoidCallback onTap;

  const LuxuryProductCard({
    super.key,
    required this.product,
    required this.appState,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final isFav = appState.favoriteIds.contains(product.id);
    final discount = product.discountPercent;

    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(18),
      child: Container(
        decoration: BoxDecoration(
          color: LuxuryColors.bgSecondary,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: LuxuryColors.hairline),
        ),
        clipBehavior: Clip.antiAlias,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            AspectRatio(
              aspectRatio: 4 / 3,
              child: Stack(
                fit: StackFit.expand,
                children: [
                  if (product.imageUrl.isNotEmpty)
                    CachedNetworkImage(
                      imageUrl: appState.api.resolveUrl(product.imageUrl),
                      fit: BoxFit.cover,
                      placeholder: (_, __) => Container(color: LuxuryColors.bgCanvas),
                      errorWidget: (_, __, ___) => _FallbackThumb(product.name),
                    )
                  else
                    _FallbackThumb(product.name),
                  Container(
                    decoration: const BoxDecoration(
                      gradient: LinearGradient(
                        begin: Alignment.bottomCenter,
                        end: Alignment.topCenter,
                        colors: [Color(0xBB0B0B0D), Colors.transparent],
                      ),
                    ),
                  ),
                  if (discount > 0 || product.offerBadge.isNotEmpty)
                    Positioned(
                      top: 10,
                      right: 10,
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                        decoration: BoxDecoration(
                          color: LuxuryColors.burgundyDeep.withOpacity(0.92),
                          borderRadius: BorderRadius.circular(8),
                          border: Border.all(color: LuxuryColors.gold.withOpacity(0.5)),
                        ),
                        child: Text(
                          product.offerBadge.isNotEmpty
                              ? product.offerBadge
                              : 'خصم $discount%',
                          style: const TextStyle(
                            color: LuxuryColors.gold,
                            fontSize: 10,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                    ),
                  Positioned(
                    top: 10,
                    left: 10,
                    child: InkWell(
                      onTap: () => appState.toggleFavorite(product.id),
                      borderRadius: BorderRadius.circular(10),
                      child: Container(
                        width: 34,
                        height: 34,
                        decoration: BoxDecoration(
                          color: LuxuryColors.bgCanvas.withOpacity(0.8),
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(
                            color: isFav
                                ? LuxuryColors.gold
                                : Colors.white.withOpacity(0.12),
                          ),
                        ),
                        child: Icon(
                          isFav ? Icons.favorite : Icons.favorite_border,
                          size: 16,
                          color: isFav ? LuxuryColors.gold : LuxuryColors.textSecondary,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            Expanded(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Expanded(
                          child: Text(
                            product.categoryName.isNotEmpty
                                ? product.categoryName
                                : 'خدمات رقمية',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              color: LuxuryColors.gold,
                              fontSize: 10.5,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ),
                        Text(
                          product.isAvailable ? 'متوفر' : 'غير متوفر',
                          style: TextStyle(
                            fontSize: 10.5,
                            color: product.isAvailable
                                ? LuxuryColors.emerald
                                : LuxuryColors.rose,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 6),
                    Text(
                      product.name,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        color: LuxuryColors.textPrimary,
                        fontSize: 13.5,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      product.description.isNotEmpty
                          ? product.description
                          : 'شحن مباشر وآمن عبر IDLEB GAMS.',
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        color: LuxuryColors.textSecondary,
                        fontSize: 11,
                        height: 1.4,
                      ),
                    ),
                    const Spacer(),
                    const Divider(color: LuxuryColors.hairline, height: 14),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              appState.formatPrice(product.sellingPrice),
                              style: const TextStyle(
                                color: LuxuryColors.textPrimary,
                                fontSize: 14,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                            if (discount > 0 && product.compareAtPrice != null)
                              Text(
                                appState.formatPrice(product.compareAtPrice!),
                                style: const TextStyle(
                                  color: LuxuryColors.textSecondary,
                                  fontSize: 10.5,
                                  decoration: TextDecoration.lineThrough,
                                ),
                              ),
                          ],
                        ),
                        Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 12, vertical: 7),
                          decoration: BoxDecoration(
                            gradient: const LinearGradient(
                              colors: [
                                LuxuryColors.burgundyDeep,
                                LuxuryColors.burgundyPrimary,
                              ],
                            ),
                            borderRadius: BorderRadius.circular(10),
                            border: Border.all(
                              color: LuxuryColors.gold.withOpacity(0.3),
                            ),
                          ),
                          child: const Text(
                            'شراء',
                            style: TextStyle(
                              color: LuxuryColors.textPrimary,
                              fontSize: 11.5,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _FallbackThumb extends StatelessWidget {
  final String title;
  const _FallbackThumb(this.title);

  @override
  Widget build(BuildContext context) {
    return Container(
      color: LuxuryColors.bgCanvas,
      alignment: Alignment.center,
      padding: const EdgeInsets.all(12),
      child: Text(
        title,
        textAlign: TextAlign.center,
        maxLines: 2,
        overflow: TextOverflow.ellipsis,
        style: const TextStyle(
          color: LuxuryColors.gold,
          fontWeight: FontWeight.w700,
          fontSize: 13,
        ),
      ),
    );
  }
}
