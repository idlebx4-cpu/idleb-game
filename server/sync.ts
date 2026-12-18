import { db as defaultDb, getSettingsMap, logAdminActivity } from './db.ts';
import { fetchAlofoqProducts, isAlofoqConfigured } from './alofoq.ts';
import type { PricingMode } from './pricing.ts';
import { applyNormalizedProductsToDb, type SyncRunSummary } from './syncEngine.ts';

export { applyNormalizedProductsToDb, type SyncRunSummary };

let activeSyncPromise: Promise<SyncRunSummary> | null = null;
let autoSyncTimer: ReturnType<typeof setInterval> | null = null;

export async function runAlofoqSync(opts: {
  trigger: 'manual' | 'scheduled';
  adminUserId?: number;
  adminName?: string;
  ipAddress?: string;
  productsId?: string;
}): Promise<SyncRunSummary> {
  if (activeSyncPromise) {
    return activeSyncPromise;
  }

  activeSyncPromise = (async (): Promise<SyncRunSummary> => {
    const runInfo = defaultDb
      .prepare(`INSERT INTO api_sync_runs (trigger_type, status) VALUES (?, 'running')`)
      .run(opts.trigger);
    const runId = Number(runInfo.lastInsertRowid);

    const finalizeRun = (summary: SyncRunSummary) => {
      defaultDb
        .prepare(`
          UPDATE api_sync_runs SET
            status = ?,
            provider_total = ?,
            inserted_count = ?,
            updated_count = ?,
            deactivated_count = ?,
            failed_count = ?,
            missing_category_count = ?,
            invalid_price_count = ?,
            error_message = ?,
            report_json = ?,
            finished_at = datetime('now')
          WHERE id = ?
        `)
        .run(
          summary.status,
          summary.providerTotal,
          summary.inserted,
          summary.updated,
          summary.deactivated,
          summary.failed,
          summary.missingCategory,
          summary.invalidPrice,
          summary.error || '',
          JSON.stringify({ errors: summary.errors }),
          runId
        );
    };

    try {
      if (!isAlofoqConfigured()) {
        const failed: SyncRunSummary = {
          ok: false,
          runId,
          status: 'failed',
          providerTotal: 0,
          inserted: 0,
          updated: 0,
          deactivated: 0,
          failed: 0,
          missingCategory: 0,
          invalidPrice: 0,
          error: 'لم يتم ضبط متغير البيئة ALOFOQ_API_TOKEN على الخادم',
          errors: [],
        };
        finalizeRun(failed);
        return failed;
      }

      const fetchRes = await fetchAlofoqProducts(
        opts.productsId ? { productsId: opts.productsId } : undefined
      );

      if (!fetchRes.ok || !fetchRes.items) {
        const failed: SyncRunSummary = {
          ok: false,
          runId,
          status: 'failed',
          providerTotal: 0,
          inserted: 0,
          updated: 0,
          deactivated: 0,
          failed: 0,
          missingCategory: 0,
          invalidPrice: 0,
          error: fetchRes.error || 'فشل جلب المنتجات من مزود الخدمة',
          errors: [],
        };
        finalizeRun(failed);
        return failed;
      }

      const settings = getSettingsMap();
      const defaultMode = (settings.default_margin_type as PricingMode) || 'percent_margin';
      const defaultMargin = Number(settings.default_margin_value ?? 15);
      const dp = Number(settings.decimal_places ?? 2);

      const applied = applyNormalizedProductsToDb(defaultDb, {
        items: fetchRes.items,
        failedItems: fetchRes.failedItems || [],
        isFullFetch: !opts.productsId,
        defaultMode,
        defaultMargin,
        decimalPlaces: dp,
      });

      const status: 'success' | 'partial' =
        applied.failed > 0 || applied.invalidPrice > 0 || applied.missingCategory > 0
          ? 'partial'
          : 'success';

      const summary: SyncRunSummary = {
        ok: true,
        runId,
        status,
        ...applied,
      };
      finalizeRun(summary);

      if (opts.trigger === 'manual' && opts.adminUserId) {
        logAdminActivity({
          adminUserId: opts.adminUserId,
          adminName: opts.adminName || 'Admin',
          action: 'مزامنة منتجات API',
          entityType: 'api_sync_run',
          entityId: runId,
          details: {
            providerTotal: summary.providerTotal,
            inserted: summary.inserted,
            updated: summary.updated,
            deactivated: summary.deactivated,
            failed: summary.failed,
          },
          ipAddress: opts.ipAddress,
        });
      }

      return summary;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خطأ غير متوقع أثناء المزامنة';
      const failed: SyncRunSummary = {
        ok: false,
        runId,
        status: 'failed',
        providerTotal: 0,
        inserted: 0,
        updated: 0,
        deactivated: 0,
        failed: 0,
        missingCategory: 0,
        invalidPrice: 0,
        error: msg,
        errors: [],
      };
      finalizeRun(failed);
      return failed;
    } finally {
      activeSyncPromise = null;
    }
  })();

  return activeSyncPromise;
}

export function rescheduleAutoSync(): void {
  if (autoSyncTimer) {
    clearInterval(autoSyncTimer);
    autoSyncTimer = null;
  }

  const settings = getSettingsMap();
  const minsRaw = Number(settings.auto_sync_interval_minutes ?? 15);
  if (!Number.isFinite(minsRaw) || minsRaw <= 0) {
    return;
  }
  const mins = Math.max(5, Math.min(1440, Math.round(minsRaw)));
  autoSyncTimer = setInterval(() => {
    if (!isAlofoqConfigured()) return;
    void runAlofoqSync({ trigger: 'scheduled' });
  }, mins * 60 * 1000);
}

export function startAutoSyncScheduler(): void {
  rescheduleAutoSync();
}
