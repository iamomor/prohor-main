"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { AppButton } from "@/components/ui/AppButton";
import { AppCard } from "@/components/ui/AppCard";
import { AppDialog } from "@/components/ui/AppDialog";
import { useBondhonPageGuard } from "@/features/bondhon/use-bondhon-page-guard";
import { useLanguage } from "@/i18n/use-language";
import { categories, contentLimit, templateAction, templateListing, templateRow, titleLimit,
  type Template, type TemplateAction, type TemplateListing } from "./doctor-templates";

type Category = Template["category"];
type Draft = { id: string; title: string; category: Category; content: string; revision?: number };
const control = "pro-input w-full min-w-0 min-h-12 rounded-control border border-pro-control-border bg-pro-elevated px-3 py-2";

async function requestTemplates(account: string, action?: TemplateAction) {
  const response = await fetch("/api/doctor-templates", {
    method: action ? "POST" : "GET", cache: "no-store",
    headers: { "X-Prohor-Account": account, ...(action ? { "Content-Type": "application/json" } : {}) },
    body: action ? JSON.stringify(action) : undefined, signal: AbortSignal.timeout(15_000),
  });
  return { status: response.status, data: await response.json() };
}

export function TemplateLibrary({ account }: { account: string }) {
  const { t, language } = useLanguage();
  const root = useBondhonPageGuard();
  const alive = useRef(false);
  const reads = useRef(0);
  const working = useRef(false);
  const recheck = useRef(false);
  const draftTitle = useRef<HTMLInputElement>(null);
  const draftOpener = useRef<HTMLElement>(null);
  const [library, setLibrary] = useState<TemplateListing>();
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<Category | "">("");
  const [draft, setDraft] = useState<Draft>();
  const [deletion, setDeletion] = useState<Template>();
  const [fallback, setFallback] = useState("");
  const textFallback = useRef<HTMLTextAreaElement>(null);

  const load = useCallback(async () => {
    const sequence = ++reads.current;
    setChecking(true);
    try {
      const { status, data } = await requestTemplates(account);
      if (!alive.current || sequence !== reads.current) return;
      const result = templateListing.safeParse(data);
      if (status === 200 && result.success) { setLibrary(result.data); return; }
      setLibrary(undefined);
      if ([401, 403, 409].includes(status)) {
        setDraft(undefined); setDeletion(undefined); setFallback(""); setNotice("");
      }
      setError(data.code ?? "unavailable");
    } catch {
      if (alive.current && sequence === reads.current) { setLibrary(undefined); setError("unavailable"); }
    } finally {
      if (alive.current && sequence === reads.current) setChecking(false);
    }
  }, [account]);

  useEffect(() => {
    alive.current = true;
    reads.current++;
    const start = requestAnimationFrame(() => void load());
    function visible() {
      if (document.hidden) {
        reads.current++;
        recheck.current = true;
        setChecking(true); setDeletion(undefined); setFallback("");
      } else if (!working.current) {
        recheck.current = false;
        void load();
      }
    }
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("focus", visible);
    return () => {
      alive.current = false;
      cancelAnimationFrame(start);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("focus", visible);
    };
  }, [load]);

  useEffect(() => {
    if (library?.expiresInMs == null) return;
    const timer = window.setTimeout(() => void load(), library.expiresInMs + 200);
    return () => clearTimeout(timer);
  }, [library, load]);

  const premium = !checking && library?.access === "active";
  const words = (en: string, bn: string) => t({ en, bn });
  const filtered = library?.rows.filter(row => (!category || row.category === category) &&
    `${row.title} ${row.content}`.toLocaleLowerCase(language).includes(search.trim().toLocaleLowerCase(language)));
  const date = new Intl.DateTimeFormat(language === "bn" ? "bn-BD" : "en-BD", { dateStyle: "medium" });

  async function perform(action: TemplateAction) {
    if (working.current) return;
    working.current = true; setBusy(true); setError(""); setNotice("");
    try {
      const { status, data } = await requestTemplates(account, action);
      if (!alive.current) return;
      if (status !== 200) {
        setError(data.code ?? "unavailable");
        if (["account_changed", "session_required", "forbidden", "premium_required", "missing", "conflict"].includes(data.code))
          await load();
        return;
      }
      if (action.action === "copy") {
        if (document.hidden) return;
        const { content } = templateRow.parse(data.row);
        try {
          await navigator.clipboard.writeText(content);
          setNotice("copied");
        } catch {
          setFallback(content);
        }
      } else {
        if (action.action !== "delete") closeDraft();
        setDeletion(undefined);
        setNotice(action.action === "delete" ? "deleted" : "saved");
      }
    } catch { if (alive.current) setError("unavailable"); }
    finally {
      working.current = false;
      if (alive.current) {
        setBusy(false);
        if ((action.action !== "copy" || recheck.current) && !document.hidden) {
          recheck.current = false;
          void load();
        }
      }
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!premium || !draft) return;
    const parsed = templateAction.safeParse(draft.revision === undefined
      ? { ...draft, action: "create" } : { ...draft, action: "edit" });
    if (parsed.success) void perform(parsed.data);
    else setError("invalid");
  }

  function exportContent(row: Template) {
    const url = URL.createObjectURL(new Blob([row.content], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url; link.download = "prohor-template.txt"; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice("exported");
  }

  function closeDraft() {
    setDraft(undefined);
    // The entry control can be disabled until the successful save refresh completes.
    requestAnimationFrame(() => {
      const opener = draftOpener.current;
      (opener?.isConnected && !opener.matches(":disabled") ? opener : root.current?.querySelector<HTMLElement>("#doctor-template-library"))?.focus();
    });
  }

  function openDraft(row?: Template, duplicate = false) {
    draftOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setError(""); setNotice("");
    setDraft(row
      ? { id: duplicate ? crypto.randomUUID() : row.id, title: row.title, category: row.category, content: row.content,
          ...(duplicate ? {} : { revision: row.revision }) }
      : { id: crypto.randomUUID(), title: "", category: "appointment", content: "" });
    requestAnimationFrame(() => draftTitle.current?.focus());
  }

  const errors: Record<string, string> = {
    invalid: words("Enter a title and template text within the limits shown.", "দেখানো সীমার মধ্যে শিরোনাম ও ছকের লেখা দিন।"),
    conflict: words("This template changed or was already saved. Review the refreshed list before trying again.", "ছকটি বদলেছে অথবা আগেই সেভ হয়েছে। আবার চেষ্টা করার আগে তালিকা দেখুন।"),
    missing: words("This template is no longer available.", "ছকটি এখন আর পাওয়া যাচ্ছে না।"),
    premium_required: words("This action requires an active Doctor Pro demo.", "এই কাজের জন্য সক্রিয় ডক্টর প্রো ডেমো প্রয়োজন।"),
    library_full: words("The library holds up to 50 templates. Delete one before adding another.", "সর্বোচ্চ ৫০টি ছক রাখা যায়। নতুন ছক যোগের আগে একটি মুছুন।"),
    rate_limited: words("Too many actions. Wait a moment and try again.", "অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।"),
    forbidden: words("Template access requires an approved doctor in the provider workspace.", "ছক দেখতে সেবাদাতার কর্মক্ষেত্রে অনুমোদিত চিকিৎসক হতে হবে।"),
    account_changed: words("Your account changed. Reload and review your sign-in.", "অ্যাকাউন্ট বদলেছে। পেজ আবার খুলে সাইন-ইন দেখুন।"),
    session_required: words("Your session ended. Sign in again to see your templates.", "সেশন শেষ হয়েছে। ছক দেখতে আবার সাইন ইন করুন।"),
  };
  const errorText = errors[error] ?? words("We couldn’t confirm the request. Check your connection and try again.", "অনুরোধটি নিশ্চিত করা যায়নি। সংযোগ দেখে আবার চেষ্টা করুন।");
  const privacy = words("Use general administrative text only. Keep names, identifiers and confidential clinical information out of templates.",
    "শুধু সাধারণ প্রশাসনিক লেখা ব্যবহার করুন। ছকে রোগীর নাম, পরিচয় বা গোপন চিকিৎসার তথ্য দেবেন না।");

  return <div ref={root} className="grid min-w-0 gap-4">
    <AppCard as="section" aria-labelledby="doctor-template-library" className="grid min-w-0 gap-5">
      <div className="grid gap-2">
        <h1 id="doctor-template-library" tabIndex={-1} className="text-2xl font-semibold">{words("Administrative templates", "প্রশাসনিক ছক")}</h1>
        <p>{words("Save reusable text for routine clinic administration. Your templates are private to your account.",
          "ক্লিনিকের নিয়মিত প্রশাসনিক কাজের লেখা আবার ব্যবহারের জন্য রাখুন। ছক শুধু আপনার অ্যাকাউন্টে দেখা যাবে।")}</p>
        <p className="text-pro-muted">{privacy}</p>
        <p>{words("Doctor Free and Doctor Pro both receive invitations and essential consented requests. Pro adds these administrative templates in the no-charge demo; nonclinical filters and reminders are planned for later. Pro never sells privileged access, queue priority, ranking or referrals, and payment never grants doctor approval.",
          "ডক্টর ফ্রি ও ডক্টর প্রো দুটোতেই আমন্ত্রণ ও অপরিহার্য সম্মতিভিত্তিক অনুরোধ পাওয়া যায়। বিনামূল্যের ডেমোতে প্রোতে এই প্রশাসনিক ছক বাড়ে; চিকিৎসার বাইরের ফিল্টার ও মনে করিয়ে দেওয়া পরের পরিকল্পনায়। প্রোতে বিশেষ প্রবেশ, সারিতে অগ্রাধিকার, র‍্যাংকিং বা রেফারেল বিক্রি হয় না, আর টাকা দিলে ডাক্তার অনুমোদন পাওয়া যায় না।")}</p>
      </div>
      {checking && <p role="status">{words("Checking template library…", "ছকের তালিকা দেখা হচ্ছে…")}</p>}
      {error && !draft && !deletion && <p role="alert">{errorText}</p>}
      <p role="status" className="empty:hidden">{notice === "copied" ? words("Template copied.", "ছক কপি হয়েছে।")
        : notice === "saved" ? words("Template saved.", "ছক সেভ হয়েছে।")
        : notice === "deleted" ? words("Template deleted.", "ছক মুছে ফেলা হয়েছে।")
        : notice === "exported" ? words("Template export started.", "ছকের ফাইল নামানো শুরু হয়েছে।") : ""}</p>
      {!checking && library && <>
        <p className="rounded-control bg-pro-surface p-3">{premium
          ? words("Doctor Pro demo active. You can create, edit and copy templates.", "ডক্টর প্রো ডেমো চালু। ছক তৈরি, সম্পাদনা ও কপি করতে পারবেন।")
          : library.access === "free"
            ? words("Doctor Free preview. Creating, editing and quick copy require an active Doctor Pro demo.", "ডক্টর ফ্রি পূর্বরূপ। ছক তৈরি, সম্পাদনা ও দ্রুত কপির জন্য ডক্টর প্রো ডেমো চালু থাকতে হবে।")
            : words("Your Doctor Pro demo has ended. You can still read, download and delete your saved templates.", "ডক্টর প্রো ডেমো শেষ। সেভ করা ছক দেখতে, নামাতে ও মুছতে পারবেন।")}</p>
        <div className="flex flex-wrap gap-2">
          {premium ? <><AppButton disabled={busy || !!draft} onClick={() => openDraft()}>{words("Create template", "ছক তৈরি করুন")}</AppButton>
            <AppButton variant="secondary" disabled={busy || !!draft} onClick={() => {
              draftOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
              setError(""); setNotice("");
              setDraft({ id: crypto.randomUUID(), category: "appointment",
                title: words("Sample appointment preparation (synthetic)", "নমুনা সাক্ষাৎ প্রস্তুতি (কৃত্রিম)"),
                content: words("Sample only — no real patient. Please bring your ANC card and previous reports. Note your questions before the visit.",
                  "শুধু নমুনা — আসল রোগী নয়। ANC কার্ড ও আগের রিপোর্ট আনুন। সাক্ষাতের আগে প্রশ্ন লিখে রাখুন।") });
              requestAnimationFrame(() => draftTitle.current?.focus());
            }}>{words("Try sample template", "নমুনা ছক দেখুন")}</AppButton></>
            : <AppButton href="/account?membership=doctor_pro#membership" variant="secondary">{words("Manage Doctor Pro preview", "ডক্টর প্রো পূর্বরূপ দেখুন")}</AppButton>}
          <AppButton disabled={busy} variant="ghost" onClick={() => { setError(""); void load(); }}>{words("Refresh library", "তালিকা হালনাগাদ করুন")}</AppButton>
        </div>
        {draft && <form className="grid gap-3 rounded-card border border-pro-border p-[var(--pro-pad-card)]" onSubmit={submit}>
          <h2 className="font-semibold">{draft.revision === undefined ? words("New template", "নতুন ছক") : words("Edit template", "ছক সম্পাদনা")}</h2>
          {!premium && <p>{words("The draft is visible for your reference. Saving requires active access.", "খসড়াটি দেখতে পাবেন। সেভ করতে সক্রিয় ডেমো প্রয়োজন।")}</p>}
          <label className="grid gap-1">
            {words("Template title", "ছকের শিরোনাম")}
            <input ref={draftTitle} className={control} required maxLength={titleLimit} readOnly={!premium || busy}
              value={draft.title} onChange={event => setDraft({ ...draft, title: event.target.value })} />
          </label>
          <label className="grid gap-1">
            {words("Administrative category", "প্রশাসনিক বিভাগ")}
            <select className={control} disabled={!premium || busy} value={draft.category} onChange={event => setDraft({ ...draft, category: event.target.value as Category })}>
              {Object.entries(categories).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}
            </select>
          </label>
          <label className="grid gap-1">
            {words("Template text", "ছকের লেখা")}
            <textarea className={control} rows={5} required maxLength={contentLimit} readOnly={!premium || busy} aria-describedby="template-privacy"
              value={draft.content} onChange={event => setDraft({ ...draft, content: event.target.value })} />
          </label>
          <p id="template-privacy" className="text-pro-muted">{privacy}</p>
          <p className="text-pro-muted">{words("Up to 80 characters in the title and 1,200 in the text.", "শিরোনামে সর্বোচ্চ ৮০ ও লেখায় ১,২০০ অক্ষর।")}</p>
          {error && <p role="alert">{errorText}</p>}
          <div className="flex flex-wrap gap-2">
            <AppButton type="submit" disabled={!premium || busy}>{busy ? words("Saving…", "সেভ হচ্ছে…") : words("Save template", "ছক সেভ করুন")}</AppButton>
            <AppButton variant="secondary" disabled={busy} onClick={() => { closeDraft(); setError(""); }}>{words("Cancel", "ফিরে যান")}</AppButton>
          </div>
        </form>}
        <div className="grid gap-3 md:grid-cols-2">
          <label className="grid gap-1">{words("Search templates", "ছক খুঁজুন")}
            <input type="search" className={control} value={search} onChange={event => setSearch(event.target.value)} />
          </label>
          <label className="grid gap-1">{words("Filter by category", "বিভাগ অনুযায়ী দেখুন")}
            <select className={control} value={category} onChange={event => setCategory(event.target.value as Category | "")}>
              <option value="">{words("All categories", "সব বিভাগ")}</option>
              {Object.entries(categories).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}
            </select>
          </label>
        </div>
        {filtered?.length ? <ul className="divide-y divide-pro-border">
          {filtered.map(row => <li key={row.id} className="grid min-w-0 gap-2 py-3">
            <details className="min-w-0">
              <summary className="min-h-11 cursor-pointer break-words py-2 font-semibold focus-visible:outline-3 focus-visible:outline-pro-focus">{row.title}</summary>
              <p className="whitespace-pre-wrap break-words rounded-control bg-pro-surface p-3">{row.content}</p>
            </details>
            <p className="text-pro-muted">{t(categories[row.category])} · <time dateTime={row.updated_at}>{date.format(new Date(row.updated_at))}</time></p>
            <p className="line-clamp-2 break-words">{row.content.slice(0, 160)}</p>
            <div className="flex flex-wrap gap-2">
              {premium && <>
                <AppButton variant="secondary" disabled={busy || !!draft} onClick={() => openDraft(row)}>{words("Edit template", "ছক সম্পাদনা করুন")}</AppButton>
                <AppButton variant="ghost" disabled={busy || !!draft} onClick={() => openDraft(row, true)}>{words("Duplicate", "নকল তৈরি করুন")}</AppButton>
                <AppButton variant="secondary" disabled={busy} onClick={() => void perform({ action: "copy", id: row.id, revision: row.revision })}>{words("Copy template", "ছক কপি করুন")}</AppButton>
              </>}
              <AppButton variant="ghost" disabled={busy} onClick={() => exportContent(row)}>{words("Download text", "লেখা নামান")}</AppButton>
              <AppButton variant="ghost" disabled={busy} onClick={() => { setError(""); setDeletion(row); }}>{words("Delete template", "ছক মুছুন")}</AppButton>
            </div>
          </li>)}
        </ul> : <p role="status">{library.rows.length ? words("No templates match your search.", "এই খোঁজের সঙ্গে কোনো ছক মেলেনি।")
          : words("You have no saved templates yet.", "এখনো কোনো ছক সেভ করা নেই।")}</p>}
      </>}
      {!checking && !library && <AppButton variant="secondary" className="justify-self-start" onClick={() => { setError(""); void load(); }}>{words("Try again", "আবার চেষ্টা করুন")}</AppButton>}
    </AppCard>
    <AppDialog open={!!deletion && !checking} onClose={() => { if (!busy) setDeletion(undefined); }} labelledBy="template-delete-title">
      {deletion && <div className="grid gap-3 p-[var(--pro-pad-card)]">
        <h2 id="template-delete-title" className="text-xl font-semibold">{words("Delete this template?", "এই ছক মুছে ফেলবেন?")}</h2>
        <p className="break-words">{deletion.title}</p>
        {error && <p role="alert">{errorText}</p>}
        <div className="flex flex-wrap gap-2">
          <AppButton autoFocus variant="secondary" disabled={busy} onClick={() => setDeletion(undefined)}>{words("Keep template", "ছকটি রাখুন")}</AppButton>
          <AppButton disabled={busy} onClick={() => void perform({ action: "delete", id: deletion.id, revision: deletion.revision })}>{words("Confirm deletion", "মুছে ফেলা নিশ্চিত করুন")}</AppButton>
        </div>
      </div>}
    </AppDialog>
    <AppDialog open={!!fallback && premium} onClose={() => setFallback("")} labelledBy="template-copy-title">
      <div className="grid gap-3 p-[var(--pro-pad-card)]">
        <h2 id="template-copy-title" className="text-xl font-semibold">{words("Copy the text manually", "নিজে লেখাটি কপি করুন")}</h2>
        <label className="grid gap-1">{words("Select and copy the text below", "নিচের লেখা নির্বাচন করে কপি করুন")}
          <textarea ref={textFallback} autoFocus onFocus={() => textFallback.current?.select()} className={control} rows={6} readOnly value={fallback} />
        </label>
        <AppButton variant="secondary" onClick={() => setFallback("")}>{words("Close", "বন্ধ করুন")}</AppButton>
      </div>
    </AppDialog>
  </div>;
}
