"use client";
import { useLanguage } from "@/i18n/use-language";

/**
 * tel: call action for surfaces where a phone number is already known and
 * shared with the viewer (coordinator wires it where that is true — never
 * reveal a number through this component that the viewer may not see).
 * Disclosure copy is part of the component so no call site can omit it:
 * PROHOR only opens the phone dialer; it does not place or record the call.
 */
export function CallPhoneLink({
  phoneE164,
  label,
  className = "pro-btn pro-btn-secondary",
}: {
  phoneE164: string;
  /** Visible label; defaults to "Call <number>" in the current language. */
  label?: string;
  className?: string;
}) {
  const { language } = useLanguage();
  const t = (en: string, bn: string) => (language === "bn" ? bn : en);
  if (!/^\+[1-9][0-9]{7,14}$/.test(phoneE164)) return null;
  return (
    <span className="grid gap-1">
      <a href={`tel:${phoneE164}`} className={className}>
        {label ?? t(`Call ${phoneE164}`, `${phoneE164} নম্বরে কল করুন`)}
      </a>
      <span className="text-pro-muted">
        {t(
          "This opens your phone dialer. PROHOR does not place the call, and your number may be shown to the person you call.",
          "এটি আপনার ফোনের ডায়ালার খুলবে। প্রহর কলটি করে না, এবং যাকে কল করবেন তিনি আপনার নম্বর দেখতে পারেন।",
        )}
      </span>
    </span>
  );
}
