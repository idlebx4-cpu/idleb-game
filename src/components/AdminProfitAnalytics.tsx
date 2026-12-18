import { useEffect, useState } from 'react';
import { Download, RefreshCw, Search, TrendingUp, ShieldCheck } from 'lucide-react';
import { apiFetch, formatMoney } from '../lib/api';
import type { StoreSettings, User } from '../types';
import { OrderStatusBadge } from './StatusText';

interface ProfitSummary {
  completed_revenue: number;
  total_cost: number;
  net_profit: number;
  completed_count: number;
  pending_fulfillment_revenue: number;
  api_profit: number;
  manual_profit: number;
  avg_margin_percent: number;
}

interface DailyProfitPoint {
  day: string;
  revenue: number;
  cost: number;
  profit: number;
  orders_count: number;
}

interface TopProductProfit {
  product_id: number;
  product_name: string;
  source_type: 'manual' | 'api';
  orders_count: number;
  revenue: number;
  cost: number;
  profit: number;
}

interface OrderMarginRow {
  id: number;
  order_number: string;
  customer_name: string;
  product_name: string;
  source_type: 'manual' | 'api';
  quantity: number;
  total_cost: number;
  total_price: number;
  profit_amount: number;
  estimated_profit: number;
  margin_percent: number;
  payment_status: string;
  fulfillment_status: string;
  order_status: string;
  created_at: string;
}

interface ProfitsPayload {
  summary: ProfitSummary;
  dailySeries: DailyProfitPoint[];
  topProducts: TopProductProfit[];
  orderMargins: OrderMarginRow[];
}

interface AdminProfitAnalyticsProps {
  currentUser: User;
  settings: StoreSettings;
}

export function AdminProfitAnalytics({ currentUser, settings }: AdminProfitAnalyticsProps) {
  const [range, setRange] = useState<'today' | 'week' | 'month' | 'year' | 'all' | 'custom'>('month');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [source, setSource] = useState<'all' | 'api' | 'manual'>('all');
  const [search, setSearch] = useState('');

  const [data, setData] = useState<ProfitsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [hoveredDay, setHoveredDay] = useState<DailyProfitPoint | null>(null);

  const symbol = settings.currency_symbol || '$';
  const dp = Number(settings.decimal_places || 2);

  async function loadProfits() {
    if (currentUser.role !== 'admin') return;
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ range, source });
      if (range === 'custom' && customFrom) {
        qs.set('from', customFrom);
        if (customTo) qs.set('to', customTo);
      }
      if (search.trim()) qs.set('search', search.trim());
      const res = await apiFetch<ProfitsPayload>(`/api/admin/profits?${qs.toString()}`);
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر تحميل تقارير الأرباح');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (currentUser.role === 'admin') {
      loadProfits();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range, source, currentUser.role]);

  // Strict client-side guard matching server-side requireAdmin enforcement
  if (currentUser.role !== 'admin') {
    return (
      <div className="surface-card rounded-2xl p-8 text-center">
        <p className="text-sm font-semibold text-rose-400">
          غير مصرح لك بعرض تقارير الأرباح وهوامش الربح.
        </p>
      </div>
    );
  }

  function exportCsv() {
    if (!data?.orderMargins.length) return;
    const headers = [
      'Order Number',
      'Customer',
      'Product',
      'Source',
      'Quantity',
      'Provider Cost',
      'Selling Price',
      'Profit',
      'Margin %',
      'Status',
      'Date',
    ];
    const rows = data.orderMargins.map((r) => [
      r.order_number,
      `"${r.customer_name.replace(/"/g, '""')}"`,
      `"${r.product_name.replace(/"/g, '""')}"`,
      r.source_type,
      r.quantity,
      r.total_cost.toFixed(dp + 2),
      r.total_price.toFixed(dp),
      (r.fulfillment_status === 'completed' ? r.profit_amount : r.estimated_profit).toFixed(dp + 1),
      r.margin_percent.toFixed(2),
      `"${r.order_status}"`,
      r.created_at,
    ]);
    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `idleb-gams-profits-${range}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const maxDayVal = Math.max(
    1,
    ...(data?.dailySeries || []).map((d) => Math.max(d.revenue, d.cost, d.profit))
  );

  const maxTopProductProfit = Math.max(
    1,
    ...(data?.topProducts || []).map((p) => p.profit)
  );

  const apiShare =
    data && data.summary.net_profit > 0
      ? Math.round((data.summary.api_profit / data.summary.net_profit) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-[#9A989E]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#C5A46D]" />
            <span>قسم محصور بصلاحية الإدارة فقط</span>
          </div>
          <h1 className="mt-1 text-xl font-bold text-[#F3F1EF]">تقارير الأرباح وهوامش الربح لكل طلب</h1>
          <p className="mt-1 text-xs text-[#9A989E]">
            متابعة الإيرادات، التكلفة الفعلية لدى المزودين، صافي أرباح المتجر، ونسبة هامش الربح لكل عملية.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadProfits}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#141417] px-3.5 py-2 text-xs font-medium text-[#F3F1EF] hover:border-[#C5A46D] cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>تحديث</span>
          </button>
          <button
            type="button"
            disabled={!data?.orderMargins.length}
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl burgundy-gradient px-4 py-2 text-xs font-semibold text-[#F3F1EF] disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>تصدير CSV</span>
          </button>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="surface-card rounded-2xl p-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['today', 'اليوم'],
              ['week', 'الأسبوع'],
              ['month', 'الشهر'],
              ['year', 'السنة'],
              ['all', 'الكل'],
              ['custom', 'فترة مخصصة'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setRange(id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                range === id
                  ? 'bg-[#571729] text-[#F3F1EF]'
                  : 'border border-white/10 bg-[#0B0B0D] text-[#9A989E] hover:text-[#F3F1EF]'
              }`}
            >
              {label}
            </button>
          ))}
          {range === 'custom' && (
            <div className="flex flex-wrap items-center gap-2 mr-1">
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="rounded-lg border border-white/10 bg-[#0B0B0D] px-2.5 py-1.5 text-xs text-[#F3F1EF]"
              />
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="rounded-lg border border-white/10 bg-[#0B0B0D] px-2.5 py-1.5 text-xs text-[#F3F1EF]"
              />
              <button
                type="button"
                onClick={loadProfits}
                className="rounded-lg bg-[#571729] px-3 py-1.5 text-xs font-semibold text-[#F3F1EF] cursor-pointer"
              >
                تطبيق
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={source}
            onChange={(e) => setSource(e.target.value as 'all' | 'api' | 'manual')}
            className="rounded-xl border border-white/10 bg-[#0B0B0D] px-3 py-2 text-xs text-[#F3F1EF]"
          >
            <option value="all">جميع المصادر</option>
            <option value="api">طلبات API</option>
            <option value="manual">الطلبات اليدوية</option>
          </select>

          <div className="relative">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9A989E]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadProfits()}
              placeholder="رقم الطلب أو المنتج..."
              className="rounded-xl border border-white/10 bg-[#0B0B0D] pr-9 pl-3 py-2 text-xs text-[#F3F1EF]"
            />
          </div>
          <button
            type="button"
            onClick={loadProfits}
            className="rounded-xl border border-white/15 bg-[#0B0B0D] px-3.5 py-2 text-xs text-[#F3F1EF] hover:border-[#C5A46D] cursor-pointer"
          >
            بحث
          </button>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-rose-500/30 bg-rose-950/30 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      ) : null}

      {loading && !data ? (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-24 animate-pulse rounded-2xl border border-white/10 bg-[#141417]" />
            ))}
          </div>
          <div className="h-72 animate-pulse rounded-2xl border border-white/10 bg-[#141417]" />
        </div>
      ) : data ? (
        <>
          {/* Store Earnings Summary KPIs */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="surface-card rounded-2xl p-4">
              <p className="text-xs text-[#9A989E]">صافي أرباح المتجر</p>
              <p className="mt-2 text-2xl font-bold font-mono-nums text-emerald-400">
                {formatMoney(data.summary.net_profit, symbol, dp)}
              </p>
              <p className="mt-1 text-[11px] text-[#9A989E] tabular-nums">
                من {data.summary.completed_count} طلب مكتمل
              </p>
            </div>

            <div className="surface-card rounded-2xl p-4">
              <p className="text-xs text-[#9A989E]">إيرادات الطلبات المكتملة</p>
              <p className="mt-2 text-2xl font-bold font-mono-nums text-[#F3F1EF]">
                {formatMoney(data.summary.completed_revenue, symbol, dp)}
              </p>
              <p className="mt-1 text-[11px] text-[#9A989E] tabular-nums">
                قيد التنفيذ: {formatMoney(data.summary.pending_fulfillment_revenue, symbol, dp)}
              </p>
            </div>

            <div className="surface-card rounded-2xl p-4">
              <p className="text-xs text-[#9A989E]">التكلفة الفعلية للمزود</p>
              <p className="mt-2 text-2xl font-bold font-mono-nums text-[#F3F1EF]">
                {formatMoney(data.summary.total_cost, symbol, dp)}
              </p>
              <p className="mt-1 text-[11px] text-[#9A989E]">إجمالي رأس المال المصروف</p>
            </div>

            <div className="surface-card rounded-2xl p-4">
              <p className="text-xs text-[#9A989E]">متوسط هامش الربح</p>
              <p className="mt-2 text-2xl font-bold font-mono-nums text-[#F3F1EF]">
                {data.summary.avg_margin_percent.toFixed(2)}%
              </p>
              <p className="mt-1 text-[11px] text-[#9A989E]">صافي الربح ÷ المبيعات</p>
            </div>

            <div className="surface-card rounded-2xl p-4">
              <p className="text-xs text-[#9A989E]">توزيع الأرباح حسب المصدر</p>
              <div className="mt-2 space-y-1 text-xs font-mono-nums">
                <div className="flex justify-between">
                  <span className="text-[#9A989E]">API ({apiShare}%)</span>
                  <span className="font-semibold text-[#F3F1EF]">
                    {formatMoney(data.summary.api_profit, symbol, dp)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#9A989E]">يدوي ({data.summary.net_profit > 0 ? 100 - apiShare : 0}%)</span>
                  <span className="font-semibold text-[#F3F1EF]">
                    {formatMoney(data.summary.manual_profit, symbol, dp)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Visualizations Grid */}
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Daily Revenue vs Cost vs Net Profit Chart */}
            <div className="surface-card rounded-2xl p-6 lg:col-span-7 flex flex-col justify-between">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-[#F3F1EF] flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-[#C5A46D]" />
                    <span>منحنى الإيرادات والتكلفة والأرباح اليومي</span>
                  </h2>
                  <p className="mt-0.5 text-xs text-[#9A989E]">
                    مرر المؤشر على أي يوم لعرض التفاصيل المالية الدقيقة
                  </p>
                </div>
                <div className="flex items-center gap-4 text-[11px]">
                  <span className="inline-flex items-center gap-1.5 text-[#F3F1EF]">
                    <span className="h-2.5 w-2.5 rounded-sm bg-[#571729]" /> الإيراد
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[#9A989E]">
                    <span className="h-2.5 w-2.5 rounded-sm bg-white/25" /> التكلفة
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-emerald-400">
                    <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> الربح
                  </span>
                </div>
              </div>

              {hoveredDay ? (
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0B0B0D] px-4 py-2.5 text-xs font-mono-nums">
                  <span className="font-semibold text-[#F3F1EF]">{hoveredDay.day}</span>
                  <span className="text-[#9A989E]">
                    الإيراد: <strong className="text-[#F3F1EF]">{formatMoney(hoveredDay.revenue, symbol, dp)}</strong>
                  </span>
                  <span className="text-[#9A989E]">
                    التكلفة: <strong className="text-[#F3F1EF]">{formatMoney(hoveredDay.cost, symbol, dp)}</strong>
                  </span>
                  <span className="text-emerald-400">
                    صافي الربح: <strong>{formatMoney(hoveredDay.profit, symbol, dp)}</strong>
                  </span>
                </div>
              ) : null}

              {data.dailySeries.length === 0 ? (
                <div className="py-16 text-center text-sm text-[#9A989E]">
                  لا توجد بيانات أرباح مسجلة في الفترة المختارة.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <div className="flex h-56 min-w-[480px] items-end gap-2.5 border-b border-white/10 pb-2">
                    {data.dailySeries.map((pt) => {
                      const revH = Math.max(4, Math.round((pt.revenue / maxDayVal) * 100));
                      const costH = Math.max(2, Math.round((pt.cost / maxDayVal) * 100));
                      const profH = Math.max(2, Math.round((Math.max(0, pt.profit) / maxDayVal) * 100));
                      return (
                        <div
                          key={pt.day}
                          onMouseEnter={() => setHoveredDay(pt)}
                          onMouseLeave={() => setHoveredDay(null)}
                          className="flex flex-1 flex-col items-center justify-end gap-1.5 h-full cursor-pointer group"
                        >
                          <div className="flex items-end justify-center gap-1 h-44 w-full">
                            <div
                              style={{ height: `${revH}%` }}
                              className="w-2.5 rounded-t bg-[#571729] group-hover:brightness-110 transition-all"
                            />
                            <div
                              style={{ height: `${costH}%` }}
                              className="w-2.5 rounded-t bg-white/25 transition-all"
                            />
                            <div
                              style={{ height: `${profH}%` }}
                              className="w-2.5 rounded-t bg-emerald-500 transition-all"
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

            {/* Top Products by Net Profit */}
            <div className="surface-card rounded-2xl p-6 lg:col-span-5">
              <h2 className="text-base font-bold text-[#F3F1EF]">أعلى المنتجات تحقيقاً للربح</h2>
              <p className="mt-0.5 mb-5 text-xs text-[#9A989E]">
                ترتيب المنتجات حسب صافي الربح الفعلي وهامشها
              </p>

              {data.topProducts.length === 0 ? (
                <div className="py-12 text-center text-sm text-[#9A989E]">
                  لا توجد طلبات مكتملة بعد لحساب ربحية المنتجات.
                </div>
              ) : (
                <div className="space-y-4">
                  {data.topProducts.map((tp) => {
                    const widthPct = Math.max(4, Math.round((tp.profit / maxTopProductProfit) * 100));
                    const marginPct = tp.revenue > 0 ? ((tp.profit / tp.revenue) * 100).toFixed(1) : '0.0';
                    return (
                      <div key={`${tp.product_id}-${tp.product_name}`} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-[#F3F1EF] truncate">{tp.product_name}</span>
                          <span className="font-mono-nums font-semibold text-emerald-400 shrink-0">
                            {formatMoney(tp.profit, symbol, dp)} ({marginPct}%)
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-white/5">
                          <div
                            style={{ width: `${widthPct}%` }}
                            className="h-full rounded-full burgundy-gradient"
                          />
                        </div>
                        <div className="flex justify-between text-[11px] font-mono-nums text-[#9A989E]">
                          <span>{tp.orders_count} طلب · {tp.source_type === 'api' ? 'API' : 'يدوي'}</span>
                          <span>الإيراد: {formatMoney(tp.revenue, symbol, dp)}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Per-Order Profit Margin Ledger */}
          <div className="surface-card overflow-hidden rounded-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-5 py-4">
              <div>
                <h2 className="text-base font-bold text-[#F3F1EF]">سجل هامش الربح لكل طلب</h2>
                <p className="text-xs text-[#9A989E]">
                  يعرض الربح الفعلي للطلبات المكتملة والربح المتوقع للطلبات قيد المعالجة
                </p>
              </div>
              <span className="text-xs font-mono-nums text-[#9A989E]">
                {data.orderMargins.length} سجل
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="border-b border-white/10 bg-white/[0.02] text-[#9A989E]">
                  <tr>
                    <th className="px-4 py-3.5 font-medium">رقم الطلب</th>
                    <th className="px-4 py-3.5 font-medium">العميل</th>
                    <th className="px-4 py-3.5 font-medium">المنتج</th>
                    <th className="px-4 py-3.5 font-medium">المصدر</th>
                    <th className="px-4 py-3.5 font-medium">التكلفة</th>
                    <th className="px-4 py-3.5 font-medium">سعر البيع</th>
                    <th className="px-4 py-3.5 font-medium">صافي الربح</th>
                    <th className="px-4 py-3.5 font-medium">نسبة الهامش</th>
                    <th className="px-4 py-3.5 font-medium">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {data.orderMargins.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-10 text-center text-[#9A989E]">
                        لا توجد طلبات ضمن نطاق التصفية الحالي.
                      </td>
                    </tr>
                  ) : (
                    data.orderMargins.map((row) => {
                      const isCompleted = row.fulfillment_status === 'completed';
                      const profitVal = isCompleted ? row.profit_amount : row.estimated_profit;
                      const barWidth = Math.max(0, Math.min(100, Math.round(row.margin_percent)));

                      return (
                        <tr key={row.id} className="hover:bg-white/[0.02]">
                          <td className="px-4 py-3 font-mono-nums font-semibold text-[#F3F1EF]">
                            {row.order_number}
                          </td>
                          <td className="px-4 py-3 text-[#F3F1EF]">{row.customer_name}</td>
                          <td className="px-4 py-3 text-[#F3F1EF]">
                            {row.product_name}{' '}
                            <span className="font-mono-nums text-[#9A989E]">×{row.quantity}</span>
                          </td>
                          <td className="px-4 py-3 text-[#9A989E]">
                            {row.source_type === 'api' ? 'API' : 'يدوي'}
                          </td>
                          <td className="px-4 py-3 font-mono-nums text-[#9A989E]">
                            {formatMoney(row.total_cost, symbol, dp + 1)}
                          </td>
                          <td className="px-4 py-3 font-mono-nums font-semibold text-[#F3F1EF]">
                            {formatMoney(row.total_price, symbol, dp)}
                          </td>
                          <td
                            className={`px-4 py-3 font-mono-nums font-semibold ${
                              !isCompleted
                                ? 'text-[#9A989E]'
                                : profitVal >= 0
                                  ? 'text-emerald-400'
                                  : 'text-rose-400'
                            }`}
                          >
                            {formatMoney(profitVal, symbol, dp)}
                            {!isCompleted ? (
                              <span className="mr-1 text-[10px] font-normal text-[#9A989E]">(متوقع)</span>
                            ) : null}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <div className="h-1.5 w-14 overflow-hidden rounded-full bg-white/10">
                                <div
                                  style={{ width: `${barWidth}%` }}
                                  className={`h-full rounded-full ${
                                    row.margin_percent >= 15
                                      ? 'bg-emerald-500'
                                      : row.margin_percent > 0
                                        ? 'bg-amber-400'
                                        : 'bg-rose-500'
                                  }`}
                                />
                              </div>
                              <span className="font-mono-nums text-[#F3F1EF]">
                                {row.margin_percent.toFixed(1)}%
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <OrderStatusBadge status={row.order_status} />
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
