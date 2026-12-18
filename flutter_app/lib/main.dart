import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'core/theme.dart';
import 'models/models.dart';
import 'providers/app_state.dart';
import 'screens/auth_screen.dart';
import 'screens/favorites_screen.dart';
import 'screens/home_screen.dart';
import 'screens/notifications_screen.dart';
import 'screens/orders_screen.dart';
import 'screens/product_detail_screen.dart';
import 'screens/store_screen.dart';
import 'screens/user_dashboard_screen.dart';
import 'screens/wallet_screen.dart';
import 'widgets/smart_drawer.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const IdlebGamsApp());
}

class IdlebGamsApp extends StatefulWidget {
  const IdlebGamsApp({super.key});

  @override
  State<IdlebGamsApp> createState() => _IdlebGamsAppState();
}

class _IdlebGamsAppState extends State<IdlebGamsApp> {
  final AppState _appState = AppState();

  @override
  void initState() {
    super.initState();
    _appState.initialize();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _appState,
      builder: (context, _) {
        return MaterialApp(
          title: 'IDLEB GAMS',
          debugShowCheckedModeBanner: false,
          theme: buildLuxuryTheme(),
          locale: const Locale('ar'),
          supportedLocales: const [Locale('ar'), Locale('en')],
          localizationsDelegates: const [
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
            GlobalCupertinoLocalizations.delegate,
          ],
          builder: (context, child) => Directionality(
            textDirection: TextDirection.rtl,
            child: child ?? const SizedBox.shrink(),
          ),
          home: MainShell(appState: _appState),
        );
      },
    );
  }
}

class MainShell extends StatefulWidget {
  final AppState appState;

  const MainShell({super.key, required this.appState});

  @override
  State<MainShell> createState() => _MainShellState();
}

class _MainShellState extends State<MainShell> {
  String _route = 'home';
  int? _storeCategoryId;
  bool _storeOnlyOffers = false;
  int _walletInitialTab = 0;

  void _openProduct(ProductItem product) {
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => ProductDetailScreen(
          product: product,
          appState: widget.appState,
          onRequireLogin: () {
            Navigator.of(context).pop();
            setState(() => _route = 'login');
          },
          onOrderCompleted: () => setState(() => _route = 'orders'),
        ),
      ),
    );
  }

  void _selectRoute(String key) {
    if ((key == 'wallet' ||
            key == 'wallet_history' ||
            key == 'orders' ||
            key == 'dashboard' ||
            key == 'notifications') &&
        widget.appState.user == null) {
      setState(() => _route = 'login');
      return;
    }

    if (key == 'support') {
      showDialog(
        context: context,
        builder: (_) => AlertDialog(
          backgroundColor: LuxuryColors.bgSecondary,
          title: const Text('الدعم الفني'),
          content: Text(
            'البريد: ${widget.appState.contactEmail}\nالهاتف: ${widget.appState.contactPhone}\nإنستغرام: ${widget.appState.instagramHandle}',
            style: const TextStyle(color: LuxuryColors.textSecondary, height: 1.6),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(context).pop(),
              child: const Text('إغلاق', style: TextStyle(color: LuxuryColors.gold)),
            ),
          ],
        ),
      );
      return;
    }

    if (key == 'store_games') {
      final games = widget.appState.categories.where(
        (c) => c.slug.contains('game') || c.name.contains('ألعاب'),
      );
      setState(() {
        _route = 'store';
        _storeCategoryId = games.isNotEmpty ? games.first.id : null;
        _storeOnlyOffers = false;
      });
      return;
    }

    if (key == 'store_apps') {
      final apps = widget.appState.categories.where(
        (c) => c.slug.contains('app') || c.name.contains('تطبيق'),
      );
      setState(() {
        _route = 'store';
        _storeCategoryId = apps.isNotEmpty ? apps.first.id : null;
        _storeOnlyOffers = false;
      });
      return;
    }

    if (key == 'wallet_history') {
      setState(() {
        _route = 'wallet';
        _walletInitialTab = 1;
      });
      return;
    }

    if (key == 'wallet') {
      setState(() {
        _route = 'wallet';
        _walletInitialTab = 0;
      });
      return;
    }

    setState(() {
      _route = key;
      if (key == 'store') {
        _storeCategoryId = null;
        _storeOnlyOffers = false;
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.appState;

    Widget body;
    if (s.loading && s.products.isEmpty) {
      body = const Center(child: CircularProgressIndicator(color: LuxuryColors.gold));
    } else {
      switch (_route) {
        case 'store':
          body = StoreScreen(
            appState: s,
            initialCategoryId: _storeCategoryId,
            initialOnlyOffers: _storeOnlyOffers,
            onOpenProduct: _openProduct,
          );
          break;
        case 'dashboard':
          body = UserDashboardScreen(
            appState: s,
            onGoWallet: () => _selectRoute('wallet'),
            onGoOrders: () => _selectRoute('orders'),
          );
          break;
        case 'wallet':
          body = WalletScreen(
            appState: s,
            initialTabIndex: _walletInitialTab,
          );
          break;
        case 'orders':
          body = OrdersScreen(appState: s);
          break;
        case 'favorites':
          body = FavoritesScreen(appState: s, onOpenProduct: _openProduct);
          break;
        case 'notifications':
          body = NotificationsScreen(appState: s);
          break;
        case 'login':
          body = AuthScreen(
            appState: s,
            onSuccess: () => setState(() => _route = 'home'),
          );
          break;
        default:
          body = HomeScreen(
            appState: s,
            onOpenProduct: _openProduct,
            onBrowseStore: ({int? categoryId, bool onlyOffers = false}) {
              setState(() {
                _route = 'store';
                _storeCategoryId = categoryId;
                _storeOnlyOffers = onlyOffers;
              });
            },
          );
      }
    }

    return Scaffold(
      appBar: AppBar(
        title: Text(
          s.siteName,
          style: const TextStyle(
            fontWeight: FontWeight.w800,
            letterSpacing: 1,
            fontSize: 16,
          ),
        ),
        actions: [
          if (s.user != null)
            TextButton.icon(
              onPressed: () => _selectRoute('wallet'),
              icon: const Icon(Icons.account_balance_wallet_outlined,
                  size: 16, color: LuxuryColors.gold),
              label: Text(
                s.formatPrice(s.user!.walletBalance),
                style: const TextStyle(
                  color: LuxuryColors.textPrimary,
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                ),
              ),
            )
          else
            TextButton(
              onPressed: () => _selectRoute('login'),
              child: const Text('دخول', style: TextStyle(color: LuxuryColors.gold)),
            ),
        ],
      ),
      drawer: SmartUserDrawer(
        appState: s,
        activeRoute: _route,
        onSelectRoute: _selectRoute,
      ),
      body: body,
      bottomNavigationBar: NavigationBar(
        backgroundColor: LuxuryColors.bgSecondary,
        indicatorColor: LuxuryColors.burgundyPrimary,
        selectedIndex: _route == 'home'
            ? 0
            : _route == 'store'
                ? 1
                : _route == 'wallet'
                    ? 2
                    : _route == 'orders'
                        ? 3
                        : 0,
        onDestinationSelected: (idx) {
          if (idx == 0) _selectRoute('home');
          if (idx == 1) _selectRoute('store');
          if (idx == 2) _selectRoute('wallet');
          if (idx == 3) _selectRoute('orders');
        },
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.home_outlined),
            selectedIcon: Icon(Icons.home, color: LuxuryColors.gold),
            label: 'الرئيسية',
          ),
          NavigationDestination(
            icon: Icon(Icons.grid_view_outlined),
            selectedIcon: Icon(Icons.grid_view_rounded, color: LuxuryColors.gold),
            label: 'المتجر',
          ),
          NavigationDestination(
            icon: Icon(Icons.account_balance_wallet_outlined),
            selectedIcon: Icon(Icons.account_balance_wallet, color: LuxuryColors.gold),
            label: 'المحفظة',
          ),
          NavigationDestination(
            icon: Icon(Icons.receipt_long_outlined),
            selectedIcon: Icon(Icons.receipt_long, color: LuxuryColors.gold),
            label: 'طلباتي',
          ),
        ],
      ),
    );
  }
}
