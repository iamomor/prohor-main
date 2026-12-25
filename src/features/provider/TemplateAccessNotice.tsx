"use client";

import { AppButton } from "@/components/ui/AppButton";
import { AppCard } from "@/components/ui/AppCard";
import { useLanguage } from "@/i18n/use-language";

export function TemplateAccessNotice() {
  const { t } = useLanguage();
  return <AppCard className="grid gap-3">
    <h1 className="text-xl font-semibold">{t({ en: "Administrative templates", bn: "প্রশাসনিক ছক" })}</h1>
    <p>{t({ en: "An approved doctor account is required for this library.", bn: "এই ছকের তালিকার জন্য অনুমোদিত চিকিৎসকের অ্যাকাউন্ট প্রয়োজন।" })}</p>
    <AppButton variant="secondary" className="justify-self-start" href="/account">{t({ en: "Open account", bn: "অ্যাকাউন্ট খুলুন" })}</AppButton>
  </AppCard>;
}

export function TemplateLibraryLink() {
  const { t } = useLanguage();
  return <AppButton href="/provider/templates" variant="secondary" className="justify-self-start">
    {t({ en: "Open administrative templates", bn: "প্রশাসনিক ছক খুলুন" })}
  </AppButton>;
}
