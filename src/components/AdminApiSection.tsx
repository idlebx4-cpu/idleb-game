import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  RefreshCw,
  Search,
} from 'lucide-react';
import { apiFetch, formatMoney } from '../lib/api';
import type { AlofoqCompareItem, ApiSyncRun } from '../types';

export interface ApiLogRow {
  id: number;
  endpoint: string;
  response_status: number;
  success: number;
  error_message: string;
  duration_ms: number;
  created_at: string;
  response_body_json: string;
}

interface SyncRunStats {
  total_db: number;
  api_imported: number;
  api_active: number;
  api_unavailable: number;
  needs_review: number;
}

interface SyncSummaryReport {
  total: number;
  inserted: number;
  updated: number;
  deactivated: number;
  failed: number;
  missingCategory: number;
  invalidPrice: number;
  errors?: Array<{ externalId?: number; name?: string; reason: string }>;
}

interface AdminApiSectionProps {
  alofoqStatus?: {
    configured: boolean;
    connected: boolean;
    email: string | null;
    balance: number | null;
    error?: string;
  };
  apiLogs: ApiLogRow[];
  currencySymbol: string;
  decimalPlaces: number;
  autoSyncIntervalMinutes: number;
  onRefreshAll: () => Promise<void>;
  onToast: (kind: 'ok' | 'err', msg: string) => void;
}

type ApiSubTab = 'compare' | 'runs' | 'logs';
type CompareFilter =
  | 'all'
  | 'not_imported'
  | 'needs_review'
  | 'unavailable_local'
  | 'hidden_local'
  | 'synced';

export function AdminApiSection({
  alofoqStatus,
  apiLogs,
  currencySymbol,
  decimalPlaces,
  autoSyncIntervalMinutes,
  onRefreshAll,
  onToast,
}: AdminApiSectionProps) {
  const [subTab, setSubTab] = useState<ApiSubTab>('compare');
  const [syncing, setSyncing] = useState(false);
  const [lastReport, setLastReport] = useState<SyncSummaryReport | null>(null);
  const [showErrorsDetail, setShowErrorsDetail] = useState(false);

  const [runs, setRuns] = useState<ApiSyncRun[]>([]);
  const [stats, setStats] = useState<SyncRunStats | null>(null);
  const [intervalMinutes, setIntervalMinutes] = useState<number>(autoSyncIntervalMinutes);
  const [savingInterval, setSavingInterval] = useState(false);

  const [compareLoading, setCompareLoading] = useState(false);
  const [compareError, setCompareError] = useState('');
  const [compareConfigured, setCompareConfigured] = useState(true);
  const [compareExternalTotal, setCompareExternalTotal] = useState(0);
  const [compareItems, setCompareItems] = useState<AlofoqCompareItem[]>([]);
  const [compareFilter, setCompareFilter] = useState<CompareFilter>('all');
  const [compareSearch, setCompareSearch] = useState('');
  const [importingExtId, setImportingExtId] = useState<number | null>(null);
  const [togglingLocalId, setTogglingLocalId] = useState<number | null>(null);

  useEffect(() => {
    setIntervalMinutes(autoSyncIntervalMinutes);
  }, [autoSyncIntervalMinutes]);

  const loadSyncRuns = useCallback(async () => {
    try {
      const res = await apiFetch<{
        runs: ApiSyncRun[];
        stats: SyncRunStats;
        auto_sync_interval_minutes: number;
      }>('/api/admin/alofoq/sync-runs');
      setRuns(res.runs || []);
      setStats(res.stats || null);
      if (typeof res.auto_sync_interval_minutes === 'number') {
        setIntervalMinutes(res.auto_sync_interval_minutes);
      }
    } catch {
      // ignore non-fatal load failure
    }
  }, []);

  const loadCompare = useCallback(async () => {
    setCompareLoading(true);
    setCompareError('');
    try {
      const res = await apiFetch<{
        configured: boolean;
        ok: boolean;
        error?: string;
        externalTotal?: number;
        items: AlofoqCompareItem[];
      }>('/api/admin/alofoq/compare');
      setCompareConfigured(res.configured);
      setCompareExternalTotal(res.externalTotal ?? res.items.length);
      setCompareItems(res.items || []);
      if (!res.ok && res.error) {
        setCompareError(res.error);
      }
    } catch (e) {
      setCompareError(e instanceof Error ? e.message : 'تعذر مقارنة منتجات المزود');
    } finally {
      setCompareLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSyncRuns();
    void loadCompare();
  }, [loadSyncRuns, loadCompare]);

  async function handleSyncNow() {
    setSyncing(true);
    try {
      const res = await apiFetch<SyncSummaryReport & { ok: boolean }>('/api/admin/alofoq/sync', {
        method: 'POST',
      });
      setLastReport(res);
      setShowErrorsDetail((res.errors?.length || 0) > 0);
      onToast(
        'ok',
        `تمت المزامنة: ${res.inserted} جديد، ${res.updated} محدث، ${res.deactivated} متوقف`
      );
      await Promise.all([loadSyncRuns(), loadCompare(), onRefreshAll()]);
    } catch (e) {
      onToast('err', e instanceof Error ? e.message : 'فشلت مزامنة المزود');
    } finally {
      setSyncing(false);
    }
  }

  async function handleIntervalChange(nextMinutes: number) {
    setIntervalMinutes(nextMinutes);
    setSavingInterval(true);
    try {
      await apiFetch('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ auto_sync_interval_minutes: String(nextMinutes) }),
      });
      onToast(
        'ok',
        nextMinutes > 0
          ? `تم ضبط المزامنة التلقائية كل ${nextMinutes} دقيقة`
          : 'تم إيقاف المزامنة التلقائية'
      );
      await onRefreshAll();
    } catch (e) {
      onToast('err', e instanceof Error ? e.message : 'تعذر حفظ فترة المزامنة');
    } finally {
      setSavingInterval(false);
    }
  }

  async function handleImportOne(externalId: number) {
    setImportingExtId(externalId);
    try {
      await apiFetch('/api/admin/alofoq/import-one', {
        method: 'POST',
        body: JSON.stringify({ external_id: externalId }),
      });
      onToast('ok', `تم استيراد المنتج #${externalId} بنجاح`);
      await Promise.all([loadSyncRuns(), loadCompare(), onRefreshAll()]);
    } catch (e) {
      onToast('err', e instanceof Error ? e.message : 'تعذر استيراد المنتج');
    } finally {
      setImportingExtId(null);
    }
  }

  async function handleToggleLocal(
    localId: number,
    updates: { is_visible?: boolean; is_available?: boolean }
  ) {
    setTogglingLocalId(localId);
    try {
      await apiFetch(`/api/admin/products/${localId}/toggle`, {
        method: 'PUT',
        body: JSON.stringify(updates),
      });
      await Promise.all([loadSyncRuns(), loadCompare(), onRefreshAll()]);
    } catch (e) {
      onToast('err', e instanceof Error ? e.message : 'تعذر تحديث حالة المنتج');
    } finally {
      setTogglingLocalId(null);
    }
  }

  const compareCounts = useMemo(() => {
    return {
      all: compareItems.length,
      not_imported: compareItems.filter((i) => i.sync_state === 'not_imported').length,
      needs_review: compareItems.filter((i) => i.sync_state === 'needs_review').length,
      unavailable_local: compareItems.filter((i) => i.sync_state === 'unavailable_local').length,
      hidden_local: compareItems.filter((i) => i.sync_state === 'hidden_local').length,
      synced: compareItems.filter((i) => i.sync_state === 'synced').length,
    };
  }, [compareItems]);

  const filteredCompareItems = useMemo(() => {
    const q = compareSearch.trim().toLowerCase();
    return compareItems.filter((item) => {
      if (compareFilter !== 'all' && item.sync_state !== compareFilter) return false;
      if (q) {
        const hay = `${item.name} ${item.category_name} ${item.external_id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [compareItems, compareFilter, compareSearch]);

  return (
    <div className="space-y-5">
      {/* Header + Primary Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#F3F1EF]">ربط API مزود الشحن (Alofoqtech)</h1>
          <p className="mt-1 text-xs text-[#9A989E]">
            مراقبة حالة الربط، مطابقة منتجات المزود، وسجل عمليات المزامنة التلقائية والفورية.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#141417] px-3 py-1.5 text-xs">
            <Clock className="h-3.5 w-3.5 text-[#C5A46D]" />
            <span className="text-[#9A989E]">مزامنة تلقائية:</span>
            <select
              value={intervalMinutes}
              disabled={savingInterval}
              onChange={(e) => void handleIntervalChange(Number(e.target.value))}
              aria-label="فترة المزامنة التلقائية"
              className="rounded-lg bg-[#0B0B0D] px-2 py-1 text-xs text-[#F3F1EF] outline-none"
            >
              <option value={0}>متوقفة</option>
              <option value={10}>كل 10 دقائق</option>
              <option value={15}>كل 15 دقيقة</option>
              <option value={30}>كل 30 دقيقة</option>
              <option value={60}>كل ساعة</option>
            </select>
          </div>

          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleSyncNow()}
            data-testid="admin-sync-now-btn"
            className="inline-flex items-center gap-2 rounded-xl burgundy-gradient px-4 py-2.5 text-xs font-semibold text-[#F3F1EF] disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'جارٍ المزامنة...' : 'مزامنة الآن'}</span>
          </button>
        </div>
      </div>

      {/* Diagnostic Summary Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="surface-card rounded-2xl p-4">
          <p className="text-[11px] text-[#9A989E]">حالة التهيئة والاتصال</p>
          <p
            className={`mt-1 text-sm font-bold ${
              alofoqStatus?.connected ? 'text-emerald-400' : 'text-amber-300'
            }`}
          >
            {alofoqStatus?.connected
              ? `متصل (${alofoqStatus.email || 'حساب موثق'})`
              : alofoqStatus?.configured
                ? alofoqStatus.error || 'تعذر الاتصال'
                : 'غير مضبوط (ALOFOQ_API_TOKEN)'}
          </p>
        </div>

        <div className="surface-card rounded-2xl p-4">
          <p className="text-[11px] text-[#9A989E]">رصيد حساب المزود</p>
          <p dir="ltr" className="mt-1 text-right font-mono-nums text-lg font-bold text-[#C5A46D]">
            {alofoqStatus?.balance !== null && alofoqStatus?.balance !== undefined
              ? formatMoney(alofoqStatus.balance, '$', 3)
              : '—'}
          </p>
        </div>

        <div className="surface-card rounded-2xl p-4">
          <p className="text-[11px] text-[#9A989E]">المنتجات (المزود / المستورد)</p>
          <p className="mt-1 font-mono-nums text-sm font-bold text-[#F3F1EF]">
            {compareExternalTotal} في المزود · {stats?.api_imported ?? 0} مستورد
          </p>
          <p className="mt-0.5 text-[11px] text-[#9A989E]">
            نشط: {stats?.api_active ?? 0} · متوقف: {stats?.api_unavailable ?? 0}
          </p>
        </div>

        <div className="surface-card rounded-2xl p-4">
          <p className="text-[11px] text-[#9A989E]">منتجات تحتاج مراجعة</p>
          <p
            className={`mt-1 font-mono-nums text-lg font-bold ${
              (stats?.needs_review ?? 0) > 0 ? 'text-amber-300' : 'text-emerald-400'
            }`}
          >
            {stats?.needs_review ?? 0}
          </p>
          <p className="mt-0.5 text-[11px] text-[#9A989E]">
            {(stats?.needs_review ?? 0) > 0 ? 'تحقق من القسم أو السعر' : 'كل البيانات سليمة'}
          </p>
        </div>
      </div>

      {/* Live Sync Report Card */}
      {lastReport ? (
        <div className="surface-card rounded-2xl border-[#C5A46D]/30 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-[#F3F1EF]">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              <span>تقرير المزامنة الأخيرة (إجمالي المزود: {lastReport.total})</span>
            </div>
            {(lastReport.errors?.length || 0) > 0 ? (
              <button
                type="button"
                onClick={() => setShowErrorsDetail((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] text-amber-300 cursor-pointer"
              >
                <span>أخطاء التطبيع ({lastReport.errors?.length})</span>
                {showErrorsDetail ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
            ) : null}
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center text-xs">
            <div className="rounded-xl bg-[#0B0B0D] p-2">
              <p className="text-[10px] text-[#9A989E]">جديد</p>
              <p className="font-mono-nums font-bold text-emerald-400">{lastReport.inserted}</p>
            </div>
            <div className="rounded-xl bg-[#0B0B0D] p-2">
              <p className="text-[10px] text-[#9A989E]">محدّث</p>
              <p className="font-mono-nums font-bold text-[#F3F1EF]">{lastReport.updated}</p>
            </div>
            <div className="rounded-xl bg-[#0B0B0D] p-2">
              <p className="text-[10px] text-[#9A989E]">متوقف</p>
              <p className="font-mono-nums font-bold text-amber-300">{lastReport.deactivated}</p>
            </div>
            <div className="rounded-xl bg-[#0B0B0D] p-2">
              <p className="text-[10px] text-[#9A989E]">فاشل</p>
              <p className="font-mono-nums font-bold text-rose-400">{lastReport.failed}</p>
            </div>
            <div className="rounded-xl bg-[#0B0B0D] p-2">
              <p className="text-[10px] text-[#9A989E]">بدون قسم</p>
              <p className="font-mono-nums font-bold text-amber-300">{lastReport.missingCategory}</p>
            </div>
            <div className="rounded-xl bg-[#0B0B0D] p-2">
              <p className="text-[10px] text-[#9A989E]">سعر غير صالح</p>
              <p className="font-mono-nums font-bold text-rose-400">{lastReport.invalidPrice}</p>
            </div>
          </div>

          {showErrorsDetail && (lastReport.errors?.length || 0) > 0 ? (
            <div className="max-h-44 overflow-y-auto rounded-xl border border-amber-500/20 bg-[#0B0B0D] p-3 space-y-1.5 text-[11px]">
              {lastReport.errors!.map((err, i) => (
                <div key={`${err.externalId || i}-${i}`} className="flex items-start gap-2 text-amber-200">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <span>
                    {err.externalId ? `#${err.externalId} ` : ''}
                    {err.name ? `${err.name}: ` : ''}
                    {err.reason}
                  </span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Sub-Tabs Navigation */}
      <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.08] pb-3">
        {(
          [
            { id: 'compare', label: 'المقارنة مع المزود' },
            { id: 'runs', label: `سجل عمليات المزامنة (${runs.length})` },
            { id: 'logs', label: `سجل أخطاء API (${apiLogs.length})` },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`rounded-xl px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              subTab === t.id
                ? 'bg-[#571729] text-[#F3F1EF]'
                : 'border border-white/10 bg-[#141417] text-[#9A989E] hover:text-[#F3F1EF]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* SUBTAB 1: PROVIDER COMPARE */}
      {subTab === 'compare' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `الكل (${compareCounts.all})` },
                  { id: 'not_imported', label: `غير مستورد (${compareCounts.not_imported})` },
                  { id: 'needs_review', label: `يحتاج مراجعة (${compareCounts.needs_review})` },
                  { id: 'unavailable_local', label: `غير متوفر محلياً (${compareCounts.unavailable_local})` },
                  { id: 'hidden_local', label: `مخفي (${compareCounts.hidden_local})` },
                  { id: 'synced', label: `متزامن (${compareCounts.synced})` },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setCompareFilter(chip.id)}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium cursor-pointer ${
                    compareFilter === chip.id
                      ? 'border border-[#C5A46D]/60 bg-[#35101B]/65 text-[#F3F1EF]'
                      : 'border border-white/10 bg-[#141417] text-[#9A989E]'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-60">
                <Search className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#9A989E]" />
                <input
                  type="text"
                  value={compareSearch}
                  onChange={(e) => setCompareSearch(e.target.value)}
                  placeholder="بحث بالاسم أو #ID..."
                  className="w-full rounded-xl border border-white/10 bg-[#141417] pr-8 pl-3 py-2 text-xs text-[#F3F1EF] outline-none focus:border-[#C5A46D]"
                />
              </div>
              <button
                type="button"
                onClick={() => void loadCompare()}
                disabled={compareLoading}
                className="inline-flex h-8 items-center gap-1 rounded-xl border border-white/10 bg-[#141417] px-3 text-xs text-[#F3F1EF] hover:border-[#C5A46D] cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${compareLoading ? 'animate-spin' : ''}`} />
                <span>تحديث</span>
              </button>
            </div>
          </div>

          {compareError ? (
            <div className="surface-card rounded-2xl border-amber-500/30 p-5 text-center space-y-2">
              <p className="text-xs sm:text-sm font-semibold text-amber-200">{compareError}</p>
              {!compareConfigured ? (
                <p className="text-[11px] text-[#9A989E]">
                  أضف ALOFOQ_API_TOKEN في بيئة الخادم لتفعيل الجلب المباشر والمقارنة الفورية.
                </p>
              ) : null}
            </div>
          ) : (
            <div className="surface-card overflow-hidden rounded-2xl">
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead className="border-b border-white/10 bg-white/[0.02] text-[#9A989E]">
                    <tr>
                      <th className="px-4 py-3">#</th>
                      <th className="px-4 py-3">المنتج لدى المزود</th>
                      <th className="px-4 py-3">القسم</th>
                      <th className="px-4 py-3">سعر المزود</th>
                      <th className="px-4 py-3">سعر البيع المحلي</th>
                      <th className="px-4 py-3">الحالة</th>
                      <th className="px-4 py-3">إجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {compareLoading ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-[#9A989E]">
                          جارٍ جلب قائمة المزود ومطابقتها...
                        </td>
                      </tr>
                    ) : filteredCompareItems.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-[#9A989E]">
                          لا توجد عناصر مطابقة للفلتر المحدد.
                        </td>
                      </tr>
                    ) : (
                      filteredCompareItems.map((item) => (
                        <tr key={item.external_id} className="hover:bg-white/[0.02]">
                          <td className="px-4 py-3 font-mono-nums text-[#9A989E]">
                            #{item.external_id}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-[#F3F1EF]">{item.name}</p>
                            {item.sync_issue ? (
                              <p className="mt-0.5 text-[10px] text-amber-300">{item.sync_issue}</p>
                            ) : null}
                          </td>
                          <td className="px-4 py-3 text-[#9A989E]">{item.category_name || '—'}</td>
                          <td dir="ltr" className="px-4 py-3 text-right font-mono-nums text-[#F3F1EF]">
                            {formatMoney(item.provider_price, '$', 3)}
                          </td>
                          <td dir="ltr" className="px-4 py-3 text-right font-mono-nums text-[#C5A46D]">
                            {item.local_selling_price !== null
                              ? formatMoney(item.local_selling_price, currencySymbol, decimalPlaces)
                              : '—'}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                                item.sync_state === 'synced'
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : item.sync_state === 'not_imported'
                                    ? 'bg-sky-500/15 text-sky-300'
                                    : item.sync_state === 'needs_review'
                                      ? 'bg-amber-500/15 text-amber-300'
                                      : 'bg-rose-500/15 text-rose-300'
                              }`}
                            >
                              {item.sync_state === 'synced'
                                ? 'متزامن'
                                : item.sync_state === 'not_imported'
                                  ? 'غير مستورد'
                                  : item.sync_state === 'needs_review'
                                    ? 'يحتاج مراجعة'
                                    : item.sync_state === 'hidden_local'
                                      ? 'مخفي محلياً'
                                      : 'غير متوفر محلياً'}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            {item.local_id === null ? (
                              <button
                                type="button"
                                disabled={importingExtId === item.external_id}
                                onClick={() => void handleImportOne(item.external_id)}
                                className="inline-flex items-center gap-1 rounded-lg luxury-burgundy px-2.5 py-1 text-[11px] font-semibold text-[#F3F1EF] disabled:opacity-50 cursor-pointer"
                              >
                                <Download className="h-3 w-3" />
                                <span>
                                  {importingExtId === item.external_id ? 'جارٍ...' : 'استيراد'}
                                </span>
                              </button>
                            ) : (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={togglingLocalId === item.local_id}
                                  onClick={() =>
                                    void handleToggleLocal(item.local_id!, {
                                      is_visible: !item.local_is_visible,
                                    })
                                  }
                                  className={`rounded-md border px-2 py-1 text-[10px] cursor-pointer ${
                                    item.local_is_visible
                                      ? 'border-emerald-500/30 bg-emerald-950/50 text-emerald-300'
                                      : 'border-white/10 bg-white/5 text-[#9A989E]'
                                  }`}
                                >
                                  {item.local_is_visible ? 'ظاهر' : 'مخفي'}
                                </button>
                                <button
                                  type="button"
                                  disabled={togglingLocalId === item.local_id}
                                  onClick={() =>
                                    void handleToggleLocal(item.local_id!, {
                                      is_available: !item.local_is_available,
                                    })
                                  }
                                  className={`rounded-md border px-2 py-1 text-[10px] cursor-pointer ${
                                    item.local_is_available
                                      ? 'border-[#C5A46D]/40 bg-[#35101B]/50 text-[#F3F1EF]'
                                      : 'border-rose-500/30 bg-rose-950/50 text-rose-300'
                                  }`}
                                >
                                  {item.local_is_available ? 'متوفر' : 'معطل'}
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : null}

      {/* SUBTAB 2: SYNC RUNS HISTORY */}
      {subTab === 'runs' ? (
        <div className="surface-card overflow-hidden rounded-2xl">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="border-b border-white/10 bg-white/[0.02] text-[#9A989E]">
                <tr>
                  <th className="px-4 py-3">#</th>
                  <th className="px-4 py-3">النوع</th>
                  <th className="px-4 py-3">الحالة</th>
                  <th className="px-4 py-3">المزود</th>
                  <th className="px-4 py-3">جديد</th>
                  <th className="px-4 py-3">محدّث</th>
                  <th className="px-4 py-3">متوقف</th>
                  <th className="px-4 py-3">فاشل</th>
                  <th className="px-4 py-3">التوقيت</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {runs.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-[#9A989E]">
                      لا توجد عمليات مزامنة مسجلة بعد.
                    </td>
                  </tr>
                ) : (
                  runs.map((r) => (
                    <tr key={r.id} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-3 font-mono-nums text-[#9A989E]">#{r.id}</td>
                      <td className="px-4 py-3 text-[#F3F1EF]">
                        {r.trigger_type === 'scheduled' ? 'تلقائية' : 'يدوية'}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={
                            r.status === 'success'
                              ? 'text-emerald-400'
                              : r.status === 'partial'
                                ? 'text-amber-300'
                                : 'text-rose-400'
                          }
                        >
                          {r.status}
                        </span>
                        {r.error_message ? (
                          <p className="mt-0.5 text-[10px] text-rose-300 max-w-xs truncate">
                            {r.error_message}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 font-mono-nums">{r.provider_total}</td>
                      <td className="px-4 py-3 font-mono-nums text-emerald-400">{r.inserted_count}</td>
                      <td className="px-4 py-3 font-mono-nums">{r.updated_count}</td>
                      <td className="px-4 py-3 font-mono-nums text-amber-300">{r.deactivated_count}</td>
                      <td className="px-4 py-3 font-mono-nums text-rose-400">{r.failed_count}</td>
                      <td className="px-4 py-3 font-mono-nums text-[#9A989E]">{r.started_at}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {/* SUBTAB 3: RAW API LOGS */}
      {subTab === 'logs' ? (
        <div className="surface-card overflow-hidden rounded-2xl">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="border-b border-white/10 bg-white/[0.02] text-[#9A989E]">
                <tr>
                  <th className="px-4 py-3">المسار</th>
                  <th className="px-4 py-3">الحالة</th>
                  <th className="px-4 py-3">الاستجابة</th>
                  <th className="px-4 py-3">المدة</th>
                  <th className="px-4 py-3">التوقيت</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {apiLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-[#9A989E]">
                      لا توجد سجلات API بعد.
                    </td>
                  </tr>
                ) : (
                  apiLogs.map((l) => (
                    <tr key={l.id}>
                      <td className="px-4 py-3 font-mono-nums text-[#F3F1EF]" dir="ltr">
                        {l.endpoint}
                      </td>
                      <td className="px-4 py-3">
                        <span className={l.success ? 'text-emerald-400' : 'text-rose-400'}>
                          {l.success ? `OK (${l.response_status})` : `ERR (${l.response_status || 0})`}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[#9A989E] max-w-xs truncate">
                        {l.error_message || l.response_body_json.slice(0, 80)}
                      </td>
                      <td className="px-4 py-3 font-mono-nums text-[#9A989E]">{l.duration_ms}ms</td>
                      <td className="px-4 py-3 font-mono-nums text-[#9A989E]">{l.created_at}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}
