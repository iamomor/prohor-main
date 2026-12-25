"use client";

import { useCallback, useEffect, useId, useRef, useState, type MouseEvent } from "react";
import { AppButton } from "@/components/ui/AppButton";
import { AppDialog } from "@/components/ui/AppDialog";
import { Button } from "@/components/ui/button";
import { demoPlan, membershipAccountPath, pricingPlans, type PricingAudience, type PricingPlan } from "@/lib/membership/catalog";
import type { MembershipSummary } from "@/lib/membership/entitlements";
import { commercialTerms } from "@/lib/membership/presentation";
import { MembershipDetails } from "./MembershipDetails";
import { CareBenefits } from "./CareBenefits";

type Locale = "en" | "bn";
type Session = { account: string; membership: MembershipSummary };
type Result = { data: Session } | { code: string };

async function membershipRequest(init: RequestInit, audience: PricingAudience): Promise<Result> {
  try {
    const timeout = AbortSignal.timeout(20_000);
    const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
    const response = await fetch(`/api/membership?audience=${audience}`, { ...init, signal, cache: "no-store" });
    const body = await response.json();
    return response.ok ? { data: body as Session } : { code: body.code ?? "unavailable" };
  } catch {
    return { code: "unavailable" };
  }
}

export function MembershipControls({ account, audience, initialPlan, locale, inPreview = false }: {
  account?: string;
  audience: PricingAudience;
  initialPlan?: PricingPlan;
  locale: Locale;
  inPreview?: boolean;
}) {
  const [result, setResult] = useState<Result | null>(null);
  const [planId, setPlanId] = useState(initialPlan?.id ?? "");
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [confirmTarget, setConfirmTarget] = useState<HTMLButtonElement | null>(null);
  const dialogTitle = useId();
  const statusRef = useRef<HTMLDivElement>(null);
  const writeLock = useRef(false);
  const refreshAfterWrite = useRef(false);
  const knownAccount = useRef(account);
  const readAbort = useRef<AbortController>(null);
  const t = (en: string, bn: string) => locale === "bn" ? bn : en;

  const load = useCallback(() => {
    if (writeLock.current) return;
    readAbort.current?.abort();
    const controller = new AbortController();
    readAbort.current = controller;
    void membershipRequest({ signal: controller.signal }, audience).then(value => {
      if (!controller.signal.aborted) {
        setNotice("");
        if ("data" in value && knownAccount.current && value.data.account !== knownAccount.current) {
          setResult({ code: "account_changed" });
        } else {
          if ("data" in value) knownAccount.current = value.data.account;
          setResult(value);
        }
      }
    });
  }, [audience]);

  useEffect(() => {
    load();
    function revalidate() {
      if (writeLock.current) {
        refreshAfterWrite.current = true;
        return;
      }
      setResult(null);
      setConfirmTarget(null);
      load();
    }
    function onVisibility() {
      if (document.visibilityState === "visible") revalidate();
    }
    window.addEventListener("focus", revalidate);
    window.addEventListener("pageshow", revalidate);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      readAbort.current?.abort();
      window.removeEventListener("focus", revalidate);
      window.removeEventListener("pageshow", revalidate);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [load]);

  const membership = result && "data" in result ? result.data.membership : null;
  const expiryDelay = membership?.expiresInMs;
  useEffect(() => {
    if (expiryDelay == null) return;
    // The delay comes from the database. Reload to confirm the state at expiry.
    const timer = window.setTimeout(load, expiryDelay + 250);
    return () => window.clearTimeout(timer);
  }, [expiryDelay, load]);

  function explanation(code: string) {
    if (code === "ineligible") return audience === "doctor"
      ? t("An approved doctor account is required. Use your account’s doctor onboarding to apply.", "অনুমোদিত ডাক্তার অ্যাকাউন্ট প্রয়োজন। আবেদন করতে অ্যাকাউন্টে ডাক্তার হিসেবে যোগ দেওয়ার অংশটি ব্যবহার করুন।")
      : t("An approved mother account is required.", "অনুমোদিত মা অ্যাকাউন্ট প্রয়োজন।");
    if (code === "unauthenticated" || code === "account_changed")
      return t("Your session changed. Sign in again and review your membership.", "সেশন বদলেছে। আবার সাইন ইন করে সদস্যপদ দেখুন।");
    if (code === "already_used")
      return t("This demo has already been used. Refresh to see its current status.", "এই ডেমো আগে ব্যবহার করা হয়েছে। বর্তমান অবস্থা দেখতে আবার লোড করুন।");
    if (code === "rate_limited")
      return t("Too many requests. Wait a moment and try again.", "অনেকবার অনুরোধ করা হয়েছে। একটু অপেক্ষা করে আবার চেষ্টা করুন।");
    return t("Membership could not be confirmed. Refresh its status before trying again.", "সদস্যপদ নিশ্চিত করা যায়নি। আবার চেষ্টা করার আগে বর্তমান অবস্থা দেখুন।");
  }

  async function change(action: "activate" | "downgrade") {
    if (!result || !("data" in result) || writeLock.current) return;
    const selected = demoPlan(planId);
    if (action === "activate" && (!selected || selected.audience !== audience || !result.data.membership.canActivate)) return;
    if (action === "downgrade" && !result.data.membership.canDowngrade) return;
    writeLock.current = true;
    readAbort.current?.abort();
    setPending(true);
    setNotice("");
    const updated = await membershipRequest({
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Prohor-Account": result.data.account },
      body: JSON.stringify(action === "activate" ? { action, audience, planId, confirmed: true } : { action, audience }),
    }, audience);
    setPending(false);
    setConfirmTarget(null);
    writeLock.current = false;
    if (refreshAfterWrite.current) {
      refreshAfterWrite.current = false;
      setResult(null);
      load();
      requestAnimationFrame(() => statusRef.current?.focus());
      return;
    }
    if ("data" in updated && updated.data.account !== result.data.account) {
      setResult({ code: "account_changed" });
      requestAnimationFrame(() => statusRef.current?.focus());
      return;
    }
    setResult(updated);
    if ("data" in updated) setNotice(action === "activate" && updated.data.membership.demo
      ? t("The no-charge demo is active.", "বিনামূল্যের ডেমো চালু হয়েছে।")
      : action === "downgrade" && !updated.data.membership.demo
        ? t("You have returned to Free.", "আপনি ফ্রি পরিকল্পনায় ফিরে এসেছেন।")
        : t("Membership status refreshed.", "সদস্যপদের বর্তমান অবস্থা দেখানো হয়েছে।"));
    requestAnimationFrame(() => statusRef.current?.focus());
  }

  const plan = pricingPlans.find(item => item.id === membership?.planId);
  const signIn = initialPlan ? `/sign-in?next=${encodeURIComponent(membershipAccountPath(initialPlan))}` : "/sign-in?next=%2Faccount";
  const selectedPlan = demoPlan(planId);
  const availablePlans = pricingPlans.filter(item => item.audience === audience && item.action === "preview");
  const Action = inPreview ? Button : AppButton;

  return <div className="grid gap-3 text-base">
    <div ref={statusRef} tabIndex={-1} role="status" className="grid gap-2">
      {!result && <p>{t("Checking membership…", "সদস্যপদ দেখা হচ্ছে…")}</p>}
      {result && "code" in result && <p>{result.code === "unauthenticated" && inPreview
        ? t("Sign in to see whether this account is eligible for a no-charge demo.", "আপনার অ্যাকাউন্ট বিনামূল্যের ডেমোর যোগ্য কি না দেখতে সাইন ইন করুন।")
        : explanation(result.code)}</p>}
      {notice && <p className="font-semibold">{notice}</p>}
      {inPreview && membership && plan && <>
        <p>{t("Current membership", "বর্তমান সদস্যপদ")}: <strong>{plan.name[locale]}</strong>
          {membership.demo && t(" · No-charge demo", " · বিনামূল্যের ডেমো")}</p>
        {membership.expiresAt && <p>{t("Demo ends", "ডেমো শেষ হবে")}: <time dateTime={membership.expiresAt}>
          {new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-BD", { dateStyle: "medium", timeStyle: "short" }).format(new Date(membership.expiresAt))}
        </time></p>}
        {(membership.status === "ended" || membership.status === "expired") &&
          <p>{t("Your demo has ended. Essential care remains available.", "আপনার ডেমো শেষ হয়েছে। অপরিহার্য যত্ন পাওয়া যাবে।")}</p>}
        {!membership.canActivate && membership.status === "free" &&
          <p>{t("Demo activation is unavailable for this account. Demo access is limited to enrolled accounts and can be used once per audience.", "এই অ্যাকাউন্টে ডেমো চালু করা যাবে না। শুধু তালিকাভুক্ত অ্যাকাউন্ট প্রতিটি ধরনের জন্য একবার ডেমো ব্যবহার করতে পারে।")}</p>}
      </>}
    </div>

    {result && "code" in result && (result.code === "unauthenticated" || result.code === "account_changed"
      ? <Action href={signIn} className="justify-self-start">{t("Sign in", "সাইন ইন করুন")}</Action>
      : result.code !== "ineligible" && <Action variant="secondary" className="justify-self-start"
        onClick={() => { setResult(null); load(); }}>
        {t("Refresh membership", "সদস্যপদ আবার দেখুন")}
      </Action>)}

    {!inPreview && membership && plan && <MembershipDetails plan={plan} membership={membership} locale={locale} />}
    {(membership || !inPreview) && <section className="grid gap-3">
      {!inPreview && <>
        <h3 className="font-semibold">{t("Manage membership", "সদস্যপদ ব্যবস্থাপনা")}</h3>
        <AppButton href="/?view=plans#plans" variant="secondary" className="justify-self-start">{t("Explore pricing plans", "মূল্য পরিকল্পনা দেখুন")}</AppButton>
        {audience === "mother" && <AppButton href="#care-benefits" variant="secondary" className="justify-self-start">
          {t("Open Care Benefits simulator", "কেয়ার বেনিফিটের হিসাব খুলুন")}
        </AppButton>}
      </>}
      {!inPreview && membership && !membership.demo && <>
        <label className="grid max-w-sm gap-1">
          {t("Plan to preview", "পূর্বরূপ দেখার পরিকল্পনা")}
          <select className="pro-input w-full rounded-control border border-pro-control-border bg-pro-elevated px-3 py-2"
            value={planId} onChange={event => setPlanId(event.target.value)} disabled={pending}>
            <option value="">{t("Choose a plan", "পরিকল্পনা বেছে নিন")}</option>
            {availablePlans.map(item => <option key={item.id} value={item.id}>{item.name[locale]}</option>)}
          </select>
        </label>
        {selectedPlan && <p><strong>{selectedPlan.name[locale]}</strong> · {commercialTerms(selectedPlan, locale)} {t("(proposed)", "(প্রস্তাবিত)")}</p>}
        {!membership.canActivate && <p>{membership.status === "free"
          ? t("Demo activation is available only to enrolled accounts.", "শুধু তালিকাভুক্ত অ্যাকাউন্টে ডেমো চালু করা যায়।")
          : t("This audience’s one-demo allowance has been used.", "এই ধরনের সদস্যপদের একবারের ডেমোর সুযোগ ব্যবহার হয়েছে।")}</p>}
      </>}
      {membership?.canActivate && <>
        {selectedPlan && <p>{t(
          `One ${membership.demoHours}-hour demo. No charge or subscription.`,
          `${new Intl.NumberFormat("bn-BD").format(membership.demoHours)} ঘণ্টার একবারের ডেমো। কোনো টাকা বা সাবস্ক্রিপশন নেই।`,
        )}</p>}
        <Action className="justify-self-start" disabled={!selectedPlan || pending} onClick={() => void change("activate")}>
          {pending ? t("Confirming…", "নিশ্চিত করা হচ্ছে…") : t("Activate no-charge demo", "বিনামূল্যের ডেমো চালু করুন")}
        </Action>
      </>}
      {membership?.canDowngrade && <Action variant="secondary" className="justify-self-start" aria-haspopup="dialog"
        onClick={(event: MouseEvent<HTMLButtonElement>) => setConfirmTarget(event.currentTarget)}>
        {t("Return to Free", "ফ্রি পরিকল্পনায় ফিরুন")}
      </Action>}
      {inPreview && membership && initialPlan && <Action href={membershipAccountPath(initialPlan)} variant="secondary" className="justify-self-start">
        {t("Manage in account", "অ্যাকাউন্টে সদস্যপদ দেখুন")}
      </Action>}
    </section>}
    {!inPreview && audience === "mother" && account && <CareBenefits account={account} membership={membership} locale={locale} />}
    <AppDialog open={confirmTarget !== null && Boolean(membership?.canDowngrade)} labelledBy={dialogTitle}
      returnFocusTo={confirmTarget} onClose={() => { if (!pending) setConfirmTarget(null); }}
      className="max-w-[min(32rem,calc(100%_-_2rem))]">
      {confirmTarget && <div className="grid gap-3 p-[var(--pro-pad-card)]">
        <h3 id={dialogTitle} className="text-xl font-semibold">{t("Return to Free?", "ফ্রি পরিকল্পনায় ফিরবেন?")}</h3>
        <p>{t(
          "Your demo will end. Essential health records, safety information, accessibility preferences and basic care tools remain available under your existing permissions.",
          "আপনার ডেমো শেষ হবে। বর্তমান অনুমতির আওতায় অপরিহার্য স্বাস্থ্য রেকর্ড, সুরক্ষার তথ্য, ব্যবহার-পছন্দ ও যত্নের প্রাথমিক টুল পাওয়া যাবে।",
        )}</p>
        <p>{t("You can only use one demo for this audience.", "এই ধরনের সদস্যপদের জন্য শুধু একবার ডেমো ব্যবহার করা যায়।")}</p>
        <div className="flex flex-wrap gap-2">
          <Action autoFocus variant="secondary" disabled={pending} onClick={() => setConfirmTarget(null)}>{t("Keep demo", "ডেমো রাখুন")}</Action>
          <Action disabled={pending} onClick={() => void change("downgrade")}>
            {pending ? t("Ending demo…", "ডেমো শেষ করা হচ্ছে…") : t("Confirm return to Free", "ফ্রি পরিকল্পনায় ফেরা নিশ্চিত করুন")}
          </Action>
        </div>
        {pending && <p role="status">{t("Waiting for confirmation.", "নিশ্চিত হওয়ার অপেক্ষায়।")}</p>}
      </div>}
    </AppDialog>
  </div>;
}
