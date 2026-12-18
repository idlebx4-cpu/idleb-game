import 'package:flutter/material.dart';
import '../core/theme.dart';
import '../models/models.dart';
import '../providers/app_state.dart';

class UserDashboardScreen extends StatefulWidget {
  final AppState appState;
  final VoidCallback onGoWallet;
  final VoidCallback onGoOrders;

  const UserDashboardScreen({
    super.key,
    required this.appState,
    required this.onGoWallet,
    required this.onGoOrders,
  });

  @override
  State<UserDashboardScreen> createState() => _UserDashboardScreenState();
}

class _UserDashboardScreenState extends State<UserDashboardScreen> {
  DashboardSummary? _summary;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final res = await widget.appState.api.getJson('/api/account/dashboard');
      _summary = DashboardSummary.fromJson(res);
    } catch (_) {}
    if (mounted) setState(() => _loading = false);
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Center(child: CircularProgressIndicator(color: LuxuryColors.gold));
    }
    final user = widget.appState.user;
    final s = _summary;

    return RefreshIndicator(
      color: LuxuryColors.gold,
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Text(
            'أهلاً بك، ${user?.fullName ?? ''}',
            style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 14),
          GridView.count(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            crossAxisCount: 2,
            crossAxisSpacing: 10,
            mainAxisSpacing: 10,
            childAspectRatio: 1.55,
            children: [
              _StatCard(
                label: 'رصيد المحفظة',
                value: widget.appState.formatPrice(s?.walletBalance ?? 0),
                accent: LuxuryColors.gold,
                onTap: widget.onGoWallet,
              ),
              _StatCard(
                label: 'إجمالي الطلبات',
                value: '${s?.totalOrders ?? 0}',
                accent: LuxuryColors.textPrimary,
                onTap: widget.onGoOrders,
              ),
              _StatCard(
                label: 'الطلبات المكتملة',
                value: '${s?.completedOrders ?? 0}',
                accent: LuxuryColors.emerald,
              ),
              _StatCard(
                label: 'المفضلة',
                value: '${s?.favoritesCount ?? 0}',
                accent: LuxuryColors.gold,
              ),
            ],
          ),
          const SizedBox(height: 20),
          const Text('آخر الطلبات',
              style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w700)),
          const SizedBox(height: 10),
          if (s == null || s.recentOrders.isEmpty)
            const Card(
              child: Padding(
                padding: EdgeInsets.all(18),
                child: Center(
                  child: Text('لا توجد طلبات حتى الآن',
                      style: TextStyle(color: LuxuryColors.textSecondary)),
                ),
              ),
            )
          else
            ...s.recentOrders.map(
              (o) => Card(
                margin: const EdgeInsets.only(bottom: 8),
                child: ListTile(
                  title: Text(o.productName, style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600)),
                  subtitle: Text('${o.orderNumber} · ${o.orderStatus}', style: const TextStyle(fontSize: 11.5)),
                  trailing: Text(widget.appState.formatPrice(o.totalPrice),
                      style: const TextStyle(color: LuxuryColors.gold, fontWeight: FontWeight.w700)),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

class _StatCard extends StatelessWidget {
  final String label;
  final String value;
  final Color accent;
  final VoidCallback? onTap;

  const _StatCard({
    required this.label,
    required this.value,
    required this.accent,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(16),
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: LuxuryColors.bgSecondary,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: LuxuryColors.hairline),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(label, style: const TextStyle(color: LuxuryColors.textSecondary, fontSize: 12)),
            Text(
              value,
              style: TextStyle(color: accent, fontSize: 18, fontWeight: FontWeight.w800),
            ),
          ],
        ),
      ),
    );
  }
}
