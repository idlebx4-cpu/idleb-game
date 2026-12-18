import { CheckCircle2, Clock, XCircle, Loader2, AlertTriangle } from 'lucide-react';

export function OrderStatusBadge({ status }: { status: string }) {
  switch (status) {
    case 'مكتمل':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>{status}</span>
        </span>
      );
    case 'تم تأكيد الدفع':
    case 'جارٍ تنفيذ الشحن':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
          <span>{status}</span>
        </span>
      );
    case 'بانتظار مراجعة الدفع':
    case 'بانتظار الدفع':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#F3F1EF]/90">
          <Clock className="h-3.5 w-3.5 shrink-0 text-[#C5A46D]" />
          <span>{status}</span>
        </span>
      );
    case 'مرفوض':
    case 'فشل الشحن':
    case 'ملغي':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-400">
          <XCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{status}</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9A989E]">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>{status}</span>
        </span>
      );
  }
}

export function PaymentStatusLabel({ status }: { status: string }) {
  const map: Record<string, { label: string; color: string }> = {
    awaiting_payment: { label: 'بانتظار الدفع', color: 'text-[#9A989E]' },
    pending_review: { label: 'قيد مراجعة الدفع', color: 'text-amber-300' },
    confirmed: { label: 'تم تأكيد الدفع', color: 'text-emerald-400' },
    rejected: { label: 'مرفوض', color: 'text-rose-400' },
  };
  const info = map[status] || { label: status, color: 'text-[#9A989E]' };
  return <span className={`text-xs font-medium ${info.color}`}>{info.label}</span>;
}
