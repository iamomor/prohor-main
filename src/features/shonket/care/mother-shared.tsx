"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { careFetch } from "@/features/bondhon/client";
import { careRecipientsSchema } from "@/lib/contracts/bondhon";
import { EMPTY_WATCH, readWatch, readinessSteps, subscribeWatch, watchState, type Watch } from "../first-24h";
import { loadMyRequests, type CareItem } from "./care-data";
import { useEmergencyContact, w, type SheetRow } from "./CareFrame";

export function useWatch(account?: string | null): Watch {
  return useSyncExternalStore(subscribeWatch, () => readWatch(account), () => EMPTY_WATCH);
}
export function useFirstDay(account?: string | null) {
  const watch = useWatch(account);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = window.setInterval(() => setNow(Date.now()), 60_000); return () => window.clearInterval(id); }, []);
  return { watch, state: watchState(watch, new Date(now)) };
}

/** Requests + recipient names for the signed-in mother. */
export function useMyRequests(account: string) {
  const [items, setItems] = useState<CareItem[] | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [namesFailed, setNamesFailed] = useState(false);
  const [error, setError] = useState(false);
  const [partial, setPartial] = useState(false);
  const [tick, setTick] = useState(0);
  // Account change: never keep the previous mother's list/names on screen
  // (render-phase reset; a same-account reload keeps the confirmed list).
  const [seenAccount, setSeenAccount] = useState(account);
  if (seenAccount !== account) {
    setSeenAccount(account);
    setItems(null); setNames({}); setNamesFailed(false); setError(false); setPartial(false);
  }
  useEffect(() => {
    const controller = new AbortController();
    loadMyRequests(account, controller.signal)
      .then(result => { setItems(result.items); setPartial(result.partial); setError(false); })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    careFetch("/api/care-recipients", careRecipientsSchema, account, { signal: controller.signal })
      .then(list => { setNames(Object.fromEntries(list.map(person => [person.id, person.displayName]))); setNamesFailed(false); })
      .catch(() => { if (!controller.signal.aborted) setNamesFailed(true); });
    return () => controller.abort();
  }, [account, tick]);
  return { items, names, namesFailed, error, partial, reload: () => setTick(value => value + 1) };
}

/** "Get ready" progress: saved contact, where to go + who drives, a blood donor. */
export function useReadiness(account?: string | null) {
  const contact = useEmergencyContact(true);
  const watch = useWatch(account);
  const steps = readinessSteps(contact.kind === "ready", watch);
  return { contact, watch, steps, count: steps.filter(Boolean).length };
}

export function motherSheet(name: string, requests: number, ready: number, lang: "en" | "bn") {
  const n = (value: number) => lang === "bn" ? String(value).replace(/\d/g, d => "০১২৩৪৫৬৭৮৯"[Number(d)]) : String(value);
  const here: SheetRow[] = [
    { href: "/app/care/requests", icon: "inbox", title: w("My requests", "আমার অনুরোধ"), sub: w(`${requests} requests`, `${n(requests)}টি অনুরোধ`) },
    { href: "/app/care/ready", icon: "users", title: w("Get ready", "তৈরি থাকুন"), sub: w(`${ready}/3 done`, `${n(ready)}/৩ ঠিক আছে`) },
    { href: "/app/safety/first-24-hours", icon: "baby", title: w("First 24 hours", "প্রথম ২৪ ঘণ্টা"), sub: w("The family page after birth", "জন্মের পর পরিবারের পাতা") },
    { href: "/app/care/signs", icon: "alert", title: w("Danger signs", "বিপদচিহ্ন"), sub: w("From WHO guidance", "WHO নির্দেশিকা থেকে") },
  ];
  const linked: SheetRow[] = [
    { href: "/app/bondhon", icon: "users", title: w("Bondhon", "বন্ধন"), sub: w("Who can see what", "কে কী দেখতে পারেন") },
    { href: "/app/poth", icon: "map", title: w("Poth", "পথ"), sub: w("Nearby facilities", "কাছের সেবাকেন্দ্র") },
    { href: "/app/ask", icon: "chat", title: w("Barta", "বার্তা"), sub: w("Ask a question, answers with sources", "প্রশ্ন করুন, উৎসসহ উত্তর") },
    { href: "/app/wellbeing", icon: "heart", title: w("Wellbeing & diary", "সুস্থতা ও ডায়েরি"), sub: w("Five minutes for yourself", "পাঁচ মিনিট নিজের জন্য") },
  ];
  const settings: SheetRow[] = [
    { href: "/app/accessibility", icon: "access", title: w("Accessibility", "অ্যাক্সেসিবিলিটি"), sub: w("Text size, colour, contrast", "লেখার আকার, রং, কনট্রাস্ট") },
    { href: "/app/accessibility", icon: "chat", title: w("Adjust how I connect", "যোগাযোগের ধরন বদলান"), sub: w("Text always works", "লেখা সবসময় চলে") },
    { href: "/app/bondhon", icon: "shield", title: w("Manage sharing", "শেয়ার নিয়ন্ত্রণ করুন"), sub: w("Your diary stays private", "ডায়েরি গোপন থাকে") },
  ];
  return { name, here, linked, settings };
}
