import 'package:flutter/material.dart';
import '../core/theme.dart';
import '../models/models.dart';
import '../providers/app_state.dart';
import '../widgets/product_card.dart';

class StoreScreen extends StatefulWidget {
  final AppState appState;
  final int? initialCategoryId;
  final bool initialOnlyOffers;
  final void Function(ProductItem product) onOpenProduct;

  const StoreScreen({
    super.key,
    required this.appState,
    this.initialCategoryId,
    this.initialOnlyOffers = false,
    required this.onOpenProduct,
  });

  @override
  State<StoreScreen> createState() => _StoreScreenState();
}

class _StoreScreenState extends State<StoreScreen> {
  late int? _categoryId;
  late bool _onlyOffers;
  bool _onlyAvailable = false;
  String _search = '';
  String _sort = 'popular';
  final TextEditingController _searchCtrl = TextEditingController();

  @override
  void initState() {
    super.initState();
    _categoryId = widget.initialCategoryId;
    _onlyOffers = widget.initialOnlyOffers;
  }

  @override
  void didUpdateWidget(covariant StoreScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.initialCategoryId != widget.initialCategoryId ||
        oldWidget.initialOnlyOffers != widget.initialOnlyOffers) {
      _categoryId = widget.initialCategoryId;
      _onlyOffers = widget.initialOnlyOffers;
    }
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  List<ProductItem> get _filtered {
    final q = _search.trim().toLowerCase();
    final list = widget.appState.products.where((p) {
      if (_categoryId != null && p.categoryId != _categoryId) return false;
      if (_onlyOffers && !p.isOffer) return false;
      if (_onlyAvailable && !p.isAvailable) return false;
      if (q.isNotEmpty) {
        return p.name.toLowerCase().contains(q) ||
            p.description.toLowerCase().contains(q) ||
            p.categoryName.toLowerCase().contains(q);
      }
      return true;
    }).toList();

    switch (_sort) {
      case 'price_asc':
        list.sort((a, b) => a.sellingPrice.compareTo(b.sellingPrice));
        break;
      case 'price_desc':
        list.sort((a, b) => b.sellingPrice.compareTo(a.sellingPrice));
        break;
      case 'newest':
        list.sort((a, b) => b.id.compareTo(a.id));
        break;
      default:
        list.sort((a, b) => (b.isBestseller ? 1 : 0).compareTo(a.isBestseller ? 1 : 0));
    }
    return list;
  }

  @override
  Widget build(BuildContext context) {
    final items = _filtered;

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
          child: Column(
            children: [
              TextField(
                controller: _searchCtrl,
                onChanged: (v) => setState(() => _search = v),
                decoration: InputDecoration(
                  hintText: 'ابحث عن لعبة أو تطبيق أو بطاقة...',
                  prefixIcon: const Icon(Icons.search, color: LuxuryColors.textSecondary),
                  suffixIcon: _search.isNotEmpty
                      ? IconButton(
                          onPressed: () {
                            _searchCtrl.clear();
                            setState(() => _search = '');
                          },
                          icon: const Icon(Icons.close, size: 18),
                        )
                      : null,
                ),
              ),
              const SizedBox(height: 10),
              SizedBox(
                height: 38,
                child: ListView(
                  scrollDirection: Axis.horizontal,
                  children: [
                    _FilterChipBtn(
                      label: 'الكل',
                      selected: _categoryId == null && !_onlyOffers,
                      onTap: () => setState(() {
                        _categoryId = null;
                        _onlyOffers = false;
                      }),
                    ),
                    ...widget.appState.categories.map(
                      (c) => Padding(
                        padding: const EdgeInsets.only(right: 8),
                        child: _FilterChipBtn(
                          label: c.name,
                          selected: _categoryId == c.id,
                          onTap: () => setState(() {
                            _categoryId = c.id;
                            _onlyOffers = false;
                          }),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  _FilterChipBtn(
                    label: 'العروض فقط',
                    selected: _onlyOffers,
                    onTap: () => setState(() => _onlyOffers = !_onlyOffers),
                  ),
                  const SizedBox(width: 8),
                  _FilterChipBtn(
                    label: 'المتوفر فقط',
                    selected: _onlyAvailable,
                    onTap: () => setState(() => _onlyAvailable = !_onlyAvailable),
                  ),
                  const Spacer(),
                  DropdownButton<String>(
                    value: _sort,
                    dropdownColor: LuxuryColors.bgSecondary,
                    underline: const SizedBox.shrink(),
                    style: const TextStyle(color: LuxuryColors.gold, fontSize: 12),
                    items: const [
                      DropdownMenuItem(value: 'popular', child: Text('الأكثر طلباً')),
                      DropdownMenuItem(value: 'newest', child: Text('الأحدث')),
                      DropdownMenuItem(value: 'price_asc', child: Text('الأقل سعراً')),
                      DropdownMenuItem(value: 'price_desc', child: Text('الأعلى سعراً')),
                    ],
                    onChanged: (v) {
                      if (v != null) setState(() => _sort = v);
                    },
                  ),
                ],
              ),
            ],
          ),
        ),
        Expanded(
          child: items.isEmpty
              ? const Center(
                  child: Text(
                    'لا توجد منتجات مطابقة لخيارات البحث',
                    style: TextStyle(color: LuxuryColors.textSecondary),
                  ),
                )
              : GridView.builder(
                  padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
                  itemCount: items.length,
                  gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                    crossAxisCount: 2,
                    mainAxisSpacing: 12,
                    crossAxisSpacing: 12,
                    childAspectRatio: 0.67,
                  ),
                  itemBuilder: (context, idx) => LuxuryProductCard(
                    product: items[idx],
                    appState: widget.appState,
                    onTap: () => widget.onOpenProduct(items[idx]),
                  ),
                ),
        ),
      ],
    );
  }
}

class _FilterChipBtn extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _FilterChipBtn({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(10),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 8),
        decoration: BoxDecoration(
          color: selected ? LuxuryColors.burgundyPrimary : LuxuryColors.bgSecondary,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(
            color: selected ? LuxuryColors.gold.withOpacity(0.55) : LuxuryColors.hairline,
          ),
        ),
        child: Text(
          label,
          style: TextStyle(
            color: selected ? LuxuryColors.textPrimary : LuxuryColors.textSecondary,
            fontSize: 11.5,
            fontWeight: FontWeight.w600,
          ),
        ),
      ),
    );
  }
}
