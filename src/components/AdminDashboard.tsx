import { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  ShoppingCart,
  Package,
  DollarSign,
  FolderTree,
  Users,
  CreditCard,
  Image as ImageIcon,
  PlugZap,
  Settings as SettingsIcon,
  RefreshCw,
  Plus,
  Trash2,
  Edit3,
  CheckCircle2,
  XCircle,
  Search,
  Upload,
  Menu,
  X,
  ArrowRight,
  Copy,
  Check,
  Shield,
  TrendingUp,
  Wallet,
  Megaphone,
  Download,
} from 'lucide-react';
import { apiFetch, formatMoney, getAuthToken } from '../lib/api';
import type {
  Category,
  OrderRecord,
  PaymentMethod,
  Product,
  StoreSettings,
  User,
  WalletTopup,
} from '../types';
import { OrderStatusBadge, PaymentStatusLabel } from './StatusText';
import { SmartImage } from './LuxuryFallbackVisual';
import { AdminProfitAnalytics } from './AdminProfitAnalytics';
import { AdminAnnouncementsPanel } from './AdminAnnouncementsPanel';
import { AdminApiSection, type ApiLogRow } from './AdminApiSection';

type AdminTab =
  | 'overview'
  | 'profits'
  | 'announcements'
  | 'orders'
  | 'topups'
  | 'products'
  | 'pricing'
  | 'categories'
  | 'customers'
  | 'payments'
  | 'media'
  | 'api'
  | 'settings';

interface AdminDashboardProps {
  currentUser: User;
  settings: StoreSettings;
  onRefreshStore: () => Promise<void>;
  onUserUpdated: (u: User) => void;
  onExitAdmin: () => void;
}

interface OverviewResponse {
  stats: {
    total_sales: number;
    total_profit: number;
    total_orders: number;
    new_orders: number;
    completed_orders: number;
    rejected_orders: number;
    pending_payments: number;
    total_customers: number;
    active_products: number;
  };
  chart: Array<{ day: string; sales: number; profit: number; orders_count: number }>;
  alofoqStatus: {
    configured: boolean;
    connected: boolean;
    balance: number | null;
    email: string | null;
    error?: string;
  };
}

interface CustomerRow extends User {
  orders_count: number;
  total_spent: number;
}

export function AdminDashboard({
  currentUser,
  settings,
  onRefreshStore,
  onUserUpdated,
  onExitAdmin,
}: AdminDashboardProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [exportZipLoading, setExportZipLoading] = useState(false);

  const symbol = settings.currency_symbol || '$';
  const dp = Number(settings.decimal_places || 2);

  function showToast(type: 'ok' | 'err', text: string) {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  }

  async function handleDownloadProjectZip() {
    setExportZipLoading(true);
    try {
      const token = getAuthToken();
      const headers = new Headers();
      headers.set('X-Requested-With', 'IDLEB-GAMS-SPA');
      if (token) headers.set('Authorization', `Bearer ${token}`);

      const res = await fetch('/api/admin/export-zip', {
        method: 'GET',
        headers,
        credentials: 'include',
      });
      if (!res.ok) {
        throw new Error('تعذر تصدير حزمة الموقع');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `idleb-gams-full-site-${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('ok', 'تم تنزيل ملف الموقع المضغوط (ZIP) بجميع المميزات');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'تعذر تنزيل الملف المضغوط');
    } finally {
      setExportZipLoading(false);
    }
  }

  // ========================
  // 1. OVERVIEW STATE
  // ========================
  const [range, setRange] = useState<'today' | 'week' | 'month' | 'year' | 'custom'>('month');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);

  async function loadOverview() {
    setOverviewLoading(true);
    try {
      const qs = new URLSearchParams({ range });
      if (range === 'custom' && customFrom) {
        qs.set('from', customFrom);
        if (customTo) qs.set('to', customTo);
      }
      const data = await apiFetch<OverviewResponse>(`/api/admin/overview?${qs.toString()}`);
      setOverview(data);
    } catch (e) {
      showToast('err', e instanceof Error ? e.message : 'تعذر تحميل الإحصائيات');
    } finally {
      setOverviewLoading(false);
    }
  }

  // ========================
  // 2. ORDERS STATE
  // ========================
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [orderSearch, setOrderSearch] = useState('');
  const [orderPayFilter, setOrderPayFilter] = useState('');
  const [orderFulfillFilter, setOrderFulfillFilter] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [manualNote, setManualNote] = useState('');
  const [orderActionLoading, setOrderActionLoading] = useState(false);

  async function loadOrders() {
    try {
      const qs = new URLSearchParams();
      if (orderSearch.trim()) qs.set('search', orderSearch.trim());
      if (orderPayFilter) qs.set('payment_status', orderPayFilter);
      if (orderFulfillFilter) qs.set('fulfillment_status', orderFulfillFilter);
      const res = await apiFetch<{ orders: OrderRecord[] }>(`/api/admin/orders?${qs.toString()}`);
      setOrders(res.orders);
    } catch (e) {
      showToast('err', e instanceof Error ? e.message : 'تعذر تحميل الطلبات');
    }
  }

  async function handleConfirmOrder(orderId: number) {
    setOrderActionLoading(true);
    try {
      const res = await apiFetch<{ order: OrderRecord; message?: string }>(
        `/api/admin/orders/${orderId}/confirm-payment`,
        { method: 'POST' }
      );
      showToast('ok', res.message || 'تم تأكيد الدفع ومعالجة الشحن');
      await loadOrders();
      setSelectedOrder(res.order);
    } catch (e) {
      showToast('err', e instanceof Error ? e.message : 'فشل تأكيد الطلب');
    } finally {
      setOrderActionLoading(false);
    }
  }

  async function handleRejectOrder(orderId: number) {
    setOrderActionLoading(true);
    try {
      await apiFetch(`/api/admin/orders/${orderId}/reject-payment`, {
        method: 'POST',
        body: JSON.stringify({ reason: rejectReason || 'تعذر مطابقة إيصال التحويل' }),
      });
      showToast('ok', 'تم رفض الدفع وإشعار العميل');
      setRejectReason('');
      await loadOrders();
      setSelectedOrder(null);
    } catch (e) {
      showToast('err', e instanceof Error ? e.message : 'فشل رفض الطلب');
    } finally {
      setOrderActionLoading(false);
    }
  }

  async function handleRecheckOrder(orderId: number) {
    setOrderActionLoading(true);
    try {
      const res = await apiFetch<{ order: OrderRecord }>(`/api/admin/orders/${orderId}/recheck`, {
        method: 'POST',
      });
      showToast('ok', 'تم تحديث حالة الطلب من مزود الخدمة');
      await loadOrders();
      setSelectedOrder(res.order);
    } catch (e) {
      showToast('err', e instanceof Error ? e.message : 'تعذر التحقق من الحالة');
    } finally {
      setOrderActionLoading(false);
    }
  }

  async function handleManualStatus(orderId: number, fulfillment_status: string) {
    setOrderActionLoading(true);
    try {
      const res = await apiFetch<{ order: OrderRecord }>(`/api/admin/orders/${orderId}/manual-status`, {
        method: 'POST',
        body: JSON.stringify({ fulfillment_status, admin_notes: manualNote }),
      });
      showToast('ok', 'تم تحديث حالة الشحن بنجاح');
      await loadOrders();
      setSelectedOrder(res.order);
    } catch (e) {
      showToast('err', e instanceof Error ? e.message : 'فشل تحديث الحالة');
    } finally {
      setOrderActionLoading(false);
    }
  }

  // ========================
  // 2B. WALLET TOP-UPS STATE
  // ========================
  const [topups, setTopups] = useState<WalletTopup[]>([]);
  const [topupStats, setTopupStats] = useState<{
    pending_count: number;
    pending_amount: number;
    approved_amount: number;
    total_count: number;
  }>({ pending_count: 0, pending_amount: 0, approved_amount: 0, total_count: 0 });
  const [topupStatusFilter, setTopupStatusFilter] = useState<string>('pending_review');
  const [topupSearch, setTopupSearch] = useState('');
  const [selectedTopup, setSelectedTopup] = useState<WalletTopup | null>(null);
  const [topupApproveAmount, setTopupApproveAmount] = useState('');
  const [topupAdminNotes, setTopupAdminNotes] = useState('');
  const [topupRejectReason, setTopupRejectReason] = useState('');
  const [topupActionLoading, setTopupActionLoading] = useState(false);

  async function loadTopups() {
    try {
      const qs = new URLSearchParams();
      if (topupStatusFilter) qs.set('status', topupStatusFilter);
      if (topupSearch.trim()) qs.set('search', topupSearch.trim());
      const res = await apiFetch<{
        topups: WalletTopup[];
        stats: typeof topupStats;
      }>(`/api/admin/wallet-topups?${qs.toString()}`);
      setTopups(res.topups);
      if (res.stats) setTopupStats(res.stats);
    } catch (e) {
      showToast('err', e instanceof Error ? e.message : 'تعذر تحميل طلبات شحن الرصيد');
    }
  }

  async function handleApproveTopup(topupId: number) {
    setTopupActionLoading(true);
    try {
      const res = await apiFetch<{ topup: WalletTopup; newBalance: number }>(
        `/api/admin/wallet-topups/${topupId}/approve`,
        {
          method: 'POST',
          body: JSON.stringify({
            approved_amount: topupApproveAmount ? Number(topupApproveAmount) : undefined,
            admin_notes: topupAdminNotes,
          }),
        }
      );
      showToast('ok', `تم اعتماد الطلب وإضافة الرصيد. رصيد العميل الجديد: ${formatMoney(res.newBalance, symbol, dp)}`);
      setSelectedTopup(null);
      await loadTopups();
    } catch (e) {
      showToast('err', e instanceof Error ? e.message : 'تعذر اعتماد طلب الشحن');
    } finally {
      setTopupActionLoading(false);
    }
  }

  async function handleRejectTopup(topupId: number) {
    setTopupActionLoading(true);
    try {
      await apiFetch(`/api/admin/wallet-topups/${topupId}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: topupRejectReason || 'تعذر مطابقة إيصال التحويل عبر شام كاش' }),
      });
      showToast('ok', 'تم رفض طلب شحن الرصيد وإشعار العميل');
      setTopupRejectReason('');
      setSelectedTopup(null);
      await loadTopups();
    } catch (e) {
      showToast('err', e instanceof Error ? e.message : 'تعذر رفض الطلب');
    } finally {
      setTopupActionLoading(false);
    }
  }

  // ========================
  // 3 & 4. PRODUCTS & PRICING
  // ========================
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const [productSourceFilter, setProductSourceFilter] = useState<
    'all' | 'manual' | 'api' | 'unavailable' | 'needs_review'
  >('all');
  const [editingProduct, setEditingProduct] = useState<Partial<Product> & {
    qty_min?: number;
    qty_max?: number;
    qty_options_text?: string;
    params_text?: string;
  } | null>(null);

  const [bulkCatId, setBulkCatId] = useState<string>('');
  const [bulkMode, setBulkMode] = useState<'percent_margin' | 'fixed_margin'>('percent_margin');
  const [bulkValue, setBulkValue] = useState<string>('15');
  const [pricingEdits, setPricingEdits] = useState<
    Record<number, { pricing_mode: string; margin_value: string; selling_price: string }>
  >({});

  async function loadProductsAndCategories() {
    try {
      const [pRes, cRes] = await Promise.all([
        apiFetch<{ products: Product[] }>('/api/admin/products'),
        apiFetch<{ categories: Category[] }>('/api/admin/categories'),
      ]);
      setProducts(pRes.products);
      setCategories(cRes.categories);
      const map: Record<number, { pricing_mode: string; margin_value: string; selling_price: string }> = {};
      for (const p of pRes.products) {
        map[p.id] = {
          pricing_mode: p.pricing_mode || 'fixed_price',
          margin_value: String(p.margin_value ?? 0),
          selling_price: String(p.selling_price ?? 0),
        };
      }
      setPricingEdits(map);
    } catch (e) {
      showToast('err', e instanceof Error ? e.message : 'تعذر تحميل المنتجات والأقسام');
    }
  }

  function openProductForm(p?: Product) {
    if (!p) {
      setEditingProduct({
        name: '',
        name_en: '',
        description: '',
        category_id: categories[0]?.id ?? null,
        source_type: 'manual',
        product_type: 'package',
        qty_min: 1,
        qty_max: 1000,
        qty_options_text: '1, 2, 5',
        params_text: 'معرف اللاعب (Player ID)',
        provider_price: 0,
        pricing_mode: 'fixed_price',
        margin_value: 0,
        selling_price: 1,
        compare_at_price: 0,
        offer_badge: '',
        image_url: '',
        is_available: 1,
        is_visible: 1,
        is_featured: 0,
        is_bestseller: 0,
        sort_order: 10,
      });
      return;
    }

    let qtyMin = 1;
    let qtyMax = 1000;
    let qtyOptsText = '';
    if (p.qty_values_json) {
      try {
        const parsed = JSON.parse(p.qty_values_json);
        if (Array.isArray(parsed)) qtyOptsText = parsed.join(', ');
        else if (parsed && typeof parsed === 'object') {
          qtyMin = Number(parsed.min || 1);
          qtyMax = Number(parsed.max || 1000);
        }
      } catch {
        // ignore
      }
    }
    let paramsText = '';
    try {
      const pa = JSON.parse(p.params_json || '[]');
      if (Array.isArray(pa)) paramsText = pa.join(', ');
    } catch {
      // ignore
    }

    setEditingProduct({
      ...p,
      qty_min: qtyMin,
      qty_max: qtyMax,
      qty_options_text: qtyOptsText,
      params_text: paramsText,
    });
  }

  async function handleSaveProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!editingProduct) return;
    try {
      const payload = {
        ...editingProduct,
        params: (editingProduct.params_text || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        qty_options: (editingProduct.qty_options_text || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      };
      if (editingProduct.id) {
        await apiFetch(`/api/admin/products/${editingProduct.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showToast('ok', 'تم تحديث المنتج بنجاح');
      } else {
        await apiFetch('/api/admin/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('ok', 'تم إضافة المنتج اليدوي بنجاح');
      }
      setEditingProduct(null);
      await loadProductsAndCategories();
      await onRefreshStore();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'فشل حفظ المنتج');
    }
  }

  async function handleDeleteProduct(id: number) {
    try {
      const res = await apiFetch<{ message?: string }>(`/api/admin/products/${id}`, { method: 'DELETE' });
      showToast('ok', res.message || 'تم حذف المنتج');
      await loadProductsAndCategories();
      await onRefreshStore();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'تعذر حذف المنتج');
    }
  }

  async function handleSaveSinglePrice(prod: Product) {
    const edit = pricingEdits[prod.id];
    if (!edit) return;
    try {
      await apiFetch(`/api/admin/products/${prod.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          pricing_mode: edit.pricing_mode,
          margin_value: Number(edit.margin_value),
          selling_price: Number(edit.selling_price),
          price_locked: 1,
        }),
      });
      showToast('ok', `تم تحديث تسعير ${prod.name}`);
      await loadProductsAndCategories();
      await onRefreshStore();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'فشل تحديث السعر');
    }
  }

  async function handleBulkPricing() {
    try {
      const res = await apiFetch<{ updatedCount: number }>('/api/admin/products/bulk-pricing', {
        method: 'POST',
        body: JSON.stringify({
          category_id: bulkCatId ? Number(bulkCatId) : undefined,
          pricing_mode: bulkMode,
          margin_value: Number(bulkValue),
        }),
      });
      showToast('ok', `تم تطبيق التسعير الجماعي على ${res.updatedCount} منتجاً`);
      await loadProductsAndCategories();
      await onRefreshStore();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'فشل التسعير الجماعي');
    }
  }

  // ========================
  // 5. CATEGORIES CRUD
  // ========================
  const [editingCategory, setEditingCategory] = useState<Partial<Category> | null>(null);

  async function handleSaveCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!editingCategory) return;
    try {
      if (editingCategory.id) {
        await apiFetch(`/api/admin/categories/${editingCategory.id}`, {
          method: 'PUT',
          body: JSON.stringify(editingCategory),
        });
        showToast('ok', 'تم تعديل القسم');
      } else {
        await apiFetch('/api/admin/categories', {
          method: 'POST',
          body: JSON.stringify(editingCategory),
        });
        showToast('ok', 'تم إنشاء القسم');
      }
      setEditingCategory(null);
      await loadProductsAndCategories();
      await onRefreshStore();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'تعذر حفظ القسم');
    }
  }

  async function handleDeleteCategory(id: number) {
    try {
      await apiFetch(`/api/admin/categories/${id}`, { method: 'DELETE' });
      showToast('ok', 'تم حذف القسم');
      await loadProductsAndCategories();
      await onRefreshStore();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'تعذر حذف القسم');
    }
  }

  // ========================
  // 6. CUSTOMERS
  // ========================
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [custSearch, setCustSearch] = useState('');
  const [selectedCustomerDetail, setSelectedCustomerDetail] = useState<{
    customer: User;
    orders: OrderRecord[];
    resetCode?: string;
  } | null>(null);

  async function loadCustomers() {
    try {
      const qs = custSearch.trim() ? `?search=${encodeURIComponent(custSearch.trim())}` : '';
      const res = await apiFetch<{ customers: CustomerRow[] }>(`/api/admin/customers${qs}`);
      setCustomers(res.customers);
    } catch (e) {
      showToast('err', e instanceof Error ? e.message : 'تعذر تحميل العملاء');
    }
  }

  async function handleToggleCustomer(c: CustomerRow, updates: { is_active?: boolean; role?: string; issue_reset_code?: boolean }) {
    try {
      const res = await apiFetch<{ customer: User; reset_code?: string }>(`/api/admin/customers/${c.id}`, {
        method: 'PUT',
        body: JSON.stringify(updates),
      });
      if (res.reset_code) {
        showToast('ok', `رمز الاستعادة المؤقت: ${res.reset_code}`);
        if (selectedCustomerDetail) {
          setSelectedCustomerDetail({ ...selectedCustomerDetail, resetCode: res.reset_code });
        }
      } else {
        showToast('ok', 'تم تحديث حساب العميل');
      }
      await loadCustomers();
    } catch (e) {
      showToast('err', e instanceof Error ? e.message : 'تعذر التحديث');
    }
  }

  async function openCustomerDetails(id: number) {
    try {
      const res = await apiFetch<{ customer: User; orders: OrderRecord[] }>(`/api/admin/customers/${id}`);
      setSelectedCustomerDetail(res);
    } catch (e) {
      showToast('err', e instanceof Error ? e.message : 'تعذر عرض تفاصيل العميل');
    }
  }

  const [walletAdjustModal, setWalletAdjustModal] = useState<{ customer: CustomerRow; amount: string; note: string } | null>(null);

  async function handleAdjustWallet(e: React.FormEvent) {
    e.preventDefault();
    if (!walletAdjustModal) return;
    try {
      const res = await apiFetch<{ wallet_balance: number }>(
        `/api/admin/customers/${walletAdjustModal.customer.id}/wallet-adjust`,
        {
          method: 'POST',
          body: JSON.stringify({
            amount: Number(walletAdjustModal.amount),
            note: walletAdjustModal.note || 'تعديل رصيد من الإدارة',
          }),
        }
      );
      showToast('ok', `تم تحديث رصيد العميل إلى ${formatMoney(res.wallet_balance, symbol, dp)}`);
      setWalletAdjustModal(null);
      await loadCustomers();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'تعذر تعديل الرصيد');
    }
  }

  // ========================
  // 7. PAYMENT METHODS
  // ========================
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [editingPm, setEditingPm] = useState<Partial<PaymentMethod> | null>(null);

  async function loadPaymentMethods() {
    try {
      const res = await apiFetch<{ paymentMethods: PaymentMethod[] }>('/api/admin/payment-methods');
      setPaymentMethods(res.paymentMethods);
    } catch (e) {
      showToast('err', e instanceof Error ? e.message : 'تعذر تحميل طرق الدفع');
    }
  }

  async function handleSavePm(e: React.FormEvent) {
    e.preventDefault();
    if (!editingPm) return;
    try {
      if (editingPm.id) {
        await apiFetch(`/api/admin/payment-methods/${editingPm.id}`, {
          method: 'PUT',
          body: JSON.stringify(editingPm),
        });
        showToast('ok', 'تم تحديث طريقة الدفع');
      } else {
        await apiFetch('/api/admin/payment-methods', {
          method: 'POST',
          body: JSON.stringify(editingPm),
        });
        showToast('ok', 'تم إضافة طريقة الدفع');
      }
      setEditingPm(null);
      await loadPaymentMethods();
      await onRefreshStore();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'فشل الحفظ');
    }
  }

  async function handleDeletePm(id: number) {
    try {
      await apiFetch(`/api/admin/payment-methods/${id}`, { method: 'DELETE' });
      showToast('ok', 'تم حذف طريقة الدفع');
      await loadPaymentMethods();
      await onRefreshStore();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'تعذر الحذف');
    }
  }

  // ========================
  // 8. MEDIA LIBRARY & UPLOAD
  // ========================
  const [images, setImages] = useState<Array<{ filename: string; url: string; removable: boolean }>>([]);
  const [copiedUrl, setCopiedUrl] = useState<string>('');

  async function loadImages() {
    try {
      const res = await apiFetch<{ images: Array<{ filename: string; url: string; removable: boolean }> }>(
        '/api/admin/images'
      );
      setImages(res.images);
    } catch {
      // ignore
    }
  }

  async function uploadImageFile(file: File): Promise<string | null> {
    const fd = new FormData();
    fd.append('image', file);
    try {
      const res = await apiFetch<{ url: string }>('/api/admin/upload-image', {
        method: 'POST',
        body: fd,
      });
      showToast('ok', 'تم رفع الصورة بنجاح');
      await loadImages();
      return res.url;
    } catch (e) {
      showToast('err', e instanceof Error ? e.message : 'فشل رفع الصورة');
      return null;
    }
  }

  async function handleDeleteImage(filename: string) {
    try {
      await apiFetch(`/api/admin/images/${encodeURIComponent(filename)}`, { method: 'DELETE' });
      showToast('ok', 'تم حذف الصورة');
      await loadImages();
    } catch (e) {
      showToast('err', e instanceof Error ? e.message : 'تعذر حذف الصورة');
    }
  }

  // ========================
  // 9. ALOFOQ API & LOGS
  // ========================
  const [apiLogs, setApiLogs] = useState<ApiLogRow[]>([]);

  async function loadApiLogs() {
    try {
      const res = await apiFetch<{ logs: ApiLogRow[] }>('/api/admin/alofoq/logs');
      setApiLogs(res.logs);
    } catch {
      // ignore
    }
  }

  // ========================
  // 10. SETTINGS & ADMIN ACCOUNT
  // ========================
  const [settingsForm, setSettingsForm] = useState<StoreSettings>(settings);
  const [activityLogs, setActivityLogs] = useState<Array<{
    id: number;
    admin_name: string;
    action: string;
    entity_type: string;
    entity_id: string;
    created_at: string;
  }>>([]);
  const [adminAcc, setAdminAcc] = useState({
    full_name: currentUser.full_name,
    email: currentUser.email,
    phone: currentUser.phone,
    current_password: '',
    new_password: '',
    confirm_new_password: '',
  });

  useEffect(() => {
    setSettingsForm(settings);
  }, [settings]);

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify(settingsForm),
      });
      showToast('ok', 'تم حفظ إعدادات المنصة');
      await onRefreshStore();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'تعذر حفظ الإعدادات');
    }
  }

  async function handleSaveAdminProfile(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch<{ user: User }>('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({
          full_name: adminAcc.full_name,
          email: adminAcc.email,
          phone: adminAcc.phone,
          current_password: adminAcc.current_password || undefined,
          new_password: adminAcc.new_password || undefined,
          confirm_new_password: adminAcc.confirm_new_password || undefined,
        }),
      });
      onUserUpdated(res.user);
      setAdminAcc((p) => ({ ...p, current_password: '', new_password: '', confirm_new_password: '' }));
      showToast('ok', 'تم تحديث حساب المدير');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'تعذر تحديث الحساب');
    }
  }

  async function loadActivityLogs() {
    try {
      const res = await apiFetch<{ logs: typeof activityLogs }>('/api/admin/activity-logs');
      setActivityLogs(res.logs);
    } catch {
      // ignore
    }
  }

  // Load data when switching tabs
  useEffect(() => {
    if (tab === 'overview') loadOverview();
    else if (tab === 'announcements') loadProductsAndCategories();
    else if (tab === 'orders') loadOrders();
    else if (tab === 'topups') loadTopups();
    else if (tab === 'products' || tab === 'pricing' || tab === 'categories') loadProductsAndCategories();
    else if (tab === 'customers') loadCustomers();
    else if (tab === 'payments') loadPaymentMethods();
    else if (tab === 'media') loadImages();
    else if (tab === 'api') {
      loadOverview();
      loadApiLogs();
    } else if (tab === 'settings') loadActivityLogs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  useEffect(() => {
    if (tab === 'topups') loadTopups();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topupStatusFilter]);

  useEffect(() => {
    if (tab === 'overview') loadOverview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range]);

  const navItems: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: 'لوحة الإحصائيات', icon: LayoutDashboard },
    { id: 'profits', label: 'تقارير الأرباح والهوامش', icon: TrendingUp },
    { id: 'announcements', label: 'شريط الإعلانات', icon: Megaphone },
    { id: 'orders', label: 'إدارة الطلبات', icon: ShoppingCart },
    { id: 'topups', label: 'طلبات شحن الرصيد', icon: Wallet },
    { id: 'products', label: 'إدارة المنتجات', icon: Package },
    { id: 'pricing', label: 'الأسعار والأرباح', icon: DollarSign },
    { id: 'categories', label: 'إدارة الأقسام', icon: FolderTree },
    { id: 'customers', label: 'إدارة العملاء', icon: Users },
    { id: 'payments', label: 'طرق الدفع', icon: CreditCard },
    { id: 'media', label: 'صور الموقع', icon: ImageIcon },
    { id: 'api', label: 'ربط وسجلات API', icon: PlugZap },
    { id: 'settings', label: 'الإعدادات والأمان', icon: SettingsIcon },
  ];

  const filteredProducts = products.filter((p) => {
    if (productSourceFilter === 'manual' && p.source_type !== 'manual') return false;
    if (productSourceFilter === 'api' && p.source_type !== 'api') return false;
    if (productSourceFilter === 'unavailable' && p.is_available) return false;
    if (productSourceFilter === 'needs_review' && !p.needs_review) return false;
    if (productSearch.trim()) {
      const q = productSearch.trim().toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        (p.category_name || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const maxChartVal = Math.max(
    1,
    ...(overview?.chart || []).map((d) => Math.max(d.sales, d.profit))
  );

  return (
    <div className="min-h-screen bg-[#0B0B0D] text-[#F3F1EF] lg:flex">
      {/* Toast Notification */}
      {toast ? (
        <div
          className={`fixed bottom-5 left-5 z-50 rounded-xl border px-4 py-3 text-sm font-medium shadow-2xl ${
            toast.type === 'ok'
              ? 'border-emerald-500/40 bg-emerald-950/90 text-emerald-100'
              : 'border-rose-500/40 bg-rose-950/90 text-rose-100'
          }`}
        >
          {toast.text}
        </div>
      ) : null}

      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen ? (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-40 bg-black/70 lg:hidden"
        />
      ) : null}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 right-0 z-50 flex w-68 flex-col border-l border-white/[0.08] bg-[#101013] transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div>
            <p className="text-sm font-bold tracking-tight text-[#F3F1EF]">{settings.site_name}</p>
            <p className="text-xs text-[#C5A46D]">الإدارة التنفيذية</p>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-[#9A989E] hover:text-[#F3F1EF]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setSidebarOpen(false);
                }}
                className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#35101B]/70 text-[#F3F1EF] border border-[#C5A46D]/40'
                    : 'text-[#9A989E] hover:bg-white/[0.04] hover:text-[#F3F1EF]'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#C5A46D]' : ''}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-white/[0.08] p-4">
          <button
            type="button"
            onClick={onExitAdmin}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#141417] px-4 py-2.5 text-xs font-medium text-[#F3F1EF] hover:border-[#C5A46D]/50 transition-colors cursor-pointer"
          >
            <ArrowRight className="h-3.5 w-3.5 text-[#C5A46D]" />
            <span>العودة لواجهة المتجر</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0">
        {/* Top Admin Header */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-white/[0.08] bg-[#0B0B0D]/90 px-4 py-3.5 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 text-[#F3F1EF] lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="text-xs text-[#9A989E]">
              <span>لوحة التحكم</span>
              <span className="mx-2">/</span>
              <span className="font-semibold text-[#F3F1EF]">
                {navItems.find((n) => n.id === tab)?.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs text-[#9A989E]">
            <span className="hidden sm:inline">{currentUser.full_name}</span>
            <span className="text-[#C5A46D] font-semibold">Admin</span>
          </div>
        </header>

        <main className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto">
          {/* ================= OVERVIEW TAB ================= */}
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-xl font-bold text-[#F3F1EF]">ملخص الأداء والمبيعات</h1>
                  <p className="mt-1 text-xs text-[#9A989E]">
                    مؤشرات مالية وتشغيلية حية من قاعدة البيانات ومزود الخدمة.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      ['today', 'اليوم'],
                      ['week', 'الأسبوع'],
                      ['month', 'الشهر'],
                      ['year', 'السنة'],
                      ['custom', 'مخصص'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setRange(id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        range === id
                          ? 'bg-[#571729] text-[#F3F1EF]'
                          : 'border border-white/10 bg-[#141417] text-[#9A989E] hover:text-[#F3F1EF]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                  {range === 'custom' && (
                    <div className="flex items-center gap-2">
                      <input
                        type="date"
                        value={customFrom}
                        onChange={(e) => setCustomFrom(e.target.value)}
                        className="rounded-lg border border-white/10 bg-[#141417] px-2.5 py-1.5 text-xs text-[#F3F1EF]"
                      />
                      <input
                        type="date"
                        value={customTo}
                        onChange={(e) => setCustomTo(e.target.value)}
                        className="rounded-lg border border-white/10 bg-[#141417] px-2.5 py-1.5 text-xs text-[#F3F1EF]"
                      />
                      <button
                        type="button"
                        onClick={loadOverview}
                        className="rounded-lg bg-[#571729] px-3 py-1.5 text-xs font-medium text-[#F3F1EF] cursor-pointer"
                      >
                        تطبيق
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* 10 KPI Cards */}
              {overviewLoading && !overview ? (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                  {Array.from({ length: 10 }).map((_, i) => (
                    <div key={i} className="h-24 animate-pulse rounded-2xl border border-white/10 bg-[#141417]" />
                  ))}
                </div>
              ) : overview ? (
                <>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                    {[
                      { label: 'إجمالي المبيعات', value: formatMoney(overview.stats.total_sales, symbol, dp) },
                      { label: 'أرباح المتجر', value: formatMoney(overview.stats.total_profit, symbol, dp) },
                      { label: 'عدد الطلبات', value: String(overview.stats.total_orders) },
                      { label: 'الطلبات الجديدة', value: String(overview.stats.new_orders) },
                      { label: 'الطلبات المكتملة', value: String(overview.stats.completed_orders) },
                      { label: 'الطلبات المرفوضة', value: String(overview.stats.rejected_orders) },
                      { label: 'طلبات الدفع المعلقة', value: String(overview.stats.pending_payments) },
                      { label: 'عدد العملاء', value: String(overview.stats.total_customers) },
                      { label: 'المنتجات النشطة', value: String(overview.stats.active_products) },
                      {
                        label: 'رصيد API وحالة الربط',
                        value: overview.alofoqStatus.connected
                          ? formatMoney(overview.alofoqStatus.balance || 0, '$', 3)
                          : overview.alofoqStatus.configured
                            ? 'تعذر الاتصال'
                            : 'غير مضبوط',
                      },
                    ].map((kpi) => (
                      <div key={kpi.label} className="surface-card rounded-2xl p-4">
                        <p className="text-xs text-[#9A989E]">{kpi.label}</p>
                        <p className="mt-2 text-xl font-bold font-mono-nums text-[#F3F1EF]">
                          {kpi.value}
                        </p>
                      </div>
                    ))}
                  </div>

                  {/* Sales & Profit Chart */}
                  <div className="surface-card rounded-2xl p-6">
                    <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <h2 className="text-base font-bold text-[#F3F1EF]">مخطط المبيعات والأرباح</h2>
                        <p className="text-xs text-[#9A989E]">
                          توزيع الإيرادات وصافي الربح اليومي ضمن الفترة المحددة
                        </p>
                      </div>
                      <div className="flex items-center gap-5 text-xs">
                        <span className="inline-flex items-center gap-2 text-[#F3F1EF]">
                          <span className="h-2.5 w-2.5 rounded-sm bg-[#571729]" /> المبيعات
                        </span>
                        <span className="inline-flex items-center gap-2 text-[#9A989E]">
                          <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> صافي الربح
                        </span>
                      </div>
                    </div>

                    {overview.chart.length === 0 ? (
                      <div className="py-12 text-center text-sm text-[#9A989E]">
                        لا توجد حركات مالية مسجلة في هذه الفترة بعد.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <div className="flex h-56 min-w-[540px] items-end gap-3 border-b border-white/10 pb-2">
                          {overview.chart.map((pt) => {
                            const salesPct = Math.max(4, Math.round((pt.sales / maxChartVal) * 100));
                            const profitPct = Math.max(2, Math.round((pt.profit / maxChartVal) * 100));
                            return (
                              <div key={pt.day} className="flex flex-1 flex-col items-center gap-2 h-full justify-end">
                                <div className="flex w-full max-w-[40px] items-end justify-center gap-1 h-44">
                                  <div
                                    title={`المبيعات: ${formatMoney(pt.sales, symbol, dp)}`}
                                    style={{ height: `${salesPct}%` }}
                                    className="w-3.5 rounded-t bg-[#571729] transition-all"
                                  />
                                  <div
                                    title={`الربح: ${formatMoney(pt.profit, symbol, dp)}`}
                                    style={{ height: `${profitPct}%` }}
                                    className="w-3.5 rounded-t bg-emerald-500/85 transition-all"
                                  />
                                </div>
                                <span className="text-[10px] font-mono-nums text-[#9A989E]">
                                  {pt.day.slice(5)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </>
              ) : null}
            </div>
          )}

          {/* ================= PROFITS & MARGINS TAB ================= */}
          {tab === 'profits' && currentUser.role === 'admin' && (
            <AdminProfitAnalytics currentUser={currentUser} settings={settings} />
          )}

          {/* ================= ORDERS TAB ================= */}
          {tab === 'orders' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-xl font-bold text-[#F3F1EF]">إدارة الطلبات والتحقق من الدفع</h1>
                <button
                  type="button"
                  onClick={loadOrders}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#141417] px-4 py-2 text-xs font-medium text-[#F3F1EF] hover:border-[#C5A46D] cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>تحديث</span>
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="relative">
                  <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9A989E]" />
                  <input
                    type="text"
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && loadOrders()}
                    placeholder="بحث برقم الطلب، العميل، المنتج..."
                    className="w-full rounded-xl border border-white/10 bg-[#141417] pr-10 pl-4 py-2.5 text-sm text-[#F3F1EF]"
                  />
                </div>
                <select
                  value={orderPayFilter}
                  onChange={(e) => setOrderPayFilter(e.target.value)}
                  className="rounded-xl border border-white/10 bg-[#141417] px-4 py-2.5 text-sm text-[#F3F1EF]"
                >
                  <option value="">كل حالات الدفع</option>
                  <option value="awaiting_payment">بانتظار الدفع</option>
                  <option value="pending_review">بانتظار مراجعة الدفع</option>
                  <option value="confirmed">تم تأكيد الدفع</option>
                  <option value="rejected">مرفوض</option>
                </select>
                <div className="flex gap-2">
                  <select
                    value={orderFulfillFilter}
                    onChange={(e) => setOrderFulfillFilter(e.target.value)}
                    className="flex-1 rounded-xl border border-white/10 bg-[#141417] px-4 py-2.5 text-sm text-[#F3F1EF]"
                  >
                    <option value="">كل حالات الشحن</option>
                    <option value="pending">معلق</option>
                    <option value="processing">جارٍ الشحن</option>
                    <option value="completed">مكتمل</option>
                    <option value="failed">فشل الشحن</option>
                    <option value="cancelled">ملغي</option>
                  </select>
                  <button
                    type="button"
                    onClick={loadOrders}
                    className="rounded-xl bg-[#571729] px-4 py-2.5 text-xs font-semibold text-[#F3F1EF] cursor-pointer"
                  >
                    تصفية
                  </button>
                </div>
              </div>

              <div className="surface-card overflow-hidden rounded-2xl">
                <div className="overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <thead className="border-b border-white/10 bg-white/[0.02] text-[#9A989E]">
                      <tr>
                        <th className="px-4 py-3.5 font-medium">رقم الطلب</th>
                        <th className="px-4 py-3.5 font-medium">العميل</th>
                        <th className="px-4 py-3.5 font-medium">المنتج</th>
                        <th className="px-4 py-3.5 font-medium">السعر</th>
                        <th className="px-4 py-3.5 font-medium">الدفع</th>
                        <th className="px-4 py-3.5 font-medium">الحالة</th>
                        <th className="px-4 py-3.5 font-medium">التاريخ</th>
                        <th className="px-4 py-3.5 font-medium">إجراء</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {orders.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="px-4 py-10 text-center text-[#9A989E]">
                            لا توجد طلبات مطابقة للتصفية الحالية.
                          </td>
                        </tr>
                      ) : (
                        orders.map((ord) => (
                          <tr key={ord.id} className="hover:bg-white/[0.02]">
                            <td className="px-4 py-3 font-mono-nums font-semibold text-[#F3F1EF]">
                              {ord.order_number}
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-medium text-[#F3F1EF]">{ord.customer_name}</div>
                              <div className="text-[11px] text-[#9A989E]">{ord.customer_email}</div>
                            </td>
                            <td className="px-4 py-3 text-[#F3F1EF]">
                              {ord.product_name} <span className="text-[#9A989E]">×{ord.quantity}</span>
                            </td>
                            <td className="px-4 py-3 font-mono-nums font-semibold text-[#F3F1EF]">
                              {formatMoney(ord.total_price, symbol, dp)}
                            </td>
                            <td className="px-4 py-3">
                              <PaymentStatusLabel status={ord.payment_status} />
                            </td>
                            <td className="px-4 py-3">
                              <OrderStatusBadge status={ord.order_status} />
                            </td>
                            <td className="px-4 py-3 font-mono-nums text-[#9A989E]">
                              {ord.created_at.slice(0, 16)}
                            </td>
                            <td className="px-4 py-3">
                              <button
                                type="button"
                                onClick={() => {
                                  setManualNote(ord.admin_notes || '');
                                  setSelectedOrder(ord);
                                }}
                                className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-[#F3F1EF] hover:border-[#C5A46D] cursor-pointer whitespace-nowrap"
                              >
                                مراجعة وإدارة
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Order Inspection & Verification Modal */}
              {selectedOrder ? (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
                  <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-white/10 bg-[#141417] p-6">
                    <div className="flex items-center justify-between border-b border-white/10 pb-4">
                      <div>
                        <h2 className="text-lg font-bold text-[#F3F1EF]">
                          مراجعة الطلب <span className="font-mono-nums">{selectedOrder.order_number}</span>
                        </h2>
                        <p className="text-xs text-[#9A989E]">
                          UUID: <span className="font-mono-nums">{selectedOrder.order_uuid}</span>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedOrder(null)}
                        className="rounded-xl border border-white/10 p-2 text-[#9A989E] hover:text-[#F3F1EF] cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="mt-5 grid gap-4 sm:grid-cols-2">
                      <div className="rounded-xl border border-white/10 bg-[#0B0B0D] p-4 space-y-2 text-xs">
                        <p className="font-semibold text-[#F3F1EF]">بيانات العميل والمنتج</p>
                        <p className="text-[#9A989E]">العميل: <span className="text-[#F3F1EF]">{selectedOrder.customer_name}</span></p>
                        <p className="text-[#9A989E]">البريد: <span className="text-[#F3F1EF]">{selectedOrder.customer_email}</span></p>
                        <p className="text-[#9A989E]">المنتج: <span className="text-[#F3F1EF]">{selectedOrder.product_name}</span></p>
                        <p className="text-[#9A989E]">النوع: <span className="text-[#F3F1EF]">{selectedOrder.source_type === 'api' ? 'منتج API' : 'منتج يدوي'}</span></p>
                        <p className="text-[#9A989E]">الكمية: <span className="font-mono-nums text-[#F3F1EF]">{selectedOrder.quantity}</span></p>
                        <p className="text-[#9A989E]">السعر للعميل: <span className="font-mono-nums text-[#F3F1EF]">{formatMoney(selectedOrder.total_price, symbol, dp)}</span></p>
                        <p className="text-[#9A989E]">التكلفة: <span className="font-mono-nums text-[#F3F1EF]">{formatMoney(selectedOrder.total_cost || 0, symbol, dp)}</span></p>
                        <p className="text-[#9A989E]">صافي الربح: <span className="font-mono-nums text-emerald-400">{formatMoney(selectedOrder.profit_amount || 0, symbol, dp)}</span></p>
                      </div>

                      <div className="rounded-xl border border-white/10 bg-[#0B0B0D] p-4 space-y-2 text-xs">
                        <p className="font-semibold text-[#F3F1EF]">بيانات إثبات الدفع ({selectedOrder.payment_method_name})</p>
                        <p className="text-[#9A989E]">
                          مرجع التحويل: <span className="font-mono-nums text-[#F3F1EF]">{selectedOrder.transfer_reference || 'غير مدخل'}</span>
                        </p>
                        {selectedOrder.proof_image_url ? (
                          <a
                            href={selectedOrder.proof_image_url}
                            target="_blank"
                            rel="noreferrer"
                            className="block mt-2"
                          >
                            <img
                              src={selectedOrder.proof_image_url}
                              alt="إثبات التحويل"
                              className="max-h-52 w-full rounded-lg border border-white/10 object-contain bg-black"
                            />
                          </a>
                        ) : (
                          <p className="text-amber-300 pt-2">لم يرفع العميل صورة إثبات الدفع بعد.</p>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 rounded-xl border border-white/10 bg-[#0B0B0D] p-4 text-xs">
                      <p className="font-semibold text-[#9A989E] mb-2">حقول الشحن المدخلة من العميل</p>
                      <pre className="font-mono-nums text-[#F3F1EF] whitespace-pre-wrap">{selectedOrder.customer_inputs_json}</pre>
                    </div>

                    {selectedOrder.provider_response_json || selectedOrder.provider_error ? (
                      <div className="mt-4 rounded-xl border border-white/10 bg-[#0B0B0D] p-4 text-xs">
                        <p className="font-semibold text-[#9A989E] mb-1">رد مزود الخدمة (API)</p>
                        {selectedOrder.provider_error ? (
                          <p className="text-rose-400 mb-2">{selectedOrder.provider_error}</p>
                        ) : null}
                        {selectedOrder.provider_response_json ? (
                          <pre dir="ltr" className="overflow-x-auto font-mono-nums text-[11px] text-[#F3F1EF]/85">
                            {selectedOrder.provider_response_json}
                          </pre>
                        ) : null}
                      </div>
                    ) : null}

                    {/* Admin Verification Actions */}
                    <div className="mt-6 space-y-4 border-t border-white/10 pt-5">
                      {!selectedOrder.fulfillment_locked && selectedOrder.payment_status !== 'rejected' ? (
                        <div className="grid gap-3 sm:grid-cols-2">
                          <button
                            type="button"
                            disabled={orderActionLoading}
                            onClick={() => handleConfirmOrder(selectedOrder.id)}
                            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-50 cursor-pointer"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            <span>
                              {selectedOrder.source_type === 'api'
                                ? 'تأكيد الدفع وتنفيذ الشحن عبر API'
                                : 'تأكيد الدفع (طلب يدوي)'}
                            </span>
                          </button>

                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={rejectReason}
                              onChange={(e) => setRejectReason(e.target.value)}
                              placeholder="سبب الرفض..."
                              className="flex-1 rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2 text-xs text-[#F3F1EF]"
                            />
                            <button
                              type="button"
                              disabled={orderActionLoading}
                              onClick={() => handleRejectOrder(selectedOrder.id)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-800 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                            >
                              <XCircle className="h-4 w-4" />
                              <span>رفض الدفع</span>
                            </button>
                          </div>
                        </div>
                      ) : null}

                      {selectedOrder.source_type === 'api' && selectedOrder.payment_status === 'confirmed' ? (
                        <button
                          type="button"
                          disabled={orderActionLoading}
                          onClick={() => handleRecheckOrder(selectedOrder.id)}
                          className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#0B0B0D] px-4 py-2.5 text-xs font-semibold text-[#F3F1EF] hover:border-[#C5A46D] cursor-pointer"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>إعادة التحقق من حالة الطلب عبر API</span>
                        </button>
                      ) : null}

                      {selectedOrder.payment_status === 'confirmed' ? (
                        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-[#0B0B0D] p-3">
                          <input
                            type="text"
                            value={manualNote}
                            onChange={(e) => setManualNote(e.target.value)}
                            placeholder="ملاحظة تسليم أو كود للعميل..."
                            className="flex-1 min-w-[200px] rounded-lg border border-white/10 bg-[#141417] px-3 py-2 text-xs text-[#F3F1EF]"
                          />
                          <button
                            type="button"
                            disabled={orderActionLoading}
                            onClick={() => handleManualStatus(selectedOrder.id, 'completed')}
                            className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white cursor-pointer"
                          >
                            تحديد كمكتمل
                          </button>
                          <button
                            type="button"
                            disabled={orderActionLoading}
                            onClick={() => handleManualStatus(selectedOrder.id, 'failed')}
                            className="rounded-lg bg-rose-800 px-3 py-2 text-xs font-semibold text-white cursor-pointer"
                          >
                            فشل الشحن
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          )}

          {/* ================= WALLET TOP-UPS TAB ================= */}
          {tab === 'topups' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-xl font-bold text-[#F3F1EF]">طلبات إضافة الرصيد (شام كاش يدوي)</h1>
                  <p className="mt-1 text-xs text-[#9A989E]">
                    مراجعة إيصالات التحويل عبر شام كاش واعتماد إضافة الرصيد لمحافظ العملاء.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={loadTopups}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#141417] px-4 py-2 text-xs font-medium text-[#F3F1EF] hover:border-[#C5A46D] cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>تحديث</span>
                </button>
              </div>

              {/* KPIs */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="surface-card rounded-2xl p-4">
                  <p className="text-xs text-[#9A989E]">طلبات بانتظار المراجعة</p>
                  <p className="mt-2 text-2xl font-bold font-mono-nums text-amber-400">
                    {topupStats.pending_count}
                  </p>
                </div>
                <div className="surface-card rounded-2xl p-4">
                  <p className="text-xs text-[#9A989E]">إجمالي المبالغ المعلقة</p>
                  <p className="mt-2 text-2xl font-bold font-mono-nums text-[#F3F1EF]">
                    {formatMoney(topupStats.pending_amount, symbol, dp)}
                  </p>
                </div>
                <div className="surface-card rounded-2xl p-4">
                  <p className="text-xs text-[#9A989E]">إجمالي الأرصدة المعتمدة</p>
                  <p className="mt-2 text-2xl font-bold font-mono-nums text-emerald-400">
                    {formatMoney(topupStats.approved_amount, symbol, dp)}
                  </p>
                </div>
                <div className="surface-card rounded-2xl p-4">
                  <p className="text-xs text-[#9A989E]">إجمالي طلبات الشحن</p>
                  <p className="mt-2 text-2xl font-bold font-mono-nums text-[#F3F1EF]">
                    {topupStats.total_count}
                  </p>
                </div>
              </div>

              {/* Filters */}
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ['pending_review', 'بانتظار المراجعة'],
                      ['approved', 'معتمدة'],
                      ['rejected', 'مرفوضة'],
                      ['', 'الكل'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => setTopupStatusFilter(val)}
                      className={`rounded-xl px-4 py-2 text-xs font-medium cursor-pointer ${
                        topupStatusFilter === val
                          ? 'bg-[#571729] text-[#F3F1EF]'
                          : 'border border-white/10 bg-[#141417] text-[#9A989E]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-1 min-w-[220px] gap-2">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9A989E]" />
                    <input
                      type="text"
                      value={topupSearch}
                      onChange={(e) => setTopupSearch(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && loadTopups()}
                      placeholder="بحث برقم الطلب، العميل، أو المرجع..."
                      className="w-full rounded-xl border border-white/10 bg-[#141417] pr-10 pl-4 py-2 text-xs text-[#F3F1EF]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={loadTopups}
                    className="rounded-xl bg-[#571729] px-4 py-2 text-xs font-semibold text-[#F3F1EF] cursor-pointer"
                  >
                    بحث
                  </button>
                </div>
              </div>

              {/* Table */}
              <div className="surface-card overflow-hidden rounded-2xl">
                <div className="overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <thead className="border-b border-white/10 bg-white/[0.02] text-[#9A989E]">
                      <tr>
                        <th className="px-4 py-3.5">رقم الطلب</th>
                        <th className="px-4 py-3.5">العميل</th>
                        <th className="px-4 py-3.5">المبلغ المطلوب</th>
                        <th className="px-4 py-3.5">مرجع التحويل</th>
                        <th className="px-4 py-3.5">الحالة</th>
                        <th className="px-4 py-3.5">التاريخ</th>
                        <th className="px-4 py-3.5">إجراء</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {topups.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-10 text-center text-[#9A989E]">
                            لا توجد طلبات شحن رصيد مطابقة.
                          </td>
                        </tr>
                      ) : (
                        topups.map((t) => (
                          <tr key={t.id} className="hover:bg-white/[0.02]">
                            <td className="px-4 py-3 font-mono-nums font-semibold text-[#F3F1EF]">
                              {t.topup_number}
                            </td>
                            <td className="px-4 py-3">
                              <p className="font-semibold text-[#F3F1EF]">{t.customer_name}</p>
                              <p className="text-[11px] text-[#9A989E]">
                                {t.customer_email} · الرصيد الحالي:{' '}
                                <span className="font-mono-nums text-[#F3F1EF]">
                                  {formatMoney(t.customer_wallet_balance ?? 0, symbol, dp)}
                                </span>
                              </p>
                            </td>
                            <td className="px-4 py-3 font-mono-nums font-bold text-[#F3F1EF]">
                              {formatMoney(t.amount, symbol, dp)}
                            </td>
                            <td className="px-4 py-3 font-mono-nums text-[#9A989E]">
                              {t.transfer_reference || '—'}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`font-semibold ${
                                  t.status === 'approved'
                                    ? 'text-emerald-400'
                                    : t.status === 'rejected'
                                      ? 'text-rose-400'
                                      : 'text-amber-300'
                                }`}
                              >
                                {t.status === 'approved'
                                  ? 'معتمد'
                                  : t.status === 'rejected'
                                    ? 'مرفوض'
                                    : 'بانتظار المراجعة'}
                              </span>
                            </td>
                            <td className="px-4 py-3 font-mono-nums text-[#9A989E]">{t.created_at}</td>
                            <td className="px-4 py-3">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedTopup(t);
                                  setTopupApproveAmount(String(t.amount));
                                  setTopupAdminNotes(t.admin_notes || '');
                                  setTopupRejectReason('');
                                }}
                                className="rounded-lg border border-white/15 bg-[#0B0B0D] px-3 py-1.5 text-xs font-medium text-[#F3F1EF] hover:border-[#C5A46D] cursor-pointer"
                              >
                                مراجعة الإيصال
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Top-up Review Modal */}
              {selectedTopup ? (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
                  <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/10 bg-[#141417] p-6 space-y-5">
                    <div className="flex items-center justify-between border-b border-white/10 pb-4">
                      <div>
                        <h2 className="text-lg font-bold text-[#F3F1EF]">
                          مراجعة طلب شحن الرصيد{' '}
                          <span className="font-mono-nums">{selectedTopup.topup_number}</span>
                        </h2>
                        <p className="text-xs text-[#9A989E]">{selectedTopup.created_at}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedTopup(null)}
                        className="rounded-xl border border-white/10 p-2 text-[#9A989E] hover:text-[#F3F1EF] cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="rounded-xl border border-white/10 bg-[#0B0B0D] p-4 space-y-2 text-xs">
                        <p className="font-semibold text-[#F3F1EF]">بيانات العميل والطلب</p>
                        <p className="text-[#9A989E]">
                          العميل: <span className="text-[#F3F1EF]">{selectedTopup.customer_name}</span>
                        </p>
                        <p className="text-[#9A989E]">
                          البريد: <span className="text-[#F3F1EF]">{selectedTopup.customer_email}</span>
                        </p>
                        <p className="text-[#9A989E]">
                          الرصيد الحالي:{' '}
                          <span className="font-mono-nums text-[#F3F1EF]">
                            {formatMoney(selectedTopup.customer_wallet_balance ?? 0, symbol, dp)}
                          </span>
                        </p>
                        <p className="text-[#9A989E]">
                          المبلغ المطلوب:{' '}
                          <span className="font-mono-nums font-bold text-emerald-400">
                            {formatMoney(selectedTopup.amount, symbol, dp)}
                          </span>
                        </p>
                        <p className="text-[#9A989E]">
                          مرجع التحويل:{' '}
                          <span className="font-mono-nums text-[#F3F1EF]">
                            {selectedTopup.transfer_reference || 'غير مدخل'}
                          </span>
                        </p>
                      </div>

                      <div className="rounded-xl border border-white/10 bg-[#0B0B0D] p-4 space-y-2 text-xs">
                        <p className="font-semibold text-[#F3F1EF]">إيصال التحويل عبر شام كاش</p>
                        {selectedTopup.proof_image_url ? (
                          <a
                            href={selectedTopup.proof_image_url}
                            target="_blank"
                            rel="noreferrer"
                            className="block"
                          >
                            <img
                              src={selectedTopup.proof_image_url}
                              alt="إثبات شحن الرصيد"
                              className="max-h-56 w-full rounded-lg border border-white/10 object-contain bg-black"
                            />
                          </a>
                        ) : (
                          <p className="text-amber-300">لا توجد صورة مرفقة</p>
                        )}
                      </div>
                    </div>

                    {selectedTopup.status === 'pending_review' ? (
                      <div className="space-y-4 border-t border-white/10 pt-4">
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <label className="mb-1 block text-xs text-[#9A989E]">
                              المبلغ المعتمد للإضافة ({settings.currency || 'USD'})
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              dir="ltr"
                              value={topupApproveAmount}
                              onChange={(e) => setTopupApproveAmount(e.target.value)}
                              className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2 text-sm font-mono-nums text-[#F3F1EF]"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-xs text-[#9A989E]">ملاحظة إدارية (اختياري)</label>
                            <input
                              type="text"
                              value={topupAdminNotes}
                              onChange={(e) => setTopupAdminNotes(e.target.value)}
                              placeholder="مثال: تمت المطابقة مع إشعار شام كاش"
                              className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2 text-xs text-[#F3F1EF]"
                            />
                          </div>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2">
                          <button
                            type="button"
                            disabled={topupActionLoading}
                            onClick={() => handleApproveTopup(selectedTopup.id)}
                            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-50 cursor-pointer"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            <span>اعتماد وإضافة الرصيد للمحفظة</span>
                          </button>

                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={topupRejectReason}
                              onChange={(e) => setTopupRejectReason(e.target.value)}
                              placeholder="سبب الرفض..."
                              className="flex-1 rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2 text-xs text-[#F3F1EF]"
                            />
                            <button
                              type="button"
                              disabled={topupActionLoading}
                              onClick={() => handleRejectTopup(selectedTopup.id)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-800 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                            >
                              <XCircle className="h-4 w-4" />
                              <span>رفض</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-white/10 bg-[#0B0B0D] p-4 text-xs text-[#9A989E]">
                        <p>
                          تمت معالجة هذا الطلب بتاريخ{' '}
                          <span className="font-mono-nums text-[#F3F1EF]">{selectedTopup.reviewed_at || '—'}</span>
                        </p>
                        {selectedTopup.rejection_reason ? (
                          <p className="mt-1 text-rose-300">سبب الرفض: {selectedTopup.rejection_reason}</p>
                        ) : null}
                      </div>
                    )}
                  </div>
                </div>
              ) : null}
            </div>
          )}

          {/* ================= PRODUCTS TAB ================= */}
          {tab === 'products' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-xl font-bold text-[#F3F1EF]">إدارة المنتجات</h1>
                  <p className="mt-1 text-xs text-[#9A989E]">
                    المنتجات اليدوية مستقلة تماماً ولا تتأثر بمزامنة API.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openProductForm()}
                  className="inline-flex items-center gap-2 rounded-xl burgundy-gradient px-4 py-2.5 text-xs font-semibold text-[#F3F1EF] cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>إضافة منتج يدوي</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9A989E]" />
                  <input
                    type="text"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="ابحث باسم المنتج أو القسم..."
                    className="w-full rounded-xl border border-white/10 bg-[#141417] pr-10 pl-4 py-2.5 text-sm text-[#F3F1EF]"
                  />
                </div>
                {(['all', 'manual', 'api', 'unavailable', 'needs_review'] as const).map((src) => (
                  <button
                    key={src}
                    type="button"
                    onClick={() => setProductSourceFilter(src)}
                    className={`rounded-xl px-3.5 py-2 text-xs font-medium cursor-pointer ${
                      productSourceFilter === src
                        ? 'bg-[#571729] text-[#F3F1EF]'
                        : 'border border-white/10 bg-[#141417] text-[#9A989E]'
                    }`}
                  >
                    {src === 'all'
                      ? 'الكل'
                      : src === 'manual'
                        ? 'يدوي'
                        : src === 'api'
                          ? 'API'
                          : src === 'unavailable'
                            ? 'غير متوفر'
                            : 'يحتاج مراجعة'}
                  </button>
                ))}
              </div>

              <div className="surface-card overflow-hidden rounded-2xl">
                <div className="overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <thead className="border-b border-white/10 bg-white/[0.02] text-[#9A989E]">
                      <tr>
                        <th className="px-4 py-3.5">المنتج</th>
                        <th className="px-4 py-3.5">المصدر</th>
                        <th className="px-4 py-3.5">القسم</th>
                        <th className="px-4 py-3.5">السعر</th>
                        <th className="px-4 py-3.5">الظهور والتوفر</th>
                        <th className="px-4 py-3.5">إجراءات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {filteredProducts.map((p) => (
                        <tr key={p.id} className="hover:bg-white/[0.02]">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <div className="h-10 w-14 overflow-hidden rounded-lg border border-white/10 shrink-0">
                                <SmartImage src={p.image_url} alt={p.name} />
                              </div>
                              <div>
                                <p className="font-semibold text-[#F3F1EF]">{p.name}</p>
                                <p className="text-[11px] text-[#9A989E]">{p.product_type}</p>
                                {p.needs_review || p.sync_issue ? (
                                  <p className="mt-0.5 text-[10px] font-medium text-amber-300">
                                    {p.sync_issue || 'يحتاج مراجعة'}
                                  </p>
                                ) : null}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-[#9A989E]">
                            {p.source_type === 'api' ? `API #${p.external_product_id}` : 'يدوي'}
                          </td>
                          <td className="px-4 py-3 text-[#9A989E]">{p.category_name || '—'}</td>
                          <td className="px-4 py-3 font-mono-nums font-semibold text-[#F3F1EF]">
                            {formatMoney(p.selling_price, symbol, dp)}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={async () => {
                                  await apiFetch(`/api/admin/products/${p.id}/toggle`, {
                                    method: 'PUT',
                                    body: JSON.stringify({ is_visible: !p.is_visible }),
                                  });
                                  await loadProductsAndCategories();
                                  await onRefreshStore();
                                }}
                                className={`rounded-lg px-2.5 py-1 text-[11px] cursor-pointer ${
                                  p.is_visible
                                    ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-500/30'
                                    : 'bg-white/5 text-[#9A989E] border border-white/10'
                                }`}
                              >
                                {p.is_visible ? 'ظاهر' : 'مخفي'}
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await apiFetch(`/api/admin/products/${p.id}/toggle`, {
                                    method: 'PUT',
                                    body: JSON.stringify({ is_available: !p.is_available }),
                                  });
                                  await loadProductsAndCategories();
                                  await onRefreshStore();
                                }}
                                className={`rounded-lg px-2.5 py-1 text-[11px] cursor-pointer ${
                                  p.is_available
                                    ? 'bg-[#35101B]/50 text-[#F3F1EF] border border-[#C5A46D]/40'
                                    : 'bg-rose-950/50 text-rose-300 border border-rose-500/30'
                                }`}
                              >
                                {p.is_available ? 'متوفر' : 'غير متوفر'}
                              </button>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => openProductForm(p)}
                                className="rounded-lg border border-white/15 p-1.5 text-[#F3F1EF] hover:border-[#C5A46D] cursor-pointer"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteProduct(p.id)}
                                className="rounded-lg border border-white/15 p-1.5 text-rose-400 hover:border-rose-500 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Add/Edit Product Modal */}
              {editingProduct ? (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
                  <form
                    onSubmit={handleSaveProduct}
                    className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/10 bg-[#141417] p-6 space-y-4"
                  >
                    <div className="flex items-center justify-between border-b border-white/10 pb-3">
                      <h2 className="text-lg font-bold text-[#F3F1EF]">
                        {editingProduct.id ? 'تعديل المنتج' : 'إضافة منتج يدوي جديد'}
                      </h2>
                      <button
                        type="button"
                        onClick={() => setEditingProduct(null)}
                        className="rounded-lg p-1.5 text-[#9A989E] hover:text-[#F3F1EF]"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs text-[#9A989E]">اسم المنتج</label>
                        <input
                          type="text"
                          required
                          value={editingProduct.name || ''}
                          onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })}
                          className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm text-[#F3F1EF]"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs text-[#9A989E]">القسم</label>
                        <select
                          value={editingProduct.category_id || ''}
                          onChange={(e) =>
                            setEditingProduct({
                              ...editingProduct,
                              category_id: e.target.value ? Number(e.target.value) : null,
                            })
                          }
                          className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm text-[#F3F1EF]"
                        >
                          <option value="">بدون قسم</option>
                          {categories.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs text-[#9A989E]">وصف مختصر</label>
                      <textarea
                        rows={2}
                        value={editingProduct.description || ''}
                        onChange={(e) => setEditingProduct({ ...editingProduct, description: e.target.value })}
                        className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm text-[#F3F1EF]"
                      />
                    </div>

                    <div className="grid gap-4 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-xs text-[#9A989E]">سعر التكلفة / المزود</label>
                        <input
                          type="number"
                          step="0.0001"
                          value={editingProduct.provider_price ?? 0}
                          onChange={(e) =>
                            setEditingProduct({ ...editingProduct, provider_price: Number(e.target.value) })
                          }
                          className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm font-mono-nums text-[#F3F1EF]"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs text-[#9A989E]">سعر البيع للعميل</label>
                        <input
                          type="number"
                          step="0.0001"
                          value={editingProduct.selling_price ?? 0}
                          onChange={(e) =>
                            setEditingProduct({
                              ...editingProduct,
                              pricing_mode: 'fixed_price',
                              selling_price: Number(e.target.value),
                            })
                          }
                          className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm font-mono-nums text-[#F3F1EF]"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs text-[#9A989E]">الترتيب</label>
                        <input
                          type="number"
                          value={editingProduct.sort_order ?? 10}
                          onChange={(e) =>
                            setEditingProduct({ ...editingProduct, sort_order: Number(e.target.value) })
                          }
                          className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm font-mono-nums text-[#F3F1EF]"
                        />
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs text-[#9A989E]">السعر قبل الخصم (اختياري للعروض)</label>
                        <input
                          type="number"
                          step="0.0001"
                          value={editingProduct.compare_at_price ?? 0}
                          onChange={(e) =>
                            setEditingProduct({ ...editingProduct, compare_at_price: Number(e.target.value) })
                          }
                          className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm font-mono-nums text-[#F3F1EF]"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs text-[#9A989E]">وسم العرض (اختياري)</label>
                        <input
                          type="text"
                          value={editingProduct.offer_badge || ''}
                          onChange={(e) =>
                            setEditingProduct({ ...editingProduct, offer_badge: e.target.value })
                          }
                          placeholder="مثال: عرض خاص أو وفر 15%"
                          className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm text-[#F3F1EF]"
                        />
                      </div>
                    </div>

                    {editingProduct.source_type !== 'api' && (
                      <div className="grid gap-4 sm:grid-cols-2 border-t border-white/10 pt-3">
                        <div>
                          <label className="mb-1 block text-xs text-[#9A989E]">نوع الكمية</label>
                          <select
                            value={editingProduct.product_type || 'package'}
                            onChange={(e) =>
                              setEditingProduct({ ...editingProduct, product_type: e.target.value })
                            }
                            className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm text-[#F3F1EF]"
                          >
                            <option value="package">باقة واحدة (الكمية = 1)</option>
                            <option value="quantity">كمية مرنة (من — إلى)</option>
                            <option value="specific_package">باقات محددة</option>
                          </select>
                        </div>
                        <div>
                          <label className="mb-1 block text-xs text-[#9A989E]">الحقول المطلوبة (مفصولة بفاصلة)</label>
                          <input
                            type="text"
                            value={editingProduct.params_text || ''}
                            onChange={(e) => setEditingProduct({ ...editingProduct, params_text: e.target.value })}
                            placeholder="معرف اللاعب (Player ID)"
                            className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm text-[#F3F1EF]"
                          />
                        </div>
                      </div>
                    )}

                    {editingProduct.source_type !== 'api' && editingProduct.product_type === 'quantity' && (
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-xs text-[#9A989E]">الحد الأدنى للكمية</label>
                          <input
                            type="number"
                            value={editingProduct.qty_min ?? 1}
                            onChange={(e) =>
                              setEditingProduct({ ...editingProduct, qty_min: Number(e.target.value) })
                            }
                            className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm font-mono-nums text-[#F3F1EF]"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs text-[#9A989E]">الحد الأقصى للكمية</label>
                          <input
                            type="number"
                            value={editingProduct.qty_max ?? 1000}
                            onChange={(e) =>
                              setEditingProduct({ ...editingProduct, qty_max: Number(e.target.value) })
                            }
                            className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm font-mono-nums text-[#F3F1EF]"
                          />
                        </div>
                      </div>
                    )}

                    {editingProduct.source_type !== 'api' && editingProduct.product_type === 'specific_package' && (
                      <div>
                        <label className="mb-1 block text-xs text-[#9A989E]">قيم الباقات المتاحة (مفصولة بفاصلة)</label>
                        <input
                          type="text"
                          value={editingProduct.qty_options_text || ''}
                          onChange={(e) =>
                            setEditingProduct({ ...editingProduct, qty_options_text: e.target.value })
                          }
                          placeholder="1, 2, 5, 10"
                          className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm font-mono-nums text-[#F3F1EF]"
                        />
                      </div>
                    )}

                    <div className="grid gap-3 sm:grid-cols-2 items-end">
                      <div>
                        <label className="mb-1 block text-xs text-[#9A989E]">رابط صورة المنتج</label>
                        <input
                          type="text"
                          dir="ltr"
                          value={editingProduct.image_url || ''}
                          onChange={(e) => setEditingProduct({ ...editingProduct, image_url: e.target.value })}
                          className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-xs text-[#F3F1EF]"
                        />
                      </div>
                      <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#0B0B0D] px-4 py-2.5 text-xs text-[#F3F1EF] hover:border-[#C5A46D]">
                        <Upload className="h-3.5 w-3.5" />
                        <span>رفع صورة من جهازك</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const url = await uploadImageFile(f);
                            if (url) setEditingProduct({ ...editingProduct, image_url: url });
                          }}
                          className="hidden"
                        />
                      </label>
                    </div>

                    <div className="flex flex-wrap gap-5 pt-2 text-xs">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingProduct.is_featured)}
                          onChange={(e) =>
                            setEditingProduct({ ...editingProduct, is_featured: e.target.checked ? 1 : 0 })
                          }
                        />
                        <span>منتج مميز في الرئيسية</span>
                      </label>
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingProduct.is_bestseller)}
                          onChange={(e) =>
                            setEditingProduct({ ...editingProduct, is_bestseller: e.target.checked ? 1 : 0 })
                          }
                        />
                        <span>الأكثر مبيعاً</span>
                      </label>
                    </div>

                    <div className="flex justify-end gap-3 border-t border-white/10 pt-4">
                      <button
                        type="button"
                        onClick={() => setEditingProduct(null)}
                        className="rounded-xl border border-white/15 px-4 py-2.5 text-xs text-[#9A989E] cursor-pointer"
                      >
                        إلغاء
                      </button>
                      <button
                        type="submit"
                        className="rounded-xl burgundy-gradient px-6 py-2.5 text-xs font-semibold text-[#F3F1EF] cursor-pointer"
                      >
                        حفظ المنتج
                      </button>
                    </div>
                  </form>
                </div>
              ) : null}
            </div>
          )}

          {/* ================= PRICING & PROFIT TAB ================= */}
          {tab === 'pricing' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-xl font-bold text-[#F3F1EF]">إدارة الأسعار وهوامش الربح</h1>
                <p className="mt-1 text-xs text-[#9A989E]">
                  تحكم فردي أو جماعي بأسعار البيع مع حماية الأسعار المحددة يدوياً عند مزامنة API.
                </p>
              </div>

              {/* Bulk Pricing Panel */}
              <div className="surface-card rounded-2xl p-5">
                <h2 className="mb-4 text-sm font-bold text-[#F3F1EF]">تطبيق هامش ربح جماعي</h2>
                <div className="grid gap-3 sm:grid-cols-4">
                  <select
                    value={bulkCatId}
                    onChange={(e) => setBulkCatId(e.target.value)}
                    className="rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-xs text-[#F3F1EF]"
                  >
                    <option value="">جميع المنتجات</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        قسم: {c.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={bulkMode}
                    onChange={(e) => setBulkMode(e.target.value as 'percent_margin' | 'fixed_margin')}
                    className="rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-xs text-[#F3F1EF]"
                  >
                    <option value="percent_margin">نسبة ربح مئوية (%)</option>
                    <option value="fixed_margin">هامش ربح ثابت ({symbol})</option>
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    value={bulkValue}
                    onChange={(e) => setBulkValue(e.target.value)}
                    placeholder="القيمة"
                    className="rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-xs font-mono-nums text-[#F3F1EF]"
                  />
                  <button
                    type="button"
                    onClick={handleBulkPricing}
                    className="rounded-xl burgundy-gradient px-4 py-2.5 text-xs font-semibold text-[#F3F1EF] cursor-pointer"
                  >
                    تطبيق على المجموعة
                  </button>
                </div>
              </div>

              <div className="surface-card overflow-hidden rounded-2xl">
                <div className="overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <thead className="border-b border-white/10 bg-white/[0.02] text-[#9A989E]">
                      <tr>
                        <th className="px-4 py-3.5">المنتج</th>
                        <th className="px-4 py-3.5">سعر المزود</th>
                        <th className="px-4 py-3.5">نوع التسعير</th>
                        <th className="px-4 py-3.5">قيمة الهامش</th>
                        <th className="px-4 py-3.5">سعر البيع النهائي</th>
                        <th className="px-4 py-3.5">الربح المتوقع</th>
                        <th className="px-4 py-3.5">حفظ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {products.map((p) => {
                        const ed = pricingEdits[p.id] || {
                          pricing_mode: 'fixed_price',
                          margin_value: '0',
                          selling_price: String(p.selling_price),
                        };
                        const cost = Number(p.provider_price || 0);
                        const sell =
                          ed.pricing_mode === 'fixed_price'
                            ? Number(ed.selling_price || 0)
                            : ed.pricing_mode === 'fixed_margin'
                              ? cost + Number(ed.margin_value || 0)
                              : cost * (1 + Number(ed.margin_value || 0) / 100);
                        const profit = sell - cost;

                        return (
                          <tr key={p.id}>
                            <td className="px-4 py-3 font-medium text-[#F3F1EF]">{p.name}</td>
                            <td className="px-4 py-3 font-mono-nums text-[#9A989E]">
                              {formatMoney(cost, symbol, dp + 1)}
                            </td>
                            <td className="px-4 py-3">
                              <select
                                value={ed.pricing_mode}
                                onChange={(e) =>
                                  setPricingEdits((prev) => ({
                                    ...prev,
                                    [p.id]: { ...ed, pricing_mode: e.target.value },
                                  }))
                                }
                                className="rounded-lg border border-white/10 bg-[#0B0B0D] px-2.5 py-1.5 text-xs text-[#F3F1EF]"
                              >
                                <option value="fixed_price">سعر بيع مستقل</option>
                                <option value="percent_margin">نسبة ربح %</option>
                                <option value="fixed_margin">هامش ثابت</option>
                              </select>
                            </td>
                            <td className="px-4 py-3">
                              <input
                                type="number"
                                step="0.01"
                                disabled={ed.pricing_mode === 'fixed_price'}
                                value={ed.margin_value}
                                onChange={(e) =>
                                  setPricingEdits((prev) => ({
                                    ...prev,
                                    [p.id]: { ...ed, margin_value: e.target.value },
                                  }))
                                }
                                className="w-24 rounded-lg border border-white/10 bg-[#0B0B0D] px-2.5 py-1.5 font-mono-nums text-xs text-[#F3F1EF] disabled:opacity-40"
                              />
                            </td>
                            <td className="px-4 py-3">
                              {ed.pricing_mode === 'fixed_price' ? (
                                <input
                                  type="number"
                                  step="0.0001"
                                  value={ed.selling_price}
                                  onChange={(e) =>
                                    setPricingEdits((prev) => ({
                                      ...prev,
                                      [p.id]: { ...ed, selling_price: e.target.value },
                                    }))
                                  }
                                  className="w-28 rounded-lg border border-white/10 bg-[#0B0B0D] px-2.5 py-1.5 font-mono-nums text-xs text-[#F3F1EF]"
                                />
                              ) : (
                                <span className="font-mono-nums font-semibold text-[#F3F1EF]">
                                  {formatMoney(sell, symbol, dp)}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 font-mono-nums text-emerald-400">
                              {formatMoney(profit, symbol, dp)}
                            </td>
                            <td className="px-4 py-3">
                              <button
                                type="button"
                                onClick={() => handleSaveSinglePrice(p)}
                                className="rounded-lg bg-[#571729] px-3 py-1.5 text-xs font-medium text-[#F3F1EF] hover:bg-[#571729] cursor-pointer"
                              >
                                حفظ
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ================= CATEGORIES TAB ================= */}
          {tab === 'categories' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <h1 className="text-xl font-bold text-[#F3F1EF]">إدارة الأقسام</h1>
                <button
                  type="button"
                  onClick={() =>
                    setEditingCategory({
                      name: '',
                      name_en: '',
                      description: '',
                      image_url: '',
                      parent_id: null,
                      sort_order: 10,
                      show_on_home: 1,
                      is_active: 1,
                    })
                  }
                  className="inline-flex items-center gap-2 rounded-xl burgundy-gradient px-4 py-2.5 text-xs font-semibold text-[#F3F1EF] cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>قسم جديد</span>
                </button>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {categories.map((cat) => (
                  <div key={cat.id} className="surface-card rounded-2xl overflow-hidden flex flex-col">
                    <div className="aspect-[4/3] bg-[#0B0B0D]">
                      <SmartImage src={cat.image_url} alt={cat.name} fallbackTitle={cat.name} />
                    </div>
                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div>
                        <div className="flex items-center justify-between text-xs text-[#9A989E]">
                          <span>ترتيب: {cat.sort_order}</span>
                          <span>{cat.show_on_home ? 'ظاهر بالرئيسية' : 'مخفي من الرئيسية'}</span>
                        </div>
                        <h3 className="mt-1 text-base font-bold text-[#F3F1EF]">{cat.name}</h3>
                        <p className="mt-1 text-xs text-[#9A989E] line-clamp-2">{cat.description}</p>
                      </div>
                      <div className="flex items-center justify-between border-t border-white/10 pt-3">
                        <span className="text-xs text-[#9A989E]">
                          {cat.product_count ?? 0} منتج
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingCategory(cat)}
                            className="rounded-lg border border-white/15 p-1.5 text-[#F3F1EF] hover:border-[#C5A46D] cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCategory(cat.id)}
                            className="rounded-lg border border-white/15 p-1.5 text-rose-400 hover:border-rose-500 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {editingCategory ? (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
                  <form
                    onSubmit={handleSaveCategory}
                    className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#141417] p-6 space-y-4"
                  >
                    <h2 className="text-lg font-bold text-[#F3F1EF]">
                      {editingCategory.id ? 'تعديل القسم' : 'إضافة قسم جديد'}
                    </h2>
                    <div>
                      <label className="mb-1 block text-xs text-[#9A989E]">اسم القسم</label>
                      <input
                        type="text"
                        required
                        value={editingCategory.name || ''}
                        onChange={(e) => setEditingCategory({ ...editingCategory, name: e.target.value })}
                        className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm text-[#F3F1EF]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs text-[#9A989E]">الوصف</label>
                      <textarea
                        rows={2}
                        value={editingCategory.description || ''}
                        onChange={(e) =>
                          setEditingCategory({ ...editingCategory, description: e.target.value })
                        }
                        className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm text-[#F3F1EF]"
                      />
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs text-[#9A989E]">قسم أب (اختياري)</label>
                        <select
                          value={editingCategory.parent_id || ''}
                          onChange={(e) =>
                            setEditingCategory({
                              ...editingCategory,
                              parent_id: e.target.value ? Number(e.target.value) : null,
                            })
                          }
                          className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm text-[#F3F1EF]"
                        >
                          <option value="">قسم رئيسي</option>
                          {categories
                            .filter((c) => c.id !== editingCategory.id)
                            .map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs text-[#9A989E]">الترتيب</label>
                        <input
                          type="number"
                          value={editingCategory.sort_order ?? 10}
                          onChange={(e) =>
                            setEditingCategory({ ...editingCategory, sort_order: Number(e.target.value) })
                          }
                          className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm font-mono-nums text-[#F3F1EF]"
                        />
                      </div>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2 items-end">
                      <div>
                        <label className="mb-1 block text-xs text-[#9A989E]">رابط صورة القسم</label>
                        <input
                          type="text"
                          dir="ltr"
                          value={editingCategory.image_url || ''}
                          onChange={(e) =>
                            setEditingCategory({ ...editingCategory, image_url: e.target.value })
                          }
                          className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-xs text-[#F3F1EF]"
                        />
                      </div>
                      <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#0B0B0D] px-4 py-2.5 text-xs text-[#F3F1EF]">
                        <Upload className="h-3.5 w-3.5" />
                        <span>رفع صورة</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const url = await uploadImageFile(f);
                            if (url) setEditingCategory({ ...editingCategory, image_url: url });
                          }}
                          className="hidden"
                        />
                      </label>
                    </div>
                    <div className="flex gap-5 text-xs">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingCategory.show_on_home)}
                          onChange={(e) =>
                            setEditingCategory({ ...editingCategory, show_on_home: e.target.checked ? 1 : 0 })
                          }
                        />
                        <span>إظهار في الصفحة الرئيسية</span>
                      </label>
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingCategory.is_active)}
                          onChange={(e) =>
                            setEditingCategory({ ...editingCategory, is_active: e.target.checked ? 1 : 0 })
                          }
                        />
                        <span>مفعّل</span>
                      </label>
                    </div>
                    <div className="flex justify-end gap-3 border-t border-white/10 pt-4">
                      <button
                        type="button"
                        onClick={() => setEditingCategory(null)}
                        className="rounded-xl border border-white/15 px-4 py-2 text-xs text-[#9A989E] cursor-pointer"
                      >
                        إلغاء
                      </button>
                      <button
                        type="submit"
                        className="rounded-xl burgundy-gradient px-5 py-2 text-xs font-semibold text-[#F3F1EF] cursor-pointer"
                      >
                        حفظ
                      </button>
                    </div>
                  </form>
                </div>
              ) : null}
            </div>
          )}

          {/* ================= CUSTOMERS TAB ================= */}
          {tab === 'customers' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-xl font-bold text-[#F3F1EF]">إدارة العملاء والصلاحيات</h1>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={custSearch}
                    onChange={(e) => setCustSearch(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && loadCustomers()}
                    placeholder="بحث بالاسم، البريد، الهاتف..."
                    className="rounded-xl border border-white/10 bg-[#141417] px-4 py-2 text-xs text-[#F3F1EF]"
                  />
                  <button
                    type="button"
                    onClick={loadCustomers}
                    className="rounded-xl bg-[#571729] px-4 py-2 text-xs font-semibold text-[#F3F1EF] cursor-pointer"
                  >
                    بحث
                  </button>
                </div>
              </div>

              <div className="surface-card overflow-hidden rounded-2xl">
                <div className="overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <thead className="border-b border-white/10 bg-white/[0.02] text-[#9A989E]">
                      <tr>
                        <th className="px-4 py-3.5">العميل</th>
                        <th className="px-4 py-3.5">الهاتف</th>
                        <th className="px-4 py-3.5">الصلاحية</th>
                        <th className="px-4 py-3.5">رصيد المحفظة</th>
                        <th className="px-4 py-3.5">الطلبات</th>
                        <th className="px-4 py-3.5">إجمالي المشتريات</th>
                        <th className="px-4 py-3.5">الحالة</th>
                        <th className="px-4 py-3.5">إجراءات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {customers.map((c) => (
                        <tr key={c.id}>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-[#F3F1EF]">{c.full_name}</p>
                            <p className="text-[11px] text-[#9A989E]">{c.email}</p>
                          </td>
                          <td className="px-4 py-3 font-mono-nums text-[#9A989E]">{c.phone || '—'}</td>
                          <td className="px-4 py-3">
                            <select
                              value={c.role}
                              onChange={(e) => handleToggleCustomer(c, { role: e.target.value })}
                              className="rounded-lg border border-white/10 bg-[#0B0B0D] px-2.5 py-1 text-xs text-[#F3F1EF]"
                            >
                              <option value="customer">Customer</option>
                              <option value="admin">Admin</option>
                            </select>
                          </td>
                          <td className="px-4 py-3 font-mono-nums font-semibold text-emerald-400">
                            {formatMoney(c.wallet_balance ?? 0, symbol, dp)}
                          </td>
                          <td className="px-4 py-3 font-mono-nums text-[#F3F1EF]">{c.orders_count}</td>
                          <td className="px-4 py-3 font-mono-nums font-semibold text-[#F3F1EF]">
                            {formatMoney(c.total_spent, symbol, dp)}
                          </td>
                          <td className="px-4 py-3">
                            <span className={c.is_active ? 'text-emerald-400' : 'text-rose-400'}>
                              {c.is_active ? 'نشط' : 'معطّل'}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => openCustomerDetails(c.id)}
                                className="rounded-lg border border-white/15 px-2.5 py-1 text-xs text-[#F3F1EF] hover:border-[#C5A46D] cursor-pointer"
                              >
                                التفاصيل
                              </button>
                              <button
                                type="button"
                                onClick={() => setWalletAdjustModal({ customer: c, amount: '', note: '' })}
                                className="rounded-lg border border-white/15 px-2.5 py-1 text-xs text-emerald-300 hover:border-emerald-400 cursor-pointer"
                              >
                                تعديل الرصيد
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleCustomer(c, { is_active: !c.is_active })}
                                className="rounded-lg border border-white/15 px-2.5 py-1 text-xs text-[#9A989E] hover:text-[#F3F1EF] cursor-pointer"
                              >
                                {c.is_active ? 'تعطيل' : 'تفعيل'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleCustomer(c, { issue_reset_code: true })}
                                className="rounded-lg border border-white/15 px-2.5 py-1 text-xs text-amber-300 hover:border-amber-400 cursor-pointer"
                              >
                                رمز استعادة
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {walletAdjustModal ? (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
                  <form
                    onSubmit={handleAdjustWallet}
                    className="w-full max-w-md rounded-2xl border border-white/10 bg-[#141417] p-6 space-y-4"
                  >
                    <div className="flex items-center justify-between border-b border-white/10 pb-3">
                      <h2 className="text-base font-bold text-[#F3F1EF]">
                        تعديل رصيد: {walletAdjustModal.customer.full_name}
                      </h2>
                      <button
                        type="button"
                        onClick={() => setWalletAdjustModal(null)}
                        className="p-1 text-[#9A989E] hover:text-[#F3F1EF] cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    <p className="text-xs text-[#9A989E]">
                      الرصيد الحالي:{' '}
                      <span className="font-mono-nums font-semibold text-emerald-400">
                        {formatMoney(walletAdjustModal.customer.wallet_balance ?? 0, symbol, dp)}
                      </span>
                    </p>
                    <div>
                      <label className="mb-1 block text-xs text-[#9A989E]">
                        المبلغ (موجب للإضافة، سالب للخصم)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        required
                        dir="ltr"
                        value={walletAdjustModal.amount}
                        onChange={(e) => setWalletAdjustModal({ ...walletAdjustModal, amount: e.target.value })}
                        placeholder="10 or -5"
                        className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm font-mono-nums text-[#F3F1EF]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs text-[#9A989E]">السبب / الملاحظة</label>
                      <input
                        type="text"
                        value={walletAdjustModal.note}
                        onChange={(e) => setWalletAdjustModal({ ...walletAdjustModal, note: e.target.value })}
                        placeholder="تعديل رصيد يدوي من الإدارة"
                        className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-xs text-[#F3F1EF]"
                      />
                    </div>
                    <div className="flex justify-end gap-3 border-t border-white/10 pt-3">
                      <button
                        type="button"
                        onClick={() => setWalletAdjustModal(null)}
                        className="rounded-xl border border-white/15 px-4 py-2 text-xs text-[#9A989E] cursor-pointer"
                      >
                        إلغاء
                      </button>
                      <button
                        type="submit"
                        className="rounded-xl burgundy-gradient px-5 py-2 text-xs font-semibold text-[#F3F1EF] cursor-pointer"
                      >
                        حفظ التعديل
                      </button>
                    </div>
                  </form>
                </div>
              ) : null}

              {selectedCustomerDetail ? (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
                  <div className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/10 bg-[#141417] p-6">
                    <div className="flex items-center justify-between border-b border-white/10 pb-3">
                      <h2 className="text-lg font-bold text-[#F3F1EF]">
                        سجل العميل: {selectedCustomerDetail.customer.full_name}
                      </h2>
                      <button
                        type="button"
                        onClick={() => setSelectedCustomerDetail(null)}
                        className="p-1.5 text-[#9A989E] hover:text-[#F3F1EF]"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    {selectedCustomerDetail.resetCode ? (
                      <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-950/30 p-3 text-xs text-amber-200">
                        رمز استعادة كلمة المرور المؤقت: <code className="font-mono-nums font-bold">{selectedCustomerDetail.resetCode}</code>
                      </div>
                    ) : null}
                    <div className="mt-4 space-y-2">
                      {selectedCustomerDetail.orders.length === 0 ? (
                        <p className="text-xs text-[#9A989E] py-6 text-center">لا توجد طلبات لهذا العميل.</p>
                      ) : (
                        selectedCustomerDetail.orders.map((o) => (
                          <div
                            key={o.id}
                            className="flex items-center justify-between rounded-xl border border-white/10 bg-[#0B0B0D] p-3 text-xs"
                          >
                            <div>
                              <p className="font-mono-nums font-semibold text-[#F3F1EF]">{o.order_number}</p>
                              <p className="text-[#9A989E]">{o.product_name}</p>
                            </div>
                            <div className="text-left">
                              <p className="font-mono-nums font-semibold text-[#F3F1EF]">
                                {formatMoney(o.total_price, symbol, dp)}
                              </p>
                              <OrderStatusBadge status={o.order_status} />
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          )}

          {/* ================= PAYMENT METHODS TAB ================= */}
          {tab === 'payments' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <h1 className="text-xl font-bold text-[#F3F1EF]">إدارة طرق الدفع (شام كاش وغيرها)</h1>
                <button
                  type="button"
                  onClick={() =>
                    setEditingPm({
                      name: '',
                      account_number: '',
                      account_holder: '',
                      qr_image_url: '',
                      instructions: '',
                      is_active: 1,
                      sort_order: 2,
                    })
                  }
                  className="inline-flex items-center gap-2 rounded-xl burgundy-gradient px-4 py-2.5 text-xs font-semibold text-[#F3F1EF] cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>إضافة طريقة دفع</span>
                </button>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                {paymentMethods.map((pm) => (
                  <div key={pm.id} className="surface-card rounded-2xl p-5 space-y-4">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <span className={pm.is_active ? 'text-xs text-emerald-400' : 'text-xs text-[#9A989E]'}>
                          {pm.is_active ? 'مفعّلة' : 'معطّلة'}
                        </span>
                        <h3 className="mt-1 text-base font-bold text-[#F3F1EF]">{pm.name}</h3>
                        <p className="mt-1 text-xs text-[#9A989E]">صاحب الحساب: {pm.account_holder}</p>
                        <p className="mt-1 font-mono-nums text-sm text-[#F3F1EF]">{pm.account_number}</p>
                      </div>
                      {pm.qr_image_url ? (
                        <img
                          src={pm.qr_image_url}
                          alt={pm.name}
                          className="h-20 w-20 rounded-xl border border-white/10 object-contain bg-[#0B0B0D]"
                        />
                      ) : null}
                    </div>
                    <p className="text-xs text-[#9A989E] leading-relaxed">{pm.instructions}</p>
                    <div className="flex items-center gap-2 border-t border-white/10 pt-3">
                      <button
                        type="button"
                        onClick={() => setEditingPm(pm)}
                        className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-[#F3F1EF] hover:border-[#C5A46D] cursor-pointer"
                      >
                        تعديل البيانات
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePm(pm.id)}
                        className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-rose-400 hover:border-rose-500 cursor-pointer"
                      >
                        حذف
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {editingPm ? (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
                  <form
                    onSubmit={handleSavePm}
                    className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#141417] p-6 space-y-4"
                  >
                    <h2 className="text-lg font-bold text-[#F3F1EF]">
                      {editingPm.id ? 'تعديل طريقة الدفع' : 'إضافة طريقة دفع جديدة'}
                    </h2>
                    <div>
                      <label className="mb-1 block text-xs text-[#9A989E]">اسم طريقة الدفع</label>
                      <input
                        type="text"
                        required
                        value={editingPm.name || ''}
                        onChange={(e) => setEditingPm({ ...editingPm, name: e.target.value })}
                        className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm text-[#F3F1EF]"
                      />
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs text-[#9A989E]">رقم الحساب / المحفظة</label>
                        <input
                          type="text"
                          required
                          dir="ltr"
                          value={editingPm.account_number || ''}
                          onChange={(e) => setEditingPm({ ...editingPm, account_number: e.target.value })}
                          className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm font-mono-nums text-[#F3F1EF]"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs text-[#9A989E]">اسم صاحب الحساب</label>
                        <input
                          type="text"
                          required
                          value={editingPm.account_holder || ''}
                          onChange={(e) => setEditingPm({ ...editingPm, account_holder: e.target.value })}
                          className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm text-[#F3F1EF]"
                        />
                      </div>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2 items-end">
                      <div>
                        <label className="mb-1 block text-xs text-[#9A989E]">صورة QR Code</label>
                        <input
                          type="text"
                          dir="ltr"
                          value={editingPm.qr_image_url || ''}
                          onChange={(e) => setEditingPm({ ...editingPm, qr_image_url: e.target.value })}
                          className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-xs text-[#F3F1EF]"
                        />
                      </div>
                      <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#0B0B0D] px-4 py-2.5 text-xs text-[#F3F1EF]">
                        <Upload className="h-3.5 w-3.5" />
                        <span>رفع صورة QR</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const url = await uploadImageFile(f);
                            if (url) setEditingPm({ ...editingPm, qr_image_url: url });
                          }}
                          className="hidden"
                        />
                      </label>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs text-[#9A989E]">تعليمات التحويل للعميل</label>
                      <textarea
                        rows={3}
                        value={editingPm.instructions || ''}
                        onChange={(e) => setEditingPm({ ...editingPm, instructions: e.target.value })}
                        className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm text-[#F3F1EF]"
                      />
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(editingPm.is_active)}
                        onChange={(e) => setEditingPm({ ...editingPm, is_active: e.target.checked ? 1 : 0 })}
                      />
                      <span>طريقة الدفع مفعّلة في المتجر</span>
                    </label>
                    <div className="flex justify-end gap-3 border-t border-white/10 pt-4">
                      <button
                        type="button"
                        onClick={() => setEditingPm(null)}
                        className="rounded-xl border border-white/15 px-4 py-2 text-xs text-[#9A989E] cursor-pointer"
                      >
                        إلغاء
                      </button>
                      <button
                        type="submit"
                        className="rounded-xl burgundy-gradient px-5 py-2 text-xs font-semibold text-[#F3F1EF] cursor-pointer"
                      >
                        حفظ
                      </button>
                    </div>
                  </form>
                </div>
              ) : null}
            </div>
          )}

          {/* ================= MEDIA LIBRARY TAB ================= */}
          {tab === 'media' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-xl font-bold text-[#F3F1EF]">إدارة صور الموقع والبانرات</h1>
                  <p className="mt-1 text-xs text-[#9A989E]">
                    ارفع صوراً جديدة واستخدمها كشعار، بانر رئيسي، صور أقسام، أو منتجات.
                  </p>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl burgundy-gradient px-4 py-2.5 text-xs font-semibold text-[#F3F1EF]">
                  <Upload className="h-4 w-4" />
                  <span>رفع صورة جديدة</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) await uploadImageFile(f);
                    }}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {images.map((img) => (
                  <div key={img.url} className="surface-card rounded-2xl overflow-hidden flex flex-col">
                    <div className="aspect-[4/3] bg-[#0B0B0D]">
                      <SmartImage src={img.url} alt={img.filename} />
                    </div>
                    <div className="p-3 space-y-2 text-xs">
                      <p className="truncate font-mono-nums text-[#9A989E]">{img.filename}</p>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(img.url);
                            setCopiedUrl(img.url);
                            setTimeout(() => setCopiedUrl(''), 1500);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1 text-[11px] text-[#F3F1EF] cursor-pointer"
                        >
                          {copiedUrl === img.url ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                          <span>نسخ الرابط</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch('/api/admin/settings', {
                              method: 'PUT',
                              body: JSON.stringify({ hero_image: img.url }),
                            });
                            await onRefreshStore();
                            showToast('ok', 'تم تعيين الصورة كواجهة رئيسية');
                          }}
                          className="rounded-lg border border-white/15 px-2.5 py-1 text-[11px] text-[#F3F1EF] hover:border-[#C5A46D] cursor-pointer"
                        >
                          تعيين للواجهة
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch('/api/admin/settings', {
                              method: 'PUT',
                              body: JSON.stringify({ site_logo: img.url }),
                            });
                            await onRefreshStore();
                            showToast('ok', 'تم تعيين الصورة كشعار للموقع');
                          }}
                          className="rounded-lg border border-white/15 px-2.5 py-1 text-[11px] text-[#F3F1EF] hover:border-[#C5A46D] cursor-pointer"
                        >
                          تعيين كشعار
                        </button>
                        {img.removable ? (
                          <button
                            type="button"
                            onClick={() => handleDeleteImage(img.filename)}
                            className="rounded-lg border border-white/15 p-1 text-rose-400 hover:border-rose-500 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ================= API SYNC & LOGS TAB ================= */}
          {tab === 'api' && (
            <AdminApiSection
              alofoqStatus={overview?.alofoqStatus}
              apiLogs={apiLogs}
              currencySymbol={symbol}
              decimalPlaces={dp}
              autoSyncIntervalMinutes={Number(settings.auto_sync_interval_minutes ?? 15)}
              onRefreshAll={async () => {
                await Promise.all([
                  loadOverview(),
                  loadProductsAndCategories(),
                  loadApiLogs(),
                  onRefreshStore(),
                ]);
              }}
              onToast={showToast}
            />
          )}

          {/* ================= SETTINGS & SECURITY TAB ================= */}
          {tab === 'settings' && (
            <div className="space-y-8">
              <form onSubmit={handleSaveSettings} className="surface-card rounded-2xl p-6 space-y-5">
                <h1 className="text-lg font-bold text-[#F3F1EF] border-b border-white/10 pb-3">
                  إعدادات المنصة العامة والهوية
                </h1>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs text-[#9A989E]">اسم الموقع</label>
                    <input
                      type="text"
                      value={settingsForm.site_name}
                      onChange={(e) => setSettingsForm({ ...settingsForm, site_name: e.target.value })}
                      className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm text-[#F3F1EF]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-[#9A989E]">حساب إنستغرام</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={settingsForm.instagram_handle}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, instagram_handle: e.target.value })
                      }
                      className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm text-[#F3F1EF]"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs text-[#9A989E]">وصف الموقع</label>
                  <textarea
                    rows={2}
                    value={settingsForm.site_description}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, site_description: e.target.value })
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm text-[#F3F1EF]"
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs text-[#9A989E]">العنوان الرئيسي (Hero)</label>
                    <input
                      type="text"
                      value={settingsForm.hero_title}
                      onChange={(e) => setSettingsForm({ ...settingsForm, hero_title: e.target.value })}
                      className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm text-[#F3F1EF]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-[#9A989E]">الوصف الافتتاحي (Hero)</label>
                    <input
                      type="text"
                      value={settingsForm.hero_subtitle}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, hero_subtitle: e.target.value })
                      }
                      className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm text-[#F3F1EF]"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-xs text-[#9A989E]">العملة</label>
                    <input
                      type="text"
                      value={settingsForm.currency}
                      onChange={(e) => setSettingsForm({ ...settingsForm, currency: e.target.value })}
                      className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm text-[#F3F1EF]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-[#9A989E]">رمز العملة</label>
                    <input
                      type="text"
                      value={settingsForm.currency_symbol}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, currency_symbol: e.target.value })
                      }
                      className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm text-[#F3F1EF]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-[#9A989E]">المنازل العشرية</label>
                    <input
                      type="number"
                      min={0}
                      max={4}
                      value={settingsForm.decimal_places}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, decimal_places: e.target.value })
                      }
                      className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm font-mono-nums text-[#F3F1EF]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-[#9A989E]">هامش الربح الافتراضي (%)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={settingsForm.default_margin_value}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, default_margin_value: e.target.value })
                      }
                      className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm font-mono-nums text-[#F3F1EF]"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs text-[#9A989E]">البريد للتواصل</label>
                    <input
                      type="email"
                      dir="ltr"
                      value={settingsForm.contact_email}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, contact_email: e.target.value })
                      }
                      className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm text-[#F3F1EF]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-[#9A989E]">هاتف / واتساب الدعم</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={settingsForm.contact_phone}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, contact_phone: e.target.value })
                      }
                      className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm text-[#F3F1EF]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-[#9A989E]">رابط خادم API</label>
                    <input
                      type="url"
                      dir="ltr"
                      value={settingsForm.alofoq_base_url}
                      onChange={(e) =>
                        setSettingsForm({ ...settingsForm, alofoq_base_url: e.target.value })
                      }
                      className="w-full rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm text-[#F3F1EF]"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-6 pt-2 text-xs">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settingsForm.cart_enabled === 'true'}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          cart_enabled: e.target.checked ? 'true' : 'false',
                        })
                      }
                    />
                    <span>تفعيل سلة المشتريات في الواجهة</span>
                  </label>

                  <label className="inline-flex items-center gap-2 cursor-pointer text-amber-300">
                    <input
                      type="checkbox"
                      checked={settingsForm.maintenance_mode === 'true'}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          maintenance_mode: e.target.checked ? 'true' : 'false',
                        })
                      }
                    />
                    <span>تفعيل وضع الصيانة (يغلق المتجر عن الزوار مع بقاء لوحة التحكم متاحة)</span>
                  </label>
                </div>

                <button
                  type="submit"
                  className="rounded-xl burgundy-gradient px-6 py-3 text-xs font-semibold text-[#F3F1EF] cursor-pointer"
                >
                  حفظ إعدادات المنصة
                </button>
              </form>

              {/* Admin Account Update */}
              <form onSubmit={handleSaveAdminProfile} className="surface-card rounded-2xl p-6 space-y-4">
                <div className="flex items-center gap-2 border-b border-white/10 pb-3">
                  <Shield className="h-4 w-4 text-[#C5A46D]" />
                  <h2 className="text-base font-bold text-[#F3F1EF]">إدارة حساب المدير والأمان</h2>
                </div>
                <div className="grid gap-4 sm:grid-cols-3">
                  <input
                    type="text"
                    required
                    value={adminAcc.full_name}
                    onChange={(e) => setAdminAcc({ ...adminAcc, full_name: e.target.value })}
                    placeholder="اسم المدير"
                    className="rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm text-[#F3F1EF]"
                  />
                  <input
                    type="email"
                    required
                    dir="ltr"
                    value={adminAcc.email}
                    onChange={(e) => setAdminAcc({ ...adminAcc, email: e.target.value })}
                    placeholder="البريد الإلكتروني"
                    className="rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm text-[#F3F1EF]"
                  />
                  <input
                    type="text"
                    dir="ltr"
                    value={adminAcc.phone}
                    onChange={(e) => setAdminAcc({ ...adminAcc, phone: e.target.value })}
                    placeholder="رقم الهاتف"
                    className="rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm text-[#F3F1EF]"
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-3">
                  <input
                    type="password"
                    value={adminAcc.current_password}
                    onChange={(e) => setAdminAcc({ ...adminAcc, current_password: e.target.value })}
                    placeholder="كلمة المرور الحالية (عند التغيير)"
                    className="rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm text-[#F3F1EF]"
                  />
                  <input
                    type="password"
                    value={adminAcc.new_password}
                    onChange={(e) => setAdminAcc({ ...adminAcc, new_password: e.target.value })}
                    placeholder="كلمة المرور الجديدة"
                    className="rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm text-[#F3F1EF]"
                  />
                  <input
                    type="password"
                    value={adminAcc.confirm_new_password}
                    onChange={(e) =>
                      setAdminAcc({ ...adminAcc, confirm_new_password: e.target.value })
                    }
                    placeholder="تأكيد كلمة المرور الجديدة"
                    className="rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2.5 text-sm text-[#F3F1EF]"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-xl border border-[#C5A46D] bg-[#35101B]/40 px-5 py-2.5 text-xs font-semibold text-[#F3F1EF] hover:bg-[#571729] cursor-pointer"
                >
                  تحديث بيانات المدير
                </button>
              </form>

              {/* Export Full Site Package (ZIP) */}
              <div className="surface-card rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-[#C5A46D]/35">
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-[#F3F1EF] flex items-center gap-2">
                    <Download className="h-4 w-4 text-[#C5A46D]" />
                    <span>تصدير الموقع الكامل كملف مضغوط (ZIP)</span>
                  </h2>
                  <p className="text-xs leading-relaxed text-[#9A989E]">
                    تنزيل نسخة نظيفة وكاملة من الكود المصدري للواجهة والخادم وملفات التصميم والشعار ودليل التشغيل بجميع المميزات (بدون بيانات العملاء أو المفاتيح السرية).
                  </p>
                </div>
                <button
                  type="button"
                  disabled={exportZipLoading}
                  onClick={handleDownloadProjectZip}
                  className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl burgundy-gradient px-5 py-2.5 text-xs font-semibold text-[#F3F1EF] hover:opacity-95 disabled:opacity-60 cursor-pointer"
                >
                  <Download className="h-4 w-4" />
                  <span>{exportZipLoading ? 'جاري تجهيز الملف...' : 'تحميل الموقع (.zip)'}</span>
                </button>
              </div>

              {/* Admin Activity Audit Log */}
              <div className="surface-card overflow-hidden rounded-2xl">
                <div className="border-b border-white/10 px-5 py-3.5 text-sm font-bold text-[#F3F1EF]">
                  سجل العمليات الإدارية
                </div>
                <div className="overflow-x-auto max-h-80">
                  <table className="w-full text-right text-xs">
                    <thead className="border-b border-white/10 bg-white/[0.02] text-[#9A989E]">
                      <tr>
                        <th className="px-4 py-2.5">المدير</th>
                        <th className="px-4 py-2.5">الإجراء</th>
                        <th className="px-4 py-2.5">الهدف</th>
                        <th className="px-4 py-2.5">التوقيت</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {activityLogs.map((log) => (
                        <tr key={log.id}>
                          <td className="px-4 py-2.5 text-[#F3F1EF]">{log.admin_name}</td>
                          <td className="px-4 py-2.5 text-[#F3F1EF]">{log.action}</td>
                          <td className="px-4 py-2.5 font-mono-nums text-[#9A989E]">
                            {log.entity_type} #{log.entity_id}
                          </td>
                          <td className="px-4 py-2.5 font-mono-nums text-[#9A989E]">
                            {log.created_at}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {tab === 'announcements' && (
            <AdminAnnouncementsPanel
              settings={settings}
              categories={categories}
              onRefreshStore={onRefreshStore}
              showToast={showToast}
            />
          )}
        </main>
      </div>
    </div>
  );
}
