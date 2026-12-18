import { useEffect, useState, type FormEvent } from 'react';
import {
  Plus,
  Edit3,
  Trash2,
  Eye,
  EyeOff,
  ArrowUp,
  ArrowDown,
  Copy,
  Sparkles,
  Save,
  RefreshCw,
  Megaphone,
  Check,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { Announcement, Category, StoreSettings } from '../types';
import { AnnouncementMarquee } from './AnnouncementMarquee';

interface AdminAnnouncementsPanelProps {
  settings: StoreSettings;
  categories: Category[];
  onRefreshStore: () => Promise<void>;
  showToast: (type: 'ok' | 'err', text: string) => void;
}

interface AdFormState {
  id: number | null;
  title: string;
  badge_text: string;
  link_type: Announcement['link_type'];
  link_value: string;
  accent_style: Announcement['accent_style'];
  sort_order: number;
  is_active: boolean;
}

const EMPTY_FORM: AdFormState = {
  id: null,
  title: '',
  badge_text: '',
  link_type: 'none',
  link_value: '',
  accent_style: 'burgundy',
  sort_order: 10,
  is_active: true,
};

const ACCENT_OPTIONS: Array<{
  value: Announcement['accent_style'];
  label: string;
  swatch: string;
}> = [
  { value: 'burgundy', label: 'عنابي فاخر', swatch: 'bg-[#571729]' },
  { value: 'gold', label: 'ذهبي لامع', swatch: 'bg-amber-400' },
  { value: 'emerald', label: 'زمردي', swatch: 'bg-emerald-400' },
  { value: 'obsidian', label: 'لؤلؤي ناصع', swatch: 'bg-[#F3F1EF]' },
];

const LINK_TYPE_LABELS: Record<Announcement['link_type'], string> = {
  none: 'نص تعريفي فقط (بدون رابط)',
  category: 'توجيه إلى قسم بالمتجر',
  wallet: 'فتح صفحة المحفظة والشحن',
  orders: 'فتح صفحة طلباتي',
  url: 'رابط خارجي أو مسار داخلي',
};

export function AdminAnnouncementsPanel({
  settings,
  categories,
  onRefreshStore,
  showToast,
}: AdminAnnouncementsPanelProps) {
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingAd, setSavingAd] = useState(false);

  const [barEnabled, setBarEnabled] = useState(settings.ad_bar_enabled !== 'false');
  const [barSpeed, setBarSpeed] = useState<'slow' | 'medium' | 'fast'>(
    (settings.ad_bar_speed as 'slow' | 'medium' | 'fast') || 'medium'
  );
  const [barShimmer, setBarShimmer] = useState(settings.ad_bar_shimmer !== 'false');

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<AdFormState>(EMPTY_FORM);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  useEffect(() => {
    setBarEnabled(settings.ad_bar_enabled !== 'false');
    setBarSpeed((settings.ad_bar_speed as 'slow' | 'medium' | 'fast') || 'medium');
    setBarShimmer(settings.ad_bar_shimmer !== 'false');
  }, [settings.ad_bar_enabled, settings.ad_bar_speed, settings.ad_bar_shimmer]);

  async function loadAnnouncements() {
    setLoading(true);
    try {
      const res = await apiFetch<{ announcements: Announcement[] }>('/api/admin/announcements');
      setAnnouncements(res.announcements || []);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'تعذر جلب الإعلانات');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAnnouncements();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSaveBarSettings(next?: {
    enabled?: boolean;
    speed?: 'slow' | 'medium' | 'fast';
    shimmer?: boolean;
  }) {
    const enabledVal = next?.enabled ?? barEnabled;
    const speedVal = next?.speed ?? barSpeed;
    const shimmerVal = next?.shimmer ?? barShimmer;

    setSavingSettings(true);
    try {
      await apiFetch('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          settings: {
            ad_bar_enabled: enabledVal ? 'true' : 'false',
            ad_bar_speed: speedVal,
            ad_bar_shimmer: shimmerVal ? 'true' : 'false',
          },
        }),
      });
      await onRefreshStore();
      showToast('ok', 'تم تحديث إعدادات شريط الإعلانات');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'تعذر حفظ الإعدادات');
    } finally {
      setSavingSettings(false);
    }
  }

  function openCreateForm() {
    const maxSort = announcements.reduce((acc, a) => Math.max(acc, a.sort_order || 0), 0);
    setForm({
      ...EMPTY_FORM,
      sort_order: maxSort + 1,
    });
    setFormOpen(true);
  }

  function openEditForm(ad: Announcement) {
    setForm({
      id: ad.id,
      title: ad.title,
      badge_text: ad.badge_text || '',
      link_type: ad.link_type || 'none',
      link_value: ad.link_value || '',
      accent_style: ad.accent_style || 'burgundy',
      sort_order: ad.sort_order ?? 0,
      is_active: ad.is_active === 1,
    });
    setFormOpen(true);
  }

  async function handleSubmitAd(e: FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) {
      showToast('err', 'يرجى كتابة نص الإعلان');
      return;
    }

    setSavingAd(true);
    try {
      const payload = {
        title: form.title.trim(),
        badge_text: form.badge_text.trim(),
        link_type: form.link_type,
        link_value:
          form.link_type === 'category' || form.link_type === 'url' ? form.link_value.trim() : '',
        accent_style: form.accent_style,
        sort_order: Number(form.sort_order || 0),
        is_active: form.is_active,
      };

      if (form.id) {
        await apiFetch(`/api/admin/announcements/${form.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showToast('ok', 'تم تحديث الإعلان');
      } else {
        await apiFetch('/api/admin/announcements', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('ok', 'تمت إضافة الإعلان إلى الشريط');
      }
      setFormOpen(false);
      await loadAnnouncements();
      await onRefreshStore();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'تعذر حفظ الإعلان');
    } finally {
      setSavingAd(false);
    }
  }

  async function handleToggleActive(ad: Announcement) {
    try {
      await apiFetch(`/api/admin/announcements/${ad.id}`, {
        method: 'PUT',
        body: JSON.stringify({ is_active: ad.is_active !== 1 }),
      });
      await loadAnnouncements();
      await onRefreshStore();
      showToast('ok', ad.is_active === 1 ? 'تم إخفاء الإعلان' : 'تم تفعيل الإعلان');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'تعذر تغيير الحالة');
    }
  }

  async function handleMove(index: number, direction: -1 | 1) {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= announcements.length) return;
    const current = announcements[index];
    const swapWith = announcements[targetIndex];
    const currentOrder = current.sort_order === swapWith.sort_order ? index : current.sort_order;
    const swapOrder = current.sort_order === swapWith.sort_order ? targetIndex : swapWith.sort_order;

    try {
      await Promise.all([
        apiFetch(`/api/admin/announcements/${current.id}`, {
          method: 'PUT',
          body: JSON.stringify({ sort_order: swapOrder }),
        }),
        apiFetch(`/api/admin/announcements/${swapWith.id}`, {
          method: 'PUT',
          body: JSON.stringify({ sort_order: currentOrder }),
        }),
      ]);
      await loadAnnouncements();
      await onRefreshStore();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'تعذر إعادة الترتيب');
    }
  }

  async function handleDuplicate(ad: Announcement) {
    try {
      await apiFetch('/api/admin/announcements', {
        method: 'POST',
        body: JSON.stringify({
          title: `${ad.title} (نسخة)`,
          badge_text: ad.badge_text,
          link_type: ad.link_type,
          link_value: ad.link_value,
          accent_style: ad.accent_style,
          sort_order: (ad.sort_order || 0) + 1,
          is_active: ad.is_active === 1,
        }),
      });
      await loadAnnouncements();
      await onRefreshStore();
      showToast('ok', 'تم نسخ الإعلان');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'تعذر نسخ الإعلان');
    }
  }

  async function handleDelete(id: number) {
    try {
      await apiFetch(`/api/admin/announcements/${id}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      await loadAnnouncements();
      await onRefreshStore();
      showToast('ok', 'تم حذف الإعلان');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'تعذر حذف الإعلان');
    }
  }

  const activeCount = announcements.filter((a) => a.is_active === 1).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#F3F1EF] flex items-center gap-2">
            <Megaphone className="h-5 w-5 text-[#C5A46D]" />
            <span>إدارة شريط الإعلانات العلوي</span>
          </h2>
          <p className="mt-1 text-xs text-[#9A989E]">
            تحكم كامل بالإعلانات المتحركة أعلى المتجر، سرعة العرض، الإضاءة المتدرجة، والروابط التفاعلية.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadAnnouncements}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/15 bg-[#141417] px-3.5 py-2 text-xs font-medium text-[#F3F1EF] hover:border-[#C5A46D] cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </button>
          <button
            type="button"
            onClick={openCreateForm}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl burgundy-gradient px-4 py-2 text-xs font-semibold text-[#F3F1EF] hover:opacity-95 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>إضافة إعلان جديد</span>
          </button>
        </div>
      </div>

      {/* Live Preview */}
      <div className="surface-card overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 text-xs">
          <div className="flex items-center gap-2 font-semibold text-[#F3F1EF]">
            <Sparkles className="h-3.5 w-3.5 text-[#C5A46D]" />
            <span>معاينة مباشرة للشريط (الإعلانات المفعّلة: {activeCount})</span>
          </div>
          <span className="text-[11px] text-[#9A989E]">
            {barEnabled ? 'ظاهر للزوار الآن' : 'مخفي حالياً عن المتجر'}
          </span>
        </div>
        <div className="bg-[#060506] py-3">
          {announcements.some((a) => a.is_active === 1) ? (
            <AnnouncementMarquee
              announcements={announcements.filter((a) => a.is_active === 1)}
              enabled={true}
              speed={barSpeed}
              shimmerEnabled={barShimmer}
            />
          ) : (
            <div className="py-2 text-center text-xs text-[#9A989E]">
              لا توجد إعلانات مفعّلة حالياً للمعاينة. فعّل إعلاناً أو أضف إعلاناً جديداً.
            </div>
          )}
        </div>
      </div>

      {/* Ticker Behavior Settings */}
      <div className="surface-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#F3F1EF]">إعدادات الحركة والإضاءة</h3>
          <button
            type="button"
            disabled={savingSettings}
            onClick={() => handleSaveBarSettings()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl burgundy-gradient px-4 py-2 text-xs font-semibold text-[#F3F1EF] disabled:opacity-60 cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{savingSettings ? 'جاري الحفظ...' : 'حفظ إعدادات الشريط'}</span>
          </button>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <label className="flex items-center justify-between rounded-xl border border-white/10 bg-[#0A090A] px-4 py-3 cursor-pointer">
            <div>
              <div className="text-xs font-semibold text-[#F3F1EF]">تفعيل الشريط العلوي</div>
              <div className="text-[11px] text-[#9A989E]">إظهار أو إخفاء الشريط بالكامل</div>
            </div>
            <input
              type="checkbox"
              checked={barEnabled}
              onChange={(e) => {
                const val = e.target.checked;
                setBarEnabled(val);
                handleSaveBarSettings({ enabled: val });
              }}
              className="h-4 w-4 accent-[#C5A46D]"
            />
          </label>

          <label className="flex items-center justify-between rounded-xl border border-white/10 bg-[#0A090A] px-4 py-3 cursor-pointer">
            <div>
              <div className="text-xs font-semibold text-[#F3F1EF]">الإضاءة المتدرجة المتحركة</div>
              <div className="text-[11px] text-[#9A989E]">موجة ضوء تتنور عبر عرض الشاشة</div>
            </div>
            <input
              type="checkbox"
              checked={barShimmer}
              onChange={(e) => {
                const val = e.target.checked;
                setBarShimmer(val);
                handleSaveBarSettings({ shimmer: val });
              }}
              className="h-4 w-4 accent-[#C5A46D]"
            />
          </label>

          <div className="rounded-xl border border-white/10 bg-[#0A090A] px-4 py-2.5">
            <div className="mb-1.5 text-xs font-semibold text-[#F3F1EF]">سرعة تمرير الإعلانات</div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'slow', label: 'بطيئة' },
                  { id: 'medium', label: 'متوسطة' },
                  { id: 'fast', label: 'سريعة' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setBarSpeed(opt.id);
                    handleSaveBarSettings({ speed: opt.id });
                  }}
                  className={`rounded-lg py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                    barSpeed === opt.id
                      ? 'bg-[#571729] text-[#F3F1EF] border border-[#C5A46D]'
                      : 'bg-[#141213] text-[#9A989E] border border-white/5 hover:text-[#F3F1EF]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Create / Edit Modal or Inline Form */}
      {formOpen ? (
        <form
          onSubmit={handleSubmitAd}
          className="surface-card rounded-2xl border border-[#C5A46D]/50 p-5 space-y-4 animate-sheet-up"
        >
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <h3 className="text-sm font-bold text-[#F3F1EF]">
              {form.id ? 'تعديل الإعلان' : 'إضافة إعلان جديد للشريط'}
            </h3>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-[#9A989E] hover:text-[#F3F1EF] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="md:col-span-2">
              <label className="mb-1.5 block text-xs font-medium text-[#9A989E]">
                نص الإعلان الظاهر في الشريط *
              </label>
              <input
                type="text"
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="مثال: خصم 10% على شحن شدات ببجي موبايل لفترة محدودة!"
                className="w-full rounded-xl border border-white/15 bg-[#0B0B0D] px-3.5 py-2.5 text-sm text-[#F3F1EF] focus:border-[#C5A46D] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#9A989E]">
                وسم مميز قبل النص (اختياري)
              </label>
              <input
                type="text"
                value={form.badge_text}
                onChange={(e) => setForm({ ...form, badge_text: e.target.value })}
                placeholder="مثال: عرض خاص · جديد · شحن فوري"
                className="w-full rounded-xl border border-white/15 bg-[#0B0B0D] px-3.5 py-2.5 text-sm text-[#F3F1EF] focus:border-[#C5A46D] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#9A989E]">
                لون وتمييز الإعلان
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {ACCENT_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setForm({ ...form, accent_style: opt.value })}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-[11px] font-medium cursor-pointer ${
                      form.accent_style === opt.value
                        ? 'border-[#C5A46D] bg-[#35101B]/40 text-[#F3F1EF]'
                        : 'border-white/10 bg-[#0B0B0D] text-[#9A989E]'
                    }`}
                  >
                    <span className={`h-2 w-2 rounded-full ${opt.swatch}`} />
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#9A989E]">
                التفاعل عند النقر على الإعلان
              </label>
              <select
                value={form.link_type}
                onChange={(e) =>
                  setForm({
                    ...form,
                    link_type: e.target.value as Announcement['link_type'],
                    link_value: '',
                  })
                }
                className="w-full rounded-xl border border-white/15 bg-[#0B0B0D] px-3.5 py-2.5 text-sm text-[#F3F1EF] focus:border-[#C5A46D] focus:outline-none"
              >
                {Object.entries(LINK_TYPE_LABELS).map(([val, label]) => (
                  <option key={val} value={val}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            {form.link_type === 'category' ? (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#9A989E]">
                  اختر القسم المستهدف
                </label>
                <select
                  value={form.link_value}
                  onChange={(e) => setForm({ ...form, link_value: e.target.value })}
                  className="w-full rounded-xl border border-white/15 bg-[#0B0B0D] px-3.5 py-2.5 text-sm text-[#F3F1EF] focus:border-[#C5A46D] focus:outline-none"
                >
                  <option value="">كل المنتجات</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.name}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : form.link_type === 'url' ? (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#9A989E]">
                  الرابط (https:// أو مسار يبدأ بـ /)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={form.link_value}
                  onChange={(e) => setForm({ ...form, link_value: e.target.value })}
                  placeholder="https://example.com"
                  className="w-full rounded-xl border border-white/15 bg-[#0B0B0D] px-3.5 py-2.5 text-sm text-[#F3F1EF] focus:border-[#C5A46D] focus:outline-none"
                />
              </div>
            ) : (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#9A989E]">
                  ترتيب الظهور (الأصغر يظهر أولاً)
                </label>
                <input
                  type="number"
                  value={form.sort_order}
                  onChange={(e) => setForm({ ...form, sort_order: Number(e.target.value) })}
                  className="w-full rounded-xl border border-white/15 bg-[#0B0B0D] px-3.5 py-2.5 text-sm font-mono-nums text-[#F3F1EF] focus:border-[#C5A46D] focus:outline-none"
                />
              </div>
            )}

            <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-2">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#F3F1EF] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                  className="h-4 w-4 accent-[#C5A46D]"
                />
                <span>تفعيل الإعلان مباشرة في الشريط</span>
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="min-h-[42px] rounded-xl border border-white/15 px-4 py-2 text-xs font-medium text-[#9A989E] hover:text-[#F3F1EF] cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={savingAd}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl burgundy-gradient px-5 py-2 text-xs font-semibold text-[#F3F1EF] disabled:opacity-60 cursor-pointer"
                >
                  <Check className="h-4 w-4" />
                  <span>{savingAd ? 'جاري الحفظ...' : form.id ? 'حفظ التعديلات' : 'نشر الإعلان'}</span>
                </button>
              </div>
            </div>
          </div>
        </form>
      ) : null}

      {/* Announcements List */}
      <div className="surface-card overflow-hidden rounded-2xl">
        <div className="border-b border-white/10 px-5 py-3.5 flex items-center justify-between">
          <span className="text-sm font-bold text-[#F3F1EF]">
            قائمة الإعلانات ({announcements.length})
          </span>
          <span className="text-[11px] text-[#9A989E]">
            تظهر الإعلانات بالتسلسل واحداً تلو الآخر حسب الترتيب
          </span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-[#9A989E]">جاري تحميل الإعلانات...</div>
        ) : announcements.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm text-[#9A989E]">لا توجد إعلانات مضافة بعد.</p>
            <button
              type="button"
              onClick={openCreateForm}
              className="inline-flex items-center gap-1.5 rounded-xl burgundy-gradient px-4 py-2 text-xs font-semibold text-[#F3F1EF] cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>إنشاء أول إعلان</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {announcements.map((ad, idx) => {
              const accentSwatch =
                ACCENT_OPTIONS.find((o) => o.value === ad.accent_style)?.swatch || 'bg-[#571729]';

              return (
                <div
                  key={ad.id}
                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-5 py-4 transition-colors ${
                    ad.is_active === 1 ? 'bg-transparent' : 'bg-white/[0.015] opacity-65'
                  }`}
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-nums text-[11px] text-[#9A989E]">#{idx + 1}</span>
                      <span className={`h-2 w-2 rounded-full ${accentSwatch}`} />
                      {ad.badge_text ? (
                        <span className="rounded-md border border-[#C5A46D]/45 bg-[#35101B]/40 px-2 py-0.5 text-[10px] font-bold text-[#F3F1EF]">
                          {ad.badge_text}
                        </span>
                      ) : null}
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                          ad.is_active === 1
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-white/10 text-[#9A989E]'
                        }`}
                      >
                        {ad.is_active === 1 ? 'مفعل' : 'مخفي'}
                      </span>
                    </div>

                    <p className="text-sm font-medium text-[#F3F1EF] break-words">{ad.title}</p>

                    <div className="text-[11px] text-[#9A989E]">
                      الإجراء: {LINK_TYPE_LABELS[ad.link_type] || ad.link_type}
                      {ad.link_value ? ` — (${ad.link_value})` : ''}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMove(idx, -1)}
                      title="تحريك للأعلى"
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#141417] text-[#9A989E] hover:text-[#F3F1EF] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === announcements.length - 1}
                      onClick={() => handleMove(idx, 1)}
                      title="تحريك للأسفل"
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#141417] text-[#9A989E] hover:text-[#F3F1EF] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleActive(ad)}
                      title={ad.is_active === 1 ? 'إخفاء من الشريط' : 'تفعيل في الشريط'}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#141417] text-[#F3F1EF] hover:border-[#C5A46D] cursor-pointer"
                    >
                      {ad.is_active === 1 ? (
                        <Eye className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <EyeOff className="h-3.5 w-3.5 text-[#9A989E]" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicate(ad)}
                      title="نسخ الإعلان"
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#141417] text-[#9A989E] hover:text-[#F3F1EF] cursor-pointer"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditForm(ad)}
                      title="تعديل"
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#141417] text-[#F3F1EF] hover:border-[#C5A46D] cursor-pointer"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>

                    {confirmDeleteId === ad.id ? (
                      <div className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2 py-1">
                        <button
                          type="button"
                          onClick={() => handleDelete(ad.id)}
                          className="text-[11px] font-semibold text-rose-300 hover:text-rose-200 cursor-pointer"
                        >
                          تأكيد الحذف
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="text-[11px] text-[#9A989E] hover:text-[#F3F1EF] cursor-pointer"
                        >
                          إلغاء
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(ad.id)}
                        title="حذف"
                        className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#141417] text-rose-400 hover:border-rose-500/50 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
