import 'package:flutter/material.dart';
import '../core/theme.dart';
import '../models/models.dart';
import '../providers/app_state.dart';
import '../widgets/product_card.dart';

class FavoritesScreen extends StatelessWidget {
  final AppState appState;
  final void Function(ProductItem) onOpenProduct;

  const FavoritesScreen({
    super.key,
    required this.appState,
    required this.onOpenProduct,
  });

  @override
  Widget build(BuildContext context) {
    final favs = appState.products
        .where((p) => appState.favoriteIds.contains(p.id))
        .toList();

    if (favs.isEmpty) {
      return const Center(
        child: Text(
          'قائمة المفضلة فارغة حالياً',
          style: TextStyle(color: LuxuryColors.textSecondary),
        ),
      );
    }

    return GridView.builder(
      padding: const EdgeInsets.all(16),
      itemCount: favs.length,
      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
        crossAxisCount: 2,
        mainAxisSpacing: 12,
        crossAxisSpacing: 12,
        childAspectRatio: 0.67,
      ),
      itemBuilder: (context, idx) => LuxuryProductCard(
        product: favs[idx],
        appState: appState,
        onTap: () => onOpenProduct(favs[idx]),
      ),
    );
  }
}
