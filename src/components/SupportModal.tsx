import { Clock, Headphones, Mail, MessageCircle, Phone, ShieldCheck, X } from 'lucide-react';
import type { StoreSettings } from '../types';

interface SupportModalProps {
  settings: StoreSettings;
  onClose: () => void;
}

export function SupportModal({ settings, onClose }: SupportModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 sm:p-4 backdrop-blur-md">
      <div className="animate-sheet-up relative w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border border-white/[0.09] bg-[#141417] p-6 shadow-2xl space-y-5">
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#C5A46D]/35 bg-[#35101B]/60 text-[#C5A46D]">
              <Headphones className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#F3F1EF]">مركز الدعم الفني</h2>
              <p className="text-xs text-[#9A989E]">فريق خدمة عملاء {settings.site_name}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.08] text-[#9A989E] hover:text-[#F3F1EF]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 text-sm">
          <div className="rounded-2xl border border-white/[0.07] bg-[#0B0B0D] p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Mail className="h-4 w-4 text-[#C5A46D]" />
              <div>
                <p className="text-xs text-[#9A989E]">البريد الإلكتروني الرسمي</p>
                <p dir="ltr" className="font-mono-nums text-xs sm:text-sm font-semibold text-[#F3F1EF]">
                  {settings.contact_email || 'support@idlebgams.com'}
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-white/[0.07] bg-[#0B0B0D] p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Phone className="h-4 w-4 text-[#C5A46D]" />
              <div>
                <p className="text-xs text-[#9A989E]">رقم التواصل المباشر</p>
                <p dir="ltr" className="font-mono-nums text-xs sm:text-sm font-semibold text-[#F3F1EF]">
                  {settings.contact_phone || '+963 900 000 000'}
                </p>
              </div>
            </div>
          </div>

          {settings.instagram_handle ? (
            <div className="rounded-2xl border border-white/[0.07] bg-[#0B0B0D] p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <MessageCircle className="h-4 w-4 text-[#C5A46D]" />
                <div>
                  <p className="text-xs text-[#9A989E]">إنستغرام</p>
                  <p dir="ltr" className="font-mono-nums text-xs sm:text-sm font-semibold text-[#F3F1EF]">
                    {settings.instagram_handle}
                  </p>
                </div>
              </div>
            </div>
          ) : null}
        </div>

        <div className="rounded-2xl border border-[#C5A46D]/20 bg-[#35101B]/25 p-4 space-y-2 text-xs text-[#9A989E]">
          <p className="flex items-center gap-2 font-semibold text-[#F3F1EF]">
            <Clock className="h-4 w-4 text-[#C5A46D]" />
            <span>ساعات العمل والمراجعة</span>
          </p>
          <p>
            يعمل الشحن عبر المحفظة بشكل آلي على مدار 24 ساعة، وتُراجع إيصالات شام كاش يومياً بأولوية قصوى. يرجى إرفاق رقم الطلب عند التواصل.
          </p>
        </div>

        <div className="flex items-center justify-between gap-3 pt-1">
          <span className="inline-flex items-center gap-1.5 text-[11px] text-[#9A989E]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#C5A46D]" />
            <span>قنوات رسمية موثقة</span>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl luxury-burgundy px-5 py-2.5 text-xs font-semibold text-[#F3F1EF]"
          >
            حسناً
          </button>
        </div>
      </div>
    </div>
  );
}
