import 'dart:convert';

class AppUser {
  final int id;
  final String fullName;
  final String email;
  final String phone;
  final String role;
  final double walletBalance;
  final bool isActive;

  AppUser({
    required this.id,
    required this.fullName,
    required this.email,
    required this.phone,
    required this.role,
    required this.walletBalance,
    required this.isActive,
  });

  factory AppUser.fromJson(Map<String, dynamic> j) => AppUser(
        id: (j['id'] as num?)?.toInt() ?? 0,
        fullName: j['full_name']?.toString() ?? '',
        email: j['email']?.toString() ?? '',
        phone: j['phone']?.toString() ?? '',
        role: j['role']?.toString() ?? 'customer',
        walletBalance: (j['wallet_balance'] as num?)?.toDouble() ?? 0.0,
        isActive: j['is_active'] == 1 || j['is_active'] == true,
      );
}

class StoreCategory {
  final int id;
  final String name;
  final String slug;
  final String description;
  final String imageUrl;
  final int productCount;
  final bool showOnHome;

  StoreCategory({
    required this.id,
    required this.name,
    required this.slug,
    required this.description,
    required this.imageUrl,
    required this.productCount,
    required this.showOnHome,
  });

  factory StoreCategory.fromJson(Map<String, dynamic> j) => StoreCategory(
        id: (j['id'] as num?)?.toInt() ?? 0,
        name: j['name']?.toString() ?? '',
        slug: j['slug']?.toString() ?? '',
        description: j['description']?.toString() ?? '',
        imageUrl: j['image_url']?.toString() ?? '',
        productCount: (j['product_count'] as num?)?.toInt() ?? 0,
        showOnHome: j['show_on_home'] == 1 || j['show_on_home'] == true,
      );
}

class ProductItem {
  final int id;
  final int? categoryId;
  final String categoryName;
  final String name;
  final String description;
  final String productType;
  final List<String> params;
  final List<String> packageOptions;
  final int minQty;
  final int maxQty;
  final double sellingPrice;
  final double? compareAtPrice;
  final String offerBadge;
  final String imageUrl;
  final bool isAvailable;
  final bool isFeatured;
  final bool isBestseller;

  ProductItem({
    required this.id,
    required this.categoryId,
    required this.categoryName,
    required this.name,
    required this.description,
    required this.productType,
    required this.params,
    required this.packageOptions,
    required this.minQty,
    required this.maxQty,
    required this.sellingPrice,
    required this.compareAtPrice,
    required this.offerBadge,
    required this.imageUrl,
    required this.isAvailable,
    required this.isFeatured,
    required this.isBestseller,
  });

  int get discountPercent {
    final cmp = compareAtPrice;
    if (cmp == null || cmp <= sellingPrice || cmp <= 0) return 0;
    return (((cmp - sellingPrice) / cmp) * 100).round();
  }

  bool get isOffer => discountPercent > 0 || offerBadge.trim().isNotEmpty;

  factory ProductItem.fromJson(Map<String, dynamic> j) {
    List<String> parsedParams = [];
    try {
      final raw = jsonDecode(j['params_json']?.toString() ?? '[]');
      if (raw is List) {
        parsedParams = raw.map((e) => e.toString()).toList();
      }
    } catch (_) {}

    List<String> options = [];
    int minQ = 1;
    int maxQ = 10000;
    try {
      final qtyStr = j['qty_values_json']?.toString() ?? '';
      if (qtyStr.isNotEmpty) {
        final decoded = jsonDecode(qtyStr);
        if (decoded is List) {
          options = decoded.map((e) => e.toString()).toList();
        } else if (decoded is Map) {
          minQ = (decoded['min'] as num?)?.toInt() ?? 1;
          maxQ = (decoded['max'] as num?)?.toInt() ?? 10000;
        }
      }
    } catch (_) {}

    return ProductItem(
      id: (j['id'] as num?)?.toInt() ?? 0,
      categoryId: (j['category_id'] as num?)?.toInt(),
      categoryName: j['category_name']?.toString() ?? '',
      name: j['name']?.toString() ?? '',
      description: j['description']?.toString() ?? '',
      productType: j['product_type']?.toString() ?? 'package',
      params: parsedParams,
      packageOptions: options,
      minQty: minQ,
      maxQty: maxQ,
      sellingPrice: (j['selling_price'] as num?)?.toDouble() ?? 0.0,
      compareAtPrice: (j['compare_at_price'] as num?)?.toDouble(),
      offerBadge: j['offer_badge']?.toString() ?? '',
      imageUrl: j['image_url']?.toString() ?? '',
      isAvailable: j['is_available'] == 1 || j['is_available'] == true,
      isFeatured: j['is_featured'] == 1 || j['is_featured'] == true,
      isBestseller: j['is_bestseller'] == 1 || j['is_bestseller'] == true,
    );
  }
}

class PaymentMethodItem {
  final int id;
  final String code;
  final String name;
  final String accountNumber;
  final String accountHolder;
  final String qrImageUrl;
  final String instructions;

  PaymentMethodItem({
    required this.id,
    required this.code,
    required this.name,
    required this.accountNumber,
    required this.accountHolder,
    required this.qrImageUrl,
    required this.instructions,
  });

  factory PaymentMethodItem.fromJson(Map<String, dynamic> j) => PaymentMethodItem(
        id: (j['id'] as num?)?.toInt() ?? 0,
        code: j['code']?.toString() ?? '',
        name: j['name']?.toString() ?? '',
        accountNumber: j['account_number']?.toString() ?? '',
        accountHolder: j['account_holder']?.toString() ?? '',
        qrImageUrl: j['qr_image_url']?.toString() ?? '',
        instructions: j['instructions']?.toString() ?? '',
      );
}

class OrderRecordItem {
  final int id;
  final String orderNumber;
  final String productName;
  final int quantity;
  final double totalPrice;
  final String orderStatus;
  final String paymentStatus;
  final String fulfillmentStatus;
  final String createdAt;

  OrderRecordItem({
    required this.id,
    required this.orderNumber,
    required this.productName,
    required this.quantity,
    required this.totalPrice,
    required this.orderStatus,
    required this.paymentStatus,
    required this.fulfillmentStatus,
    required this.createdAt,
  });

  factory OrderRecordItem.fromJson(Map<String, dynamic> j) => OrderRecordItem(
        id: (j['id'] as num?)?.toInt() ?? 0,
        orderNumber: j['order_number']?.toString() ?? '',
        productName: j['product_name']?.toString() ?? '',
        quantity: (j['quantity'] as num?)?.toInt() ?? 1,
        totalPrice: (j['total_price'] as num?)?.toDouble() ?? 0.0,
        orderStatus: j['order_status']?.toString() ?? '',
        paymentStatus: j['payment_status']?.toString() ?? '',
        fulfillmentStatus: j['fulfillment_status']?.toString() ?? '',
        createdAt: j['created_at']?.toString() ?? '',
      );
}

class WalletTopupItem {
  final int id;
  final String topupNumber;
  final double amount;
  final String status;
  final String transferReference;
  final String rejectionReason;
  final String createdAt;

  WalletTopupItem({
    required this.id,
    required this.topupNumber,
    required this.amount,
    required this.status,
    required this.transferReference,
    required this.rejectionReason,
    required this.createdAt,
  });

  factory WalletTopupItem.fromJson(Map<String, dynamic> j) => WalletTopupItem(
        id: (j['id'] as num?)?.toInt() ?? 0,
        topupNumber: j['topup_number']?.toString() ?? '',
        amount: (j['amount'] as num?)?.toDouble() ?? 0.0,
        status: j['status']?.toString() ?? '',
        transferReference: j['transfer_reference']?.toString() ?? '',
        rejectionReason: j['rejection_reason']?.toString() ?? '',
        createdAt: j['created_at']?.toString() ?? '',
      );
}

class WalletTransactionItem {
  final int id;
  final String type;
  final double amount;
  final double balanceAfter;
  final String description;
  final String createdAt;

  WalletTransactionItem({
    required this.id,
    required this.type,
    required this.amount,
    required this.balanceAfter,
    required this.description,
    required this.createdAt,
  });

  factory WalletTransactionItem.fromJson(Map<String, dynamic> j) =>
      WalletTransactionItem(
        id: (j['id'] as num?)?.toInt() ?? 0,
        type: j['type']?.toString() ?? '',
        amount: (j['amount'] as num?)?.toDouble() ?? 0.0,
        balanceAfter: (j['balance_after'] as num?)?.toDouble() ?? 0.0,
        description: j['description']?.toString() ?? '',
        createdAt: j['created_at']?.toString() ?? '',
      );
}

class AppNotification {
  final int id;
  final String title;
  final String message;
  final bool isRead;
  final String createdAt;

  AppNotification({
    required this.id,
    required this.title,
    required this.message,
    required this.isRead,
    required this.createdAt,
  });

  factory AppNotification.fromJson(Map<String, dynamic> j) => AppNotification(
        id: (j['id'] as num?)?.toInt() ?? 0,
        title: j['title']?.toString() ?? '',
        message: j['message']?.toString() ?? '',
        isRead: j['is_read'] == 1 || j['is_read'] == true,
        createdAt: j['created_at']?.toString() ?? '',
      );
}

class DashboardSummary {
  final double walletBalance;
  final int totalOrders;
  final int completedOrders;
  final int pendingOrders;
  final int processingOrders;
  final double totalSpent;
  final int favoritesCount;
  final int unreadNotifications;
  final List<OrderRecordItem> recentOrders;
  final List<WalletTransactionItem> recentTransactions;

  DashboardSummary({
    required this.walletBalance,
    required this.totalOrders,
    required this.completedOrders,
    required this.pendingOrders,
    required this.processingOrders,
    required this.totalSpent,
    required this.favoritesCount,
    required this.unreadNotifications,
    required this.recentOrders,
    required this.recentTransactions,
  });

  factory DashboardSummary.fromJson(Map<String, dynamic> j) {
    final stats = (j['stats'] as Map<String, dynamic>?) ?? {};
    final ordersList = (j['recentOrders'] as List? ?? [])
        .whereType<Map<String, dynamic>>()
        .map(OrderRecordItem.fromJson)
        .toList();
    final txList = (j['recentTransactions'] as List? ?? [])
        .whereType<Map<String, dynamic>>()
        .map(WalletTransactionItem.fromJson)
        .toList();

    return DashboardSummary(
      walletBalance: (j['wallet_balance'] as num?)?.toDouble() ?? 0.0,
      totalOrders: (stats['total_orders'] as num?)?.toInt() ?? 0,
      completedOrders: (stats['completed_orders'] as num?)?.toInt() ?? 0,
      pendingOrders: (stats['pending_orders'] as num?)?.toInt() ?? 0,
      processingOrders: (stats['processing_orders'] as num?)?.toInt() ?? 0,
      totalSpent: (stats['total_spent'] as num?)?.toDouble() ?? 0.0,
      favoritesCount: (stats['favorites_count'] as num?)?.toInt() ?? 0,
      unreadNotifications:
          (stats['unread_notifications'] as num?)?.toInt() ?? 0,
      recentOrders: ordersList,
      recentTransactions: txList,
    );
  }
}
