import 'package:flutter/material.dart';
import '../core/api_client.dart';
import '../models/models.dart';

class AppState extends ChangeNotifier {
  final ApiClient api = ApiClient();

  bool loading = true;
  AppUser? user;
  List<StoreCategory> categories = [];
  List<ProductItem> products = [];
  List<PaymentMethodItem> paymentMethods = [];
  Set<int> favoriteIds = {};
  int unreadNotifications = 0;

  String siteName = 'IDLEB GAMS';
  String heroTitle = 'اشحن ألعابك وتطبيقاتك بمعايير فاخرة وسرعة فورية';
  String heroSubtitle = 'متجر رقمي متكامل لشحن شدات الألعاب والتطبيقات والبطاقات الرقمية.';
  String heroImage = '';
  String currencySymbol = '\$';
  int decimalPlaces = 2;
  String contactEmail = 'support@idlebgams.com';
  String contactPhone = '+963 900 000 000';
  String instagramHandle = '@xlb_me';

  String formatPrice(double amount) =>
      '$currencySymbol${amount.toStringAsFixed(decimalPlaces)}';

  Future<void> initialize() async {
    loading = true;
    notifyListeners();
    await api.loadToken();
    await Future.wait([loadBootstrap(), loadSession()]);
    loading = false;
    notifyListeners();
  }

  Future<void> loadBootstrap() async {
    try {
      final res = await api.getJson('/api/store/bootstrap');
      final settings = (res['settings'] as Map<String, dynamic>?) ?? {};
      siteName = settings['site_name']?.toString() ?? siteName;
      heroTitle = settings['hero_title']?.toString() ?? heroTitle;
      heroSubtitle = settings['hero_subtitle']?.toString() ?? heroSubtitle;
      heroImage = settings['hero_image']?.toString() ?? '';
      currencySymbol = settings['currency_symbol']?.toString() ?? '\$';
      decimalPlaces = int.tryParse(settings['decimal_places']?.toString() ?? '2') ?? 2;
      contactEmail = settings['contact_email']?.toString() ?? contactEmail;
      contactPhone = settings['contact_phone']?.toString() ?? contactPhone;
      instagramHandle = settings['instagram_handle']?.toString() ?? instagramHandle;

      categories = (res['categories'] as List? ?? [])
          .whereType<Map<String, dynamic>>()
          .map(StoreCategory.fromJson)
          .toList();
      products = (res['products'] as List? ?? [])
          .whereType<Map<String, dynamic>>()
          .map(ProductItem.fromJson)
          .toList();
      paymentMethods = (res['paymentMethods'] as List? ?? [])
          .whereType<Map<String, dynamic>>()
          .map(PaymentMethodItem.fromJson)
          .toList();
    } catch (_) {}
    notifyListeners();
  }

  Future<void> loadSession() async {
    try {
      final res = await api.getJson('/api/auth/me');
      final userJson = res['user'] as Map<String, dynamic>?;
      user = userJson != null ? AppUser.fromJson(userJson) : null;
      unreadNotifications = (res['unreadNotifications'] as num?)?.toInt() ?? 0;
      if (user != null) {
        await loadFavorites();
      } else {
        favoriteIds = {};
      }
    } catch (_) {
      user = null;
      favoriteIds = {};
    }
    notifyListeners();
  }

  Future<void> loadFavorites() async {
    try {
      final res = await api.getJson('/api/favorites');
      final ids = (res['favoriteIds'] as List? ?? [])
          .whereType<num>()
          .map((e) => e.toInt())
          .toSet();
      favoriteIds = ids;
    } catch (_) {}
    notifyListeners();
  }

  Future<void> toggleFavorite(int productId) async {
    if (user == null) return;
    final exists = favoriteIds.contains(productId);
    if (exists) {
      favoriteIds.remove(productId);
    } else {
      favoriteIds.add(productId);
    }
    notifyListeners();

    try {
      final res = exists
          ? await api.deleteJson('/api/favorites/$productId')
          : await api.postJson('/api/favorites/$productId');
      final ids = (res['favoriteIds'] as List? ?? [])
          .whereType<num>()
          .map((e) => e.toInt())
          .toSet();
      favoriteIds = ids;
    } catch (_) {
      if (exists) {
        favoriteIds.add(productId);
      } else {
        favoriteIds.remove(productId);
      }
    }
    notifyListeners();
  }

  Future<void> login(String email, String password) async {
    final res = await api.postJson('/api/auth/login', {
      'email': email.trim(),
      'password': password,
    });
    await api.setToken(res['token']?.toString());
    await loadSession();
  }

  Future<void> register({
    required String fullName,
    required String email,
    required String phone,
    required String password,
    required String confirmPassword,
  }) async {
    final res = await api.postJson('/api/auth/register', {
      'full_name': fullName.trim(),
      'email': email.trim(),
      'phone': phone.trim(),
      'password': password,
      'confirm_password': confirmPassword,
    });
    await api.setToken(res['token']?.toString());
    await loadSession();
  }

  Future<void> logout() async {
    await api.postJson('/api/auth/logout').catchError((_) => <String, dynamic>{});
    await api.setToken(null);
    user = null;
    favoriteIds = {};
    unreadNotifications = 0;
    notifyListeners();
  }
}
