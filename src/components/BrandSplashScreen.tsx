import { useEffect, useRef, useState } from 'react';
import { LUXURY_BRAND_LOGO } from './LuxuryFallbackVisual';

interface BrandSplashScreenProps {
  logoUrl?: string;
  siteName: string;
  dataReady: boolean;
  onRevealStart: () => void;
  onComplete: () => void;
}

export function BrandSplashScreen({
  logoUrl,
  siteName,
  dataReady,
  onRevealStart,
  onComplete,
}: BrandSplashScreenProps) {
  const [progress, setProgress] = useState(0);
  const [exiting, setExiting] = useState(false);

  const dataReadyRef = useRef(dataReady);
  dataReadyRef.current = dataReady;

  const onRevealStartRef = useRef(onRevealStart);
  onRevealStartRef.current = onRevealStart;

  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const resolvedLogo = logoUrl?.trim() ? logoUrl : LUXURY_BRAND_LOGO;

  useEffect(() => {
    const search = typeof window !== 'undefined' ? window.location.search : '';
    const autoSkip = new URLSearchParams(search).get('autostart') === '1';
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (autoSkip || prefersReduced) {
      setProgress(100);
      setExiting(true);
      onRevealStartRef.current();
      const t = window.setTimeout(() => onCompleteRef.current(), 40);
      return () => window.clearTimeout(t);
    }

    let rafId = 0;
    const startTime = performance.now();
    const durationMs = 1350;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const ratio = Math.min(elapsed / durationMs, 1);
      const eased = 1 - Math.pow(1 - ratio, 3);
      const forceReady = elapsed >= 2400 || dataReadyRef.current;
      const maxCap = forceReady ? 100 : 90;
      const nextVal = Math.min(maxCap, Math.round(eased * 100));

      setProgress((prev) => (nextVal > prev ? nextVal : prev));

      if (nextVal < 100) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  useEffect(() => {
    if (!dataReady) return;
    const interval = window.setInterval(() => {
      setProgress((prev) => {
        if (prev >= 100) {
          window.clearInterval(interval);
          return 100;
        }
        return Math.min(100, prev + 4);
      });
    }, 32);
    return () => window.clearInterval(interval);
  }, [dataReady]);

  const reachedHundred = progress >= 100;

  useEffect(() => {
    if (!reachedHundred) return;

    const holdTimer = window.setTimeout(() => {
      setExiting(true);
      onRevealStartRef.current();
    }, 120);

    const doneTimer = window.setTimeout(() => {
      onCompleteRef.current();
    }, 650);

    return () => {
      window.clearTimeout(holdTimer);
      window.clearTimeout(doneTimer);
    };
  }, [reachedHundred]);

  const radius = 72;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (progress / 100) * circumference;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={`جارٍ تحميل ${siteName} ${progress}%`}
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#0B0B0D] px-6 transition-all duration-500 ease-out ${
        exiting ? 'pointer-events-none opacity-0 scale-[1.02]' : 'opacity-100 scale-100'
      }`}
    >
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            'radial-gradient(circle at 50% 44%, rgba(53, 16, 27, 0.34) 0%, rgba(11, 11, 13, 0) 64%)',
        }}
      />

      <div className="relative flex flex-col items-center">
        <div className="relative flex h-44 w-44 items-center justify-center">
          <svg
            className="absolute inset-0 h-full w-full -rotate-90"
            viewBox="0 0 168 168"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="idleb-luxury-ring" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#C5A46D" />
                <stop offset="55%" stopColor="#F3F1EF" />
                <stop offset="100%" stopColor="#571729" />
              </linearGradient>
            </defs>
            <circle
              cx="84"
              cy="84"
              r={radius}
              stroke="rgba(243, 241, 239, 0.07)"
              strokeWidth="2"
              fill="none"
            />
            <circle
              cx="84"
              cy="84"
              r={radius}
              stroke="url(#idleb-luxury-ring)"
              strokeWidth="2.5"
              strokeLinecap="round"
              fill="none"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
            />
          </svg>

          <div
            className="relative h-32 w-32 overflow-hidden rounded-3xl border border-[#C5A46D]/35 bg-[#141417] shadow-[0_24px_56px_-18px_rgba(0,0,0,0.9)] transition-transform duration-300"
            style={{
              transform: `scale(${0.94 + (progress / 100) * 0.06})`,
            }}
          >
            <img
              src={resolvedLogo}
              alt={siteName}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          </div>
        </div>

        <div className="mt-7 text-center">
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-[0.2em] text-[#F3F1EF]">
            {siteName}
          </h1>
          <p className="mt-2 text-xs text-[#9A989E]">
            منصة الشحن والخدمات الرقمية الفاخرة
          </p>
        </div>

        <div className="mt-8 w-56 sm:w-64 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#9A989E]">تهيئة المتجر</span>
            <span
              dir="ltr"
              className="font-mono-nums text-sm font-semibold text-[#C5A46D] tabular-nums"
            >
              {progress}%
            </span>
          </div>
          <div className="h-[2px] w-full overflow-hidden rounded-full bg-white/[0.08]">
            <div
              className="h-full rounded-full bg-gradient-to-l from-[#C5A46D] to-[#571729] transition-transform duration-100 ease-out origin-right"
              style={{
                transform: `scaleX(${progress / 100})`,
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
