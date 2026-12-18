import { memo, useEffect, useMemo, useRef } from 'react';
import { Sparkles, ArrowUpLeft } from 'lucide-react';
import type { Announcement } from '../types';

interface AnnouncementMarqueeProps {
  announcements: Announcement[];
  enabled?: boolean;
  speed?: 'slow' | 'medium' | 'fast' | string;
  shimmerEnabled?: boolean;
  onSelectAnnouncement?: (announcement: Announcement) => void;
  previewMode?: boolean;
}

const ACCENT_STYLES: Record<
  Announcement['accent_style'],
  { dot: string; badge: string; divider: string }
> = {
  burgundy: {
    dot: 'bg-[#C5A46D]',
    badge: 'text-[#C5A46D] bg-[#35101B]/75 border-[#C5A46D]/35',
    divider: 'bg-white/15',
  },
  gold: {
    dot: 'bg-[#C5A46D]',
    badge: 'text-[#C5A46D] bg-[#C5A46D]/10 border-[#C5A46D]/35',
    divider: 'bg-[#C5A46D]/30',
  },
  emerald: {
    dot: 'bg-emerald-400',
    badge: 'text-emerald-200 bg-emerald-500/10 border-emerald-400/30',
    divider: 'bg-white/15',
  },
  obsidian: {
    dot: 'bg-[#F3F1EF]',
    badge: 'text-[#F3F1EF] bg-white/[0.07] border-white/15',
    divider: 'bg-white/15',
  },
};

const SPEED_PX_PER_SEC: Record<string, number> = {
  slow: 44,
  medium: 76,
  fast: 128,
};

export const AnnouncementMarquee = memo(function AnnouncementMarquee({
  announcements,
  enabled = true,
  speed = 'medium',
  shimmerEnabled = true,
  onSelectAnnouncement,
  previewMode = false,
}: AnnouncementMarqueeProps) {
  const activeAds = useMemo(
    () => announcements.filter((a) => previewMode || a.is_active === 1),
    [announcements, previewMode]
  );

  const trackRef = useRef<HTMLDivElement>(null);
  const firstHalfRef = useRef<HTMLDivElement>(null);
  const offsetRef = useRef(0);
  const halfWidthRef = useRef(0);
  const pausedRef = useRef(false);

  const singleHalf = useMemo(() => {
    if (activeAds.length === 0) return [];
    const repeatCount = Math.max(3, Math.ceil(8 / activeAds.length));
    const items: Announcement[] = [];
    for (let i = 0; i < repeatCount; i += 1) {
      items.push(...activeAds);
    }
    return items;
  }, [activeAds]);

  const activeKey = useMemo(
    () => activeAds.map((a) => `${a.id}:${a.title}:${a.badge_text}`).join('|'),
    [activeAds]
  );

  useEffect(() => {
    if (!enabled || activeAds.length === 0) return;
    const firstHalf = firstHalfRef.current;
    const track = trackRef.current;
    if (!firstHalf || !track) return;

    const measure = () => {
      const w = firstHalf.getBoundingClientRect().width;
      if (w > 0) {
        halfWidthRef.current = w;
        if (offsetRef.current >= w) {
          offsetRef.current %= w;
        }
      }
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(firstHalf);

    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(measure).catch(() => {});
    }

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion) {
      track.style.transform = 'translate3d(0, 0, 0)';
      return () => ro.disconnect();
    }

    const pxPerSec = SPEED_PX_PER_SEC[speed] || SPEED_PX_PER_SEC.medium;
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(now - lastTs, 48);
      lastTs = now;

      const halfWidth = halfWidthRef.current;
      if (!pausedRef.current && halfWidth > 0 && dt > 0) {
        let next = offsetRef.current + (pxPerSec * dt) / 1000;
        if (next >= halfWidth) {
          next -= halfWidth * Math.floor(next / halfWidth);
        }
        offsetRef.current = next;
        track.style.transform = `translate3d(${-next}px, 0, 0)`;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [enabled, speed, activeKey, activeAds.length]);

  if (!enabled || activeAds.length === 0) return null;

  const renderSequence = (seqKey: string, isClone = false) => (
    <div
      key={seqKey}
      ref={isClone ? undefined : firstHalfRef}
      aria-hidden={isClone || undefined}
      className="flex shrink-0 items-center"
    >
      {singleHalf.map((ad, idx) => {
        const accent = ACCENT_STYLES[ad.accent_style] || ACCENT_STYLES.burgundy;
        const safeUrl =
          ad.link_type === 'url' && /^(https?:\/\/|\/)/i.test((ad.link_value || '').trim())
            ? ad.link_value.trim()
            : '';
        const isUrlLink = Boolean(safeUrl);
        const isActionLink =
          !isUrlLink &&
          ad.link_type &&
          ad.link_type !== 'none' &&
          Boolean(onSelectAnnouncement);
        const isInteractive = isUrlLink || isActionLink;

        const content = (
          <span dir="rtl" className="inline-flex items-center gap-2.5 px-4 sm:px-6 whitespace-nowrap">
            <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${accent.dot}`} />
            {ad.badge_text ? (
              <span
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold tracking-wide ${accent.badge}`}
              >
                <Sparkles className="h-2.5 w-2.5 shrink-0" />
                <span>{ad.badge_text}</span>
              </span>
            ) : null}
            <span className="text-xs sm:text-[13px] font-medium text-[#F3F1EF] tracking-tight">
              {ad.title}
            </span>
            {isInteractive ? (
              <ArrowUpLeft className="h-3.5 w-3.5 text-[#C5A46D] shrink-0 opacity-85" />
            ) : null}
          </span>
        );

        return (
          <div key={`${seqKey}-${ad.id}-${idx}`} className="inline-flex items-center shrink-0">
            {isUrlLink ? (
              <a
                href={safeUrl}
                tabIndex={isClone ? -1 : undefined}
                target={safeUrl.startsWith('/') ? undefined : '_blank'}
                rel={safeUrl.startsWith('/') ? undefined : 'noopener noreferrer'}
                className="inline-flex min-h-[34px] items-center hover:opacity-85 transition-opacity focus:outline-none"
              >
                {content}
              </a>
            ) : isActionLink ? (
              <button
                type="button"
                tabIndex={isClone ? -1 : undefined}
                onClick={() => onSelectAnnouncement?.(ad)}
                className="inline-flex min-h-[34px] items-center hover:opacity-85 transition-opacity cursor-pointer focus:outline-none"
              >
                {content}
              </button>
            ) : (
              <div className="inline-flex min-h-[34px] items-center">{content}</div>
            )}
            <span className={`h-3 w-px shrink-0 ${accent.divider}`} aria-hidden="true" />
          </div>
        );
      })}
    </div>
  );

  return (
    <div
      dir="ltr"
      role="region"
      aria-label="شريط الإعلانات والعروض"
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') pausedRef.current = true;
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') pausedRef.current = false;
      }}
      style={{ contain: 'layout style paint', transform: 'translateZ(0)' }}
      className="ad-marquee-root relative w-full overflow-hidden border-b border-white/[0.07] bg-gradient-to-r from-[#0B0B0D] via-[#171115] to-[#0B0B0D] select-none"
    >
      {/* Subtle champagne gold hairline + soft sweep */}
      {shimmerEnabled ? (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#C5A46D]/35 to-transparent"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-[#C5A46D]/25 to-transparent"
          />
          <div
            aria-hidden="true"
            style={{
              background:
                'linear-gradient(90deg, rgba(197,164,109,0) 0%, rgba(197,164,109,0.08) 50%, rgba(197,164,109,0) 100%)',
              backfaceVisibility: 'hidden',
            }}
            className="ad-bar-beam pointer-events-none absolute inset-y-0 left-0 w-[44%]"
          />
        </>
      ) : null}

      {/* Edge gradient fade */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 z-10 w-8 sm:w-16 bg-gradient-to-r from-[#0B0B0D] to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 z-10 w-8 sm:w-16 bg-gradient-to-l from-[#0B0B0D] to-transparent"
      />

      {/* Continuous pixel-exact GPU-composited track */}
      <div
        ref={trackRef}
        style={{ backfaceVisibility: 'hidden', willChange: 'transform' }}
        className="relative z-[5] flex h-7 sm:h-8 w-max items-center"
      >
        {renderSequence('a', false)}
        {renderSequence('b', true)}
      </div>
    </div>
  );
});
