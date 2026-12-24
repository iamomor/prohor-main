"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/i18n/use-language";
import { ReadAloudButton } from "@/features/adapt";
import type { SupporterConnection } from "@/lib/contracts/account";
import { safetyCardsSchema, type SafetyCard } from "@/lib/contracts/shonket-safety-card";
import { readWatch, samePlan } from "./first-24h";
import { shortRef } from "./care/care-data";
import { SOURCE, topicContent } from "./topic-content";

const signs = topicContent.postpartum.groups[0];

function PlanDetails({ plan }: { plan: SafetyCard["plan"] }) {
  const { t } = useLanguage();
  return <div className="grid gap-2 wrap-anywhere">
    {plan.facility && <p>{t({ en: "Chosen facility", bn: "বেছে নেওয়া সেবাকেন্দ্র" })} · {plan.facility}</p>}
    {plan.contacts.length > 0 && <ul className="grid gap-2">{plan.contacts.map((contact, index) =>
      <li key={index}>
        <a className="acct-text-link" href={`tel:${contact.phone}`}>{t({ en: "Call", bn: "কল করুন" })} {contact.name} · <bdi>{contact.phone}</bdi></a>
        <p className="acct-hint">{t(contact.kind === "driver" ? { en: "Drives", bn: "গাড়ি চালাবেন" } : { en: "Blood donor", bn: "রক্তদাতা" })}</p>
      </li>
    )}</ul>}
  </div>;
}

export function SupporterSafetyCards({ mother, connections }: { mother: boolean; connections: SupporterConnection[] }) {
  const { t, language } = useLanguage();
  const [cards, setCards] = useState<SafetyCard[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [sessionChanged, setSessionChanged] = useState(false);
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState("");
  const [preview, setPreview] = useState<SafetyCard["plan"] | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<"empty" | "shared" | "removed" | "failed" | null>(null);
  const [confirmingStop, setConfirmingStop] = useState("");
  const saveGuard = useRef(false);
  const accountRef = useRef<string | null>(null);
  const failures = useRef(0);
  // Raw UUIDs must never be a person's label.
  const personLabel = (name: string | undefined, id: string, fallback: { en: string; bn: string }) =>
    name?.trim() && !/^[0-9a-f-]{36}$/i.test(name.trim()) ? name : `${t(fallback)} ${shortRef(id)}`;
  // Once a list has loaded, a later refresh must never blank it: the previous
  // cards stay on screen and only a refresh-failed note appears. "failed"
  // therefore means "never loaded yet", not "this poll failed".
  const loadedRef = useRef(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const accountRef = useRef<string | null>(null);
  const failures = useRef(0);
  // Raw UUIDs must never be a person's label.
  const personLabel = (name: string | undefined, id: string, fallback: { en: string; bn: string }) =>
    name?.trim() && !/^[0-9a-f-]{36}$/i.test(name.trim()) ? name : `${t(fallback)} ${shortRef(id)}`;

  useEffect(() => {
    let pending: AbortController;
    async function refresh() {
      // Hidden tab: skip the fetch and leave cards/state exactly as they are.
      // Returning to the tab fires visibilitychange, which refreshes then.
      if (document.hidden) return;
      pending?.abort();
      const request = new AbortController();
      pending = request;
      let timedOut = false;
      const timeout = window.setTimeout(() => { timedOut = true; request.abort(); }, 20_000);
      try {
        const response = await fetch("/api/shonket/safety-cards", { cache: "no-store", signal: request.signal });
        const parsed = safetyCardsSchema.safeParse(response.ok ? (await response.json()).cards : null);
        if (request.signal.aborted && !timedOut) return;
        if (parsed.success) {
          failures.current = 0;
          setSessionChanged(false);
          setCards(parsed.data);
          setState("ready");
          loadedRef.current = true;
          setRefreshFailed(false);

        } else if (loadedRef.current) {
          // Error is not empty: keep showing the last confirmed cards.
          // 401/403/409 usually means another tab signed in as a different
          // account/role, replacing this browser's session cookie.
          failures.current += 1;
          setRefreshFailed(true);
          setSessionChanged(response.status === 401 || response.status === 403 || response.status === 409);
        } else {
          failures.current += 1;
          // 401/403/409 usually means another tab signed in as a different account/role.
          setSessionChanged(response.status === 401 || response.status === 403 || response.status === 409);
          setState("failed");

        }
      } catch {
        if (request.signal.aborted && !timedOut) return;
        failures.current += 1;
        if (loadedRef.current) setRefreshFailed(true);
        else setState("failed");
      } finally {
        window.clearTimeout(timeout);
      }
    }
    let timer = 0;
    const schedule = () => {
      // 15s when healthy, backing off to 2 minutes while failing.
      const delay = Math.min(120_000, 15_000 * 2 ** failures.current);
      timer = window.setTimeout(() => { void refresh().finally(schedule); }, delay);
    };
    const initial = window.setTimeout(() => { void refresh().finally(schedule); }, 0);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(initial);
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
      pending?.abort();
    };
  }, [revision]);

  const eligible = connections.filter(c => c.status === "active" && c.scopes.includes("emergency_contact"));
  const recipient = eligible.find(c => c.id === selected);
  const until = (date: string) => new Intl.DateTimeFormat(language === "bn" ? "bn-BD" : "en-GB", {
    dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka",
  }).format(new Date(date));

  async function resolveAccount(): Promise<string | null> {
    if (accountRef.current) return accountRef.current;
    try {
      const response = await fetch("/auth/account", { cache: "no-store", credentials: "same-origin" });
      const body = response.ok ? await response.json() as { account?: { userId?: unknown } } : null;
      accountRef.current = typeof body?.account?.userId === "string" ? body.account.userId : null;
    } catch { accountRef.current = null; }
    return accountRef.current;
  }
  async function review() {
    const account = await resolveAccount();
    const watch = readWatch(account);
    const contacts: SafetyCard["plan"]["contacts"] = [
      ...(watch.transport?.phone ? [{ name: watch.transport.name, phone: watch.transport.phone, kind: "driver" as const }] : []),
      ...watch.donors.flatMap(person => person.phone ? [{ name: person.name, phone: person.phone, kind: "donor" as const }] : []),
    ];
    const facility = watch.facilityName ?? "";
    setPreview(contacts.length || facility ? { contacts, facility } : null);
    setNotice(contacts.length || facility ? null : "empty");
  }

  async function save(connectionId: string, plan: SafetyCard["plan"] | null) {
    if (saveGuard.current) return;
    saveGuard.current = true;
    setBusy(true);
    setNotice(null);
    try {
      const account = await resolveAccount();
      const response = await fetch("/api/shonket/safety-cards", { method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID(),
          ...(account ? { "X-Prohor-Account": account } : {}) },
        body: JSON.stringify({ connectionId, plan }) });
      const body = await response.json().catch(() => null) as { verified?: unknown } | null;
      if (!response.ok || body?.verified !== true) throw new Error("Could not confirm safety card change");
      // Read back the list and check it matches what she reviewed before
      // claiming success (shared card present with same plan, or gone).
      const listResponse = await fetch("/api/shonket/safety-cards", { cache: "no-store" });
      const parsed = safetyCardsSchema.safeParse(listResponse.ok ? (await listResponse.json()).cards : null);
      if (!parsed.success) throw new Error("Could not confirm safety card change");
      const stored = parsed.data.find(card => card.connectionId === connectionId);
      const matches = plan === null ? stored === undefined
        : stored !== undefined && samePlan(stored.plan, plan);
      if (!matches) throw new Error("Could not confirm safety card change");
      setCards(parsed.data); setState("ready"); loadedRef.current = true; setRefreshFailed(false);
      setNotice(plan ? "shared" : "removed");
      setPreview(null); setConfirmingStop("");
    } catch { setNotice("failed"); }
    finally { setRevision(value => value + 1); setBusy(false); saveGuard.current = false; }
  }

  const messages = {
    empty: t({ en: "Save a facility or a helper with a phone number in your plan first.", bn: "আগে পরিকল্পনায় একটি সেবাকেন্দ্র বা ফোন নম্বরসহ একজন সহায়ক রাখুন।" }),
    shared: t({ en: "Safety card shared.", bn: "নিরাপত্তা কার্ড শেয়ার হয়েছে।" }),
    removed: t({ en: "Safety card sharing stopped.", bn: "নিরাপত্তা কার্ড শেয়ার বন্ধ হয়েছে।" }),
    failed: t({ en: "The change could not be confirmed. Check the card list before trying again.", bn: "পরিবর্তন নিশ্চিত করা যায়নি। আবার চেষ্টা করার আগে কার্ডের তালিকা দেখুন।" }),
  };

  return <section className="acct-card" aria-labelledby="supporter-safety-heading">
    <h2 className="acct-h2" id="supporter-safety-heading">{t({ en: "First 24 hours safety cards", bn: "প্রথম ২৪ ঘণ্টার নিরাপত্তা কার্ড" })}</h2>
    {!mother && <a className="pro-btn pro-btn-primary justify-self-start" href="tel:999">{t({ en: "Call 999 in an emergency", bn: "জরুরি অবস্থায় ৯৯৯-এ কল করুন" })}</a>}
    {state === "loading" && <p role="status">{t({ en: "Checking shared cards…", bn: "শেয়ার করা কার্ড দেখা হচ্ছে…" })}</p>}

    {state === "failed" && <p role="alert">{sessionChanged ? (cards.length > 0 ? t({ en: "The signed-in account or role changed (for example in another tab), so shared cards could not be checked here. Sign in again as this account, then try again. Cards already shown below are the last confirmed list.", bn: "সাইন-ইন করা অ্যাকাউন্ট বা ভূমিকা বদলে গেছে (যেমন অন্য ট্যাবে), তাই এখানে শেয়ার করা কার্ড যাচাই করা যায়নি। এই অ্যাকাউন্টে আবার সাইন ইন করে চেষ্টা করুন। নিচে দেখানো কার্ডগুলো শেষ নিশ্চিত তালিকা।" }) : t({ en: "The signed-in account or role changed (for example in another tab), so shared cards could not be checked here. Sign in again as this account, then try again.", bn: "সাইন-ইন করা অ্যাকাউন্ট বা ভূমিকা বদলে গেছে (যেমন অন্য ট্যাবে), তাই এখানে শেয়ার করা কার্ড যাচাই করা যায়নি। এই অ্যাকাউন্টে আবার সাইন ইন করে চেষ্টা করুন।" })) : (cards.length > 0 ? t({ en: "Shared cards could not be checked. Cards already shown below are the last confirmed list.", bn: "শেয়ার করা কার্ড দেখা গেল না। নিচে দেখানো কার্ডগুলো শেষ নিশ্চিত তালিকা।" }) : t({ en: "Shared cards could not be checked.", bn: "শেয়ার করা কার্ড দেখা গেল না।" }))} <button type="button" className="pro-btn pro-btn-secondary min-h-11" onClick={() => { setState("loading"); setRevision(value => value + 1); }}>{t({ en: "Try again", bn: "আবার চেষ্টা করুন" })}</button></p>}
    {refreshFailed && state === "ready" && <p role="status">{sessionChanged ? t({ en: "The signed-in account or role changed (for example in another tab), so shared cards could not be checked here. Sign in again as this account, then try again. Cards already shown below are the last confirmed list.", bn: "সাইন-ইন করা অ্যাকাউন্ট বা ভূমিকা বদলে গেছে (যেমন অন্য ট্যাবে), তাই এখানে শেয়ার করা কার্ড যাচাই করা যায়নি। এই অ্যাকাউন্টে আবার সাইন ইন করে চেষ্টা করুন। নিচে দেখানো কার্ডগুলো শেষ নিশ্চিত তালিকা।" }) : t({ en: "The list could not be refreshed just now, so the cards below may be out of date.", bn: "এই মুহূর্তে তালিকা নতুন করে আনা গেল না, তাই নিচের কার্ড পুরোনো হতে পারে।" })} <button type="button" className="acct-text-link" onClick={() => setRevision(value => value + 1)}>{t({ en: "Try again", bn: "আবার চেষ্টা করুন" })}</button></p>}

    {state === "ready" && !refreshFailed && !mother && cards.length === 0 && <p>{t({ en: "No mother has shared an active safety card with you.", bn: "কোনো মা আপনার সঙ্গে সক্রিয় নিরাপত্তা কার্ড শেয়ার করেননি।" })}</p>}
    {mother && state === "ready" && <>
      <p>{t({ en: "Choose a supporter with emergency-contact permission. You can share the facility and the people with phone numbers from this device’s plan.", bn: "জরুরি যোগাযোগের অনুমতি আছে এমন একজন সহায়ক বাছুন। এই ডিভাইসের পরিকল্পনা থেকে সেবাকেন্দ্র আর ফোন নম্বরসহ মানুষদের শেয়ার করতে পারেন।" })}</p>
      <p className="acct-hint">{t({ en: "Share contact details only with those people’s permission. You can stop sharing at any time.", bn: "সংশ্লিষ্ট মানুষদের অনুমতি নিয়েই তাঁদের যোগাযোগের তথ্য শেয়ার করুন। যেকোনো সময় শেয়ার বন্ধ করতে পারবেন।" })}</p>
      {eligible.length > 0 ? <>
        <label className="acct-field">{t({ en: "Supporter", bn: "সহায়ক" })}
          <select className="acct-input" disabled={busy} value={selected} onChange={event => { setSelected(event.target.value); setPreview(null); setNotice(null); }}>
            <option value="">{t({ en: "Choose a supporter", bn: "সহায়ক বাছুন" })}</option>
            {eligible.map(c => <option key={c.id} value={c.id}>{personLabel(c.supporterName, c.id, { en: "Supporter", bn: "সহায়ক" })}{eligible.filter(other => other.supporterName === c.supporterName).length > 1 ? ` ${shortRef(c.id)}` : ""}</option>)}
          </select>
        </label>
        {preview && recipient ? <div className="grid gap-3">
          <h3 className="acct-h3">{t({ en: `Share these details with ${personLabel(recipient.supporterName, recipient.id, { en: "Supporter", bn: "সহায়ক" })} until ${until(recipient.expiresAt)}?`, bn: `${personLabel(recipient.supporterName, recipient.id, { en: "Supporter", bn: "সহায়ক" })}-এর সঙ্গে ${until(recipient.expiresAt)} পর্যন্ত এই তথ্য শেয়ার করবেন?` })}</h3>
          <PlanDetails plan={preview} />
          <p className="acct-hint">{t({ en: "Exactly this is shared: the facility and contacts above, nothing else. No SMS or phone notification is sent to the supporter.", bn: "ঠিক এটাই শেয়ার হবে: ওপরের সেবাকেন্দ্র ও যোগাযোগ, আর কিছু নয়। সহায়ককে কোনো SMS বা ফোন নোটিফিকেশন পাঠানো হয় না।" })}</p>
          <div className="acct-actions">
            <button type="button" className="acct-btn acct-btn-primary" disabled={busy} onClick={() => void save(recipient.id, preview)}>{t({ en: "Confirm and share", bn: "নিশ্চিত করে শেয়ার করুন" })}</button>
            <button type="button" className="acct-btn" disabled={busy} onClick={() => setPreview(null)}>{t({ en: "Cancel", bn: "বাতিল" })}</button>
          </div>
        </div> : <button type="button" className="acct-btn w-fit" disabled={!recipient || busy} onClick={() => void review()}>{t({ en: "Review safety card", bn: "নিরাপত্তা কার্ড দেখে নিন" })}</button>}
      </> : <p className="acct-hint">{t({ en: "An invited supporter must accept a connection that includes emergency contact before you can share a card.", bn: "কার্ড শেয়ারের আগে আমন্ত্রিত সহায়ককে জরুরি যোগাযোগের অনুমতিসহ সংযোগ গ্রহণ করতে হবে।" })}</p>}
      <p role="status" className="acct-status">{notice && messages[notice]}</p>
    </>}
    {cards.map(card => <article key={card.connectionId} className="acct-card">
      <h3 className="acct-h3">{mother
        ? personLabel(connections.find(c => c.id === card.connectionId)?.supporterName, card.connectionId, { en: "Supporter", bn: "সহায়ক" })
        : personLabel(card.motherName, card.connectionId, { en: "Mother", bn: "মা" })}</h3>
      <p className="acct-hint">{t({ en: "Shared until", bn: "শেয়ারের মেয়াদ" })} · {until(card.expiresAt)}</p>
      <PlanDetails plan={card.plan} />
      {mother && (confirmingStop === card.connectionId
        ? <span className="acct-actions"><span>{t({ en: "Stop sharing this card? The supporter will no longer see it.", bn: "এই কার্ড শেয়ার বন্ধ করবেন? সহায়ক আর এটি দেখতে পাবেন না।" })}</span>
            <button type="button" className="acct-btn acct-btn-danger w-fit" disabled={busy} onClick={() => void save(card.connectionId, null)}>{t(busy ? { en: "Stopping…", bn: "থামানো হচ্ছে…" } : { en: "Yes, stop sharing", bn: "হ্যাঁ, শেয়ার বন্ধ করুন" })}</button>
            <button type="button" className="acct-btn w-fit" disabled={busy} onClick={() => setConfirmingStop("")}>{t({ en: "Keep sharing", bn: "শেয়ার রাখুন" })}</button></span>
        : <button type="button" className="acct-btn acct-btn-danger w-fit" disabled={busy} onClick={() => setConfirmingStop(card.connectionId)}>{t({ en: "Stop sharing this card", bn: "এই কার্ড শেয়ার বন্ধ করুন" })}</button>)}
    </article>)}
    {!mother && cards.length > 0 && <div className="grid gap-2">
      <h3 className="acct-h3">{t(signs.title)}</h3>
      <ul className="list-disc ps-5">{signs.items.map(item => <li key={item.en}>{t(item)}</li>)}</ul>
      <ReadAloudButton text={signs.items.map(item => t(item)).join("। ")} language={language} />
      <p className="acct-hint"><a className="underline" href={SOURCE.url}>{signs.cite}</a> · {t({ en: "Clinical review of this wording is pending.", bn: "এই লেখার চিকিৎসকীয় যাচাই বাকি।" })}</p>
    </div>}
  </section>;
}
