import { useState } from 'react';
import { Gamepad2 } from 'lucide-react';

export const LUXURY_BRAND_LOGO = '/src/assets/images/logo_idleb_luxury_1796301664910.jpg';

interface SmartImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  fallbackTitle?: string;
  aspectClass?: string;
}

export function SmartImage({
  src,
  alt,
  className = 'w-full h-full object-cover',
  fallbackTitle,
  aspectClass = '',
}: SmartImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`relative flex flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-[#141417] via-[#0B0B0D] to-[#35101B]/65 ${aspectClass} ${className}`}
        aria-label={alt}
      >
        <div className="relative z-10 flex flex-col items-center gap-2.5 px-4 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#C5A46D]/30 bg-[#35101B]/45 text-[#C5A46D]">
            <Gamepad2 className="h-6 w-6" />
          </div>
          {fallbackTitle ? (
            <span className="text-xs font-medium tracking-wide text-[#F3F1EF]/80 line-clamp-1">
              {fallbackTitle}
            </span>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function BrandEmblem({ logoUrl, size = 38 }: { logoUrl?: string; size?: number }) {
  const [imgErr, setImgErr] = useState(false);
  const resolvedLogo = logoUrl?.trim() ? logoUrl : LUXURY_BRAND_LOGO;

  if (!imgErr) {
    return (
      <div
        style={{ width: size, height: size }}
        className="relative shrink-0 overflow-hidden rounded-xl border border-[#C5A46D]/35 bg-[#141417] shadow-[0_8px_20px_-10px_rgba(0,0,0,0.9)]"
      >
        <img
          src={resolvedLogo}
          alt="IDLEB GAMS"
          referrerPolicy="no-referrer"
          onError={() => setImgErr(true)}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="40" height="40" rx="11" fill="#141417" />
      <rect x="0.75" y="0.75" width="38.5" height="38.5" rx="10.25" stroke="#C5A46D" strokeOpacity="0.45" strokeWidth="1.5" />
      <path d="M20 7L27 12.5L24.5 16H15.5L13 12.5L20 7Z" fill="#571729" />
      <path
        d="M12.5 18H16V30.5H12.5V18ZM19.5 18H27.5V21.2H22.8V23.4H26.5V26.4H22.8V27.4H27.5V30.5H19.5V18Z"
        fill="#F3F1EF"
      />
    </svg>
  );
}
