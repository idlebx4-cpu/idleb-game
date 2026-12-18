import 'package:flutter/material.dart';
import '../core/theme.dart';
import '../models/models.dart';
import '../providers/app_state.dart';

class OrdersScreen extends StatefulWidget {
  final AppState appState;

  const OrdersScreen({super.key, required this.appState});

  @override
  State<OrdersScreen> createState() => _OrdersScreenState();
}

class _OrdersScreenState extends State<OrdersScreen> {
  List<OrderRecordItem> _orders = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final res = await widget.appState.api.getJson('/api/orders/my');
      _orders = (res['orders'] as List? ?? [])
          .whereType<Map<String, dynamic>>()
          .map(OrderRecordItem.fromJson)
          .toList();
    } catch (_) {}
    if (mounted) setState(() => _loading = false);
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Center(child: CircularProgressIndicator(color: LuxuryColors.gold));
    }
    if (_orders.isEmpty) {
      return const Center(
        child: Text('لا توجد طلبات مسجلة حتى الآن',
            style: TextStyle(color: LuxuryColors.textSecondary)),
      );
    }
    return RefreshIndicator(
      color: LuxuryColors.gold,
      onRefresh: _load,
      child: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: _orders.length,
        itemBuilder: (context, idx) {
          final o = _orders[idx];
          return Card(
            margin: const EdgeInsets.only(bottom: 10),
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        o.orderNumber,
                        style: const TextStyle(
                          color: LuxuryColors.gold,
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      Text(
                        o.orderStatus,
                        style: TextStyle(
                          fontSize: 11.5,
                          color: o.orderStatus == 'مكتمل'
                              ? LuxuryColors.emerald
                              : LuxuryColors.textSecondary,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    o.productName,
                    style: const TextStyle(
                      color: LuxuryColors.textPrimary,
                      fontSize: 14.5,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text('الكمية: ${o.quantity}',
                          style: const TextStyle(
                              color: LuxuryColors.textSecondary, fontSize: 12)),
                      Text(
                        widget.appState.formatPrice(o.totalPrice),
                        style: const TextStyle(
                          color: LuxuryColors.textPrimary,
                          fontWeight: FontWeight.w800,
                          fontSize: 14,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}
