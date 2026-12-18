import 'package:flutter/material.dart';
import '../core/theme.dart';
import '../providers/app_state.dart';

class SmartUserDrawer extends StatelessWidget {
  final AppState appState;
  final String activeRoute;
  final void Function(String routeKey) onSelectRoute;

  const SmartUserDrawer({
    super.key,
    required this.appState,
    required this.activeRoute,
    required this.onSelectRoute,
  });

  @override
  Widget build(BuildContext context) {
    final user = appState.user;

    return Drawer(
      backgroundColor: const Color(0xFF0E0E11),
      width: 310,
      child: SafeArea(
        child: Column(
          children: [
            // Header
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 14, 16, 12),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'القائمة الذكية',
                        style: TextStyle(
                          color: LuxuryColors.gold,
                          fontSize: 11,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      Text(
                        'حسابك والتنقل السريع',
                        style: TextStyle(
                          color: LuxuryColors.textPrimary,
                          fontSize: 14,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ],
                  ),
                  IconButton(
                    onPressed: () => Navigator.of(context).pop(),
                    icon: const Icon(Icons.close, color: LuxuryColors.textSecondary, size: 20),
                  ),
                ],
              ),
            ),
            const Divider(color: LuxuryColors.hairline, height: 1),

            Expanded(
              child: ListView(
                padding: const EdgeInsets.all(14),
                children: [
                  // Account Card
                  Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: LuxuryColors.bgSecondary,
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(color: LuxuryColors.hairline),
                    ),
                    child: user != null
                        ? Row(
                            children: [
                              Container(
                                width: 44,
                                height: 44,
                                alignment: Alignment.center,
                                decoration: BoxDecoration(
                                  gradient: const LinearGradient(
                                    colors: [
                                      LuxuryColors.burgundyDeep,
                                      LuxuryColors.burgundyPrimary,
                                    ],
                                  ),
                                  borderRadius: BorderRadius.circular(12),
                                  border: Border.all(color: LuxuryColors.gold.withOpacity(0.45)),
                                ),
                                child: Text(
                                  user.fullName.isNotEmpty
                                      ? user.fullName[0].toUpperCase()
                                      : 'IG',
                                  style: const TextStyle(
                                    color: LuxuryColors.textPrimary,
                                    fontWeight: FontWeight.bold,
                                  ),
                                ),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      user.fullName,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(
                                        color: LuxuryColors.textPrimary,
                                        fontWeight: FontWeight.w700,
                                        fontSize: 13.5,
                                      ),
                                    ),
                                    Text(
                                      user.email,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(
                                        color: LuxuryColors.textSecondary,
                                        fontSize: 11.5,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          )
                        : Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              const Text(
                                'مرحباً بك في IDLEB GAMS',
                                style: TextStyle(
                                  color: LuxuryColors.textPrimary,
                                  fontWeight: FontWeight.w700,
                                  fontSize: 13.5,
                                ),
                              ),
                              const SizedBox(height: 4),
                              const Text(
                                'سجّل دخولك للوصول للمحفظة وطلباتك',
                                style: TextStyle(
                                  color: LuxuryColors.textSecondary,
                                  fontSize: 11.5,
                                ),
                              ),
                              const SizedBox(height: 10),
                              ElevatedButton(
                                style: ElevatedButton.styleFrom(
                                  backgroundColor: LuxuryColors.burgundyPrimary,
                                  foregroundColor: LuxuryColors.textPrimary,
                                  shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(12),
                                  ),
                                ),
                                onPressed: () {
                                  Navigator.of(context).pop();
                                  onSelectRoute('login');
                                },
                                child: const Text('تسجيل الدخول', style: TextStyle(fontSize: 12.5)),
                              ),
                            ],
                          ),
                  ),

                  const SizedBox(height: 12),

                  // Wallet Card
                  Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      gradient: const LinearGradient(
                        begin: Alignment.topRight,
                        end: Alignment.bottomLeft,
                        colors: [LuxuryColors.bgSecondary, LuxuryColors.burgundyDeep],
                      ),
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(color: LuxuryColors.gold.withOpacity(0.3)),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text(
                              'رصيد المحفظة الحالي',
                              style: TextStyle(color: LuxuryColors.textSecondary, fontSize: 11.5),
                            ),
                            Icon(Icons.account_balance_wallet_outlined,
                                size: 17, color: LuxuryColors.gold),
                          ],
                        ),
                        const SizedBox(height: 6),
                        Text(
                          appState.formatPrice(user?.walletBalance ?? 0.0),
                          style: const TextStyle(
                            color: LuxuryColors.textPrimary,
                            fontSize: 22,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            Expanded(
                              child: ElevatedButton(
                                style: ElevatedButton.styleFrom(
                                  backgroundColor: LuxuryColors.burgundyPrimary,
                                  foregroundColor: LuxuryColors.textPrimary,
                                  padding: const EdgeInsets.symmetric(vertical: 8),
                                  shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(10),
                                  ),
                                ),
                                onPressed: () {
                                  Navigator.of(context).pop();
                                  onSelectRoute('wallet');
                                },
                                child: const Text('شحن الرصيد', style: TextStyle(fontSize: 12)),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: OutlinedButton(
                                style: OutlinedButton.styleFrom(
                                  foregroundColor: LuxuryColors.textPrimary,
                                  side: const BorderSide(color: LuxuryColors.hairline),
                                  padding: const EdgeInsets.symmetric(vertical: 8),
                                  shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(10),
                                  ),
                                ),
                                onPressed: () {
                                  Navigator.of(context).pop();
                                  onSelectRoute('wallet_history');
                                },
                                child: const Text('سجل المعاملات', style: TextStyle(fontSize: 12)),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),

                  const SizedBox(height: 16),
                  const Padding(
                    padding: EdgeInsets.symmetric(horizontal: 6, vertical: 4),
                    child: Text(
                      'التنقل السريع',
                      style: TextStyle(color: LuxuryColors.textSecondary, fontSize: 11.5),
                    ),
                  ),

                  _NavTile(
                    icon: Icons.home_outlined,
                    label: 'الرئيسية',
                    active: activeRoute == 'home',
                    onTap: () {
                      Navigator.of(context).pop();
                      onSelectRoute('home');
                    },
                  ),
                  _NavTile(
                    icon: Icons.sports_esports_outlined,
                    label: 'متجر الألعاب',
                    active: activeRoute == 'store_games',
                    onTap: () {
                      Navigator.of(context).pop();
                      onSelectRoute('store_games');
                    },
                  ),
                  _NavTile(
                    icon: Icons.apps_outlined,
                    label: 'متجر التطبيقات',
                    active: activeRoute == 'store_apps',
                    onTap: () {
                      Navigator.of(context).pop();
                      onSelectRoute('store_apps');
                    },
                  ),
                  _NavTile(
                    icon: Icons.grid_view_rounded,
                    label: 'جميع المنتجات',
                    active: activeRoute == 'store',
                    onTap: () {
                      Navigator.of(context).pop();
                      onSelectRoute('store');
                    },
                  ),
                  _NavTile(
                    icon: Icons.dashboard_outlined,
                    label: 'لوحة المستخدم',
                    active: activeRoute == 'dashboard',
                    onTap: () {
                      Navigator.of(context).pop();
                      onSelectRoute('dashboard');
                    },
                  ),
                  _NavTile(
                    icon: Icons.receipt_long_outlined,
                    label: 'طلباتي وسجل المشتريات',
                    active: activeRoute == 'orders',
                    onTap: () {
                      Navigator.of(context).pop();
                      onSelectRoute('orders');
                    },
                  ),
                  _NavTile(
                    icon: Icons.account_balance_wallet_outlined,
                    label: 'المحفظة',
                    active: activeRoute == 'wallet',
                    onTap: () {
                      Navigator.of(context).pop();
                      onSelectRoute('wallet');
                    },
                  ),
                  _NavTile(
                    icon: Icons.notifications_none_rounded,
                    label: 'الإشعارات',
                    badge: appState.unreadNotifications,
                    active: activeRoute == 'notifications',
                    onTap: () {
                      Navigator.of(context).pop();
                      onSelectRoute('notifications');
                    },
                  ),
                  _NavTile(
                    icon: Icons.favorite_border_rounded,
                    label: 'المفضلة',
                    badge: appState.favoriteIds.length,
                    active: activeRoute == 'favorites',
                    onTap: () {
                      Navigator.of(context).pop();
                      onSelectRoute('favorites');
                    },
                  ),
                  _NavTile(
                    icon: Icons.headset_mic_outlined,
                    label: 'الدعم الفني',
                    active: activeRoute == 'support',
                    onTap: () {
                      Navigator.of(context).pop();
                      onSelectRoute('support');
                    },
                  ),
                ],
              ),
            ),

            if (user != null)
              Padding(
                padding: const EdgeInsets.all(14),
                child: SizedBox(
                  width: double.infinity,
                  child: OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(
                      foregroundColor: LuxuryColors.rose,
                      side: BorderSide(color: LuxuryColors.rose.withOpacity(0.35)),
                      padding: const EdgeInsets.symmetric(vertical: 11),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                    onPressed: () async {
                      Navigator.of(context).pop();
                      await appState.logout();
                      onSelectRoute('home');
                    },
                    icon: const Icon(Icons.logout, size: 17),
                    label: const Text('تسجيل الخروج', style: TextStyle(fontSize: 12.5)),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _NavTile extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool active;
  final int badge;
  final VoidCallback onTap;

  const _NavTile({
    required this.icon,
    required this.label,
    required this.active,
    this.badge = 0,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 4),
      decoration: BoxDecoration(
        color: active ? LuxuryColors.burgundyDeep.withOpacity(0.65) : Colors.transparent,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(
          color: active ? LuxuryColors.gold.withOpacity(0.35) : Colors.transparent,
        ),
      ),
      child: ListTile(
        dense: true,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
        leading: Icon(
          icon,
          size: 19,
          color: active ? LuxuryColors.gold : LuxuryColors.textSecondary,
        ),
        title: Text(
          label,
          style: TextStyle(
            fontSize: 13,
            fontWeight: active ? FontWeight.w700 : FontWeight.w500,
            color: active ? LuxuryColors.textPrimary : LuxuryColors.textSecondary,
          ),
        ),
        trailing: badge > 0
            ? Container(
                padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                decoration: BoxDecoration(
                  color: LuxuryColors.burgundyDeep,
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: LuxuryColors.gold.withOpacity(0.4)),
                ),
                child: Text(
                  '$badge',
                  style: const TextStyle(
                    color: LuxuryColors.gold,
                    fontSize: 10.5,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              )
            : null,
        onTap: onTap,
      ),
    );
  }
}
