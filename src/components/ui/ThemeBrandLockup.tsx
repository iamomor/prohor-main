import Image from "next/image";
import { BRAND_LOGOS } from "@/lib/brand-logos";

/** Theme-aware PROHOR gold-dot SVG lockup; active SVG is selected via html[data-theme]. */
export function ThemeBrandLockup({ className = "" }: { className?: string }) {
  return (
    <span
      className={`pro-brand-lockup${className ? ` ${className}` : ""}`}
      aria-hidden="true"
    >
      {BRAND_LOGOS.map(({ theme, src, width, height }) => (
        <Image
          key={theme}
          src={src}
          alt=""
          width={width}
          height={height}
          unoptimized
          data-brand-theme={theme}
        />
      ))}
    </span>
  );
}
