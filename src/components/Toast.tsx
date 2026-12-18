import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

export function ToastContainer({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-16 lg:bottom-5 inset-x-0 z-50 mx-auto flex max-w-md flex-col gap-2 px-4"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          className={`pointer-events-auto flex items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-medium shadow-xl backdrop-blur-md ${
            t.type === 'success'
              ? 'border-emerald-500/35 bg-[#121916]/95 text-emerald-100'
              : t.type === 'error'
                ? 'border-rose-500/35 bg-[#1E1115]/95 text-rose-100'
                : 'border-[#C5A46D]/40 bg-[#141417]/95 text-[#F3F1EF]'
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            {t.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            ) : t.type === 'error' ? (
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
            ) : (
              <Info className="h-4 w-4 shrink-0 text-[#C5A46D]" />
            )}
            <span className="truncate">{t.message}</span>
          </span>
          <button
            type="button"
            onClick={() => onDismiss(t.id)}
            aria-label="إغلاق التنبيه"
            className="shrink-0 text-[#9A989E] hover:text-[#F3F1EF] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
