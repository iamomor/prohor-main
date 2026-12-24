import Link from "next/link";
import { ProhorMark } from "@/components/ui/ProhorMark";
import { ThemeBrandLockup } from "@/components/ui/ThemeBrandLockup";
import { useHome } from "./HomeContext";
import { copy } from "./home-content";

export function ProhorSymbol({ className = "" }: { className?: string }) {
  return <ProhorMark className={className} />;
}

export function HomeBrand({ useThemeLogo = false }: { useThemeLogo?: boolean }) {
  const { t } = useHome();
  return (
    <Link
      className={`home-brand${useThemeLogo ? " home-brand-lockup-link" : ""}`}
      href="/"
      aria-label={useThemeLogo ? t(copy("PROHOR — Home", "প্রহর — প্রথম পাতা")) : undefined}
    >
      {useThemeLogo ? (
        <ThemeBrandLockup />
      ) : (
        <>
          <ProhorSymbol />
          <span lang="en">PROHOR</span>
          <span className="home-brand-divider" aria-hidden="true">|</span>
          <span className="home-brand-bangla" lang="bn">প্রহর</span>
          <span className="sr-only">{t(copy("Home", "প্রথম পাতা"))}</span>
        </>
      )}
    </Link>
  );
}
