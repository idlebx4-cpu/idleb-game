export interface User {
  id: number;
  full_name: string;
  email: string;
  phone: string;
  role: 'admin' | 'customer';
  is_active: number;
  email_verified: number;
  wallet_balance: number;
  firebase_uid?: string | null;
  auth_provider?: string;
  created_at: string;
}

export interface WalletTopup {
  id: number;
  topup_number: string;
  user_id?: number;
  payment_method_name: string;
  amount: number;
  currency: string;
  transfer_reference: string;
  proof_image_url: string;
  status: 'pending_review' | 'approved' | 'rejected';
  rejection_reason: string;
  admin_notes: string;
  reviewed_at: string | null;
  created_at: string;
  customer_name?: string;
  customer_email?: string;
  customer_phone?: string;
  customer_wallet_balance?: number;
}

export interface WalletTransaction {
  id: number;
  type: 'topup' | 'order_payment' | 'refund' | 'admin_adjustment';
  amount: number;
  balance_after: number;
  reference_type: string;
  reference_id: number | null;
  description: string;
  created_at: string;
}

export interface Category {
  id: number;
  name: string;
  name_en: string;
  slug: string;
  description: string;
  image_url: string;
  parent_id: number | null;
  sort_order: number;
  show_on_home: number;
  is_active: number;
  product_count?: number;
}

export interface Product {
  id: number;
  name: string;
  name_en: string;
  description: string;
  category_id: number | null;
  category_name?: string;
  source_type: 'manual' | 'api';
  external_product_id?: number | null;
  external_category_name?: string;
  product_type: 'quantity' | 'package' | 'specific_package' | 'manual' | string;
  qty_values_json: string | null;
  params_json: string;
  provider_price?: number;
  pricing_mode?: 'fixed_price' | 'fixed_margin' | 'percent_margin';
  margin_value?: number;
  selling_price: number;
  compare_at_price?: number;
  offer_badge?: string;
  created_at?: string;
  price_locked?: number;
  image_url: string;
  is_available: number;
  is_visible?: number;
  is_featured: number;
  is_bestseller: number;
  sort_order: number;
  needs_review?: number;
  sync_issue?: string;
  last_synced_at?: string | null;
}

export interface PaymentMethod {
  id: number;
  name: string;
  code: string;
  account_number: string;
  account_holder: string;
  qr_image_url: string;
  instructions: string;
  is_active?: number;
  sort_order: number;
}

export interface OrderRecord {
  id: number;
  order_number: string;
  order_uuid: string;
  user_id: number;
  product_id: number;
  product_name: string;
  source_type?: 'manual' | 'api';
  external_product_id?: number | null;
  quantity: number;
  unit_provider_cost?: number;
  unit_selling_price: number;
  total_cost?: number;
  total_price: number;
  profit_amount?: number;
  currency: string;
  customer_inputs_json: string;
  payment_method_id: number | null;
  payment_method_name: string;
  payment_status: 'awaiting_payment' | 'pending_review' | 'confirmed' | 'rejected';
  fulfillment_status: 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled';
  order_status: string;
  provider_order_id?: string | null;
  provider_status?: string | null;
  provider_response_json?: string | null;
  provider_error?: string | null;
  fulfillment_locked?: number;
  admin_notes?: string;
  created_at: string;
  updated_at: string;
  transfer_reference?: string;
  proof_image_url?: string;
  rejection_reason?: string;
  customer_name?: string;
  customer_email?: string;
  customer_phone?: string;
}

export interface NotificationItem {
  id: number;
  user_id: number | null;
  target_role: 'admin' | 'customer';
  type: string;
  title: string;
  message: string;
  related_order_id: number | null;
  is_read: number;
  created_at: string;
}

export interface Announcement {
  id: number;
  title: string;
  badge_text: string;
  link_type: 'none' | 'url' | 'category' | 'wallet' | 'orders';
  link_value: string;
  accent_style: 'burgundy' | 'gold' | 'emerald' | 'obsidian';
  sort_order: number;
  is_active: number;
  created_at?: string;
  updated_at?: string;
}

export interface StoreSettings {
  site_name: string;
  site_description: string;
  site_logo: string;
  hero_image: string;
  hero_title: string;
  hero_subtitle: string;
  primary_color: string;
  accent_color: string;
  currency: string;
  currency_symbol: string;
  decimal_places: string;
  default_margin_type: string;
  default_margin_value: string;
  cart_enabled: string;
  maintenance_mode: string;
  contact_email: string;
  contact_phone: string;
  instagram_handle: string;
  developer_name: string;
  alofoq_base_url: string;
  auto_sync_interval_minutes?: string;
  ad_bar_enabled?: string;
  ad_bar_speed?: 'slow' | 'medium' | 'fast' | string;
  ad_bar_shimmer?: string;
}

export interface CartItem {
  cartId: string;
  product: Product;
  quantity: number;
  customerInputs: Record<string, string>;
}

export interface StoredCartEntry {
  cartId: string;
  productId: number;
  quantity: number;
  customerInputs: Record<string, string>;
}

export type SortOption = 'popular' | 'newest' | 'price_asc' | 'price_desc';

export interface StoreProductsResponse {
  items: Product[];
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
}

export interface ApiSyncRun {
  id: number;
  trigger_type: 'manual' | 'scheduled';
  status: 'running' | 'success' | 'partial' | 'failed';
  provider_total: number;
  inserted_count: number;
  updated_count: number;
  deactivated_count: number;
  failed_count: number;
  missing_category_count: number;
  invalid_price_count: number;
  error_message: string;
  report_json: string;
  started_at: string;
  finished_at: string | null;
}

export interface AlofoqCompareItem {
  external_id: number;
  name: string;
  category_name: string;
  provider_price: number;
  provider_available: boolean;
  product_type: string;
  local_id: number | null;
  local_name: string | null;
  local_selling_price: number | null;
  local_is_available: boolean | null;
  local_is_visible: boolean | null;
  sync_issue: string;
  sync_state: 'not_imported' | 'synced' | 'unavailable_local' | 'needs_review' | 'hidden_local';
}

export interface DashboardPayload {
  wallet_balance: number;
  currency: string;
  stats: {
    total_orders: number;
    completed_orders: number;
    processing_orders: number;
    pending_orders: number;
    rejected_orders: number;
    total_spent: number;
    favorites_count: number;
    unread_notifications: number;
  };
  recentOrders: OrderRecord[];
  recentTransactions: WalletTransaction[];
  recentNotifications: NotificationItem[];
}

