import Link from "next/link";
import { ProhorMark } from "./ProhorMark";

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link
      href="/"
      prefetch={false}
      className="inline-flex min-w-0 max-w-full items-center gap-3 font-bold tracking-tight text-pro-text transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-pro-focus"
    >
      <ProhorMark size={compact ? 36 : 44} />

      <div className="flex min-w-0 flex-col">
        <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-1 leading-none">
          <span
            className={`font-extrabold tracking-tight text-pro-text ${
              compact ? "text-lg" : "text-xl"
            }`}
            style={{
              fontFamily:
                'var(--pro-font-display)',
            }}
          >
            PROHOR
          </span>
          <span
            lang="bn"
            className="text-xs font-normal text-pro-muted"
            style={{
              fontFamily:
                'var(--pro-font-body)',
            }}
          >
            প্রহর
          </span>
        </div>
        <span className="font-mono text-[0.5625rem] uppercase tracking-[0.2em] text-pro-muted mt-1 leading-none">
          Bangla AI Maternal Care
        </span>
      </div>
    </Link>
  );
}
