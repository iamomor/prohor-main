"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AppButton } from "@/components/ui/AppButton";
import { AppCard } from "@/components/ui/AppCard";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useLanguage } from "@/i18n/use-language";
import { organizerAction, organizerList, organizerRow, type OrganizerAction, type OrganizerRow } from "./organizer-contract";

const endpoint = "/api/poth/organizer";
const input = "min-w-0 w-full rounded-control border border-pro-control-border bg-pro-elevated px-3 py-2";

export function PersonalOrganizer({ account, existingQuestions = [], checklistItems = [] }: {
  account: string;
  /** Her existing visit questions/checklist, offered for selection (not copied until she picks). */
  existingQuestions?: string[];
  checklistItems?: string[];
}) {
  const { t, language } = useLanguage();
  const [rows, setRows] = useState<OrganizerRow[] | null>(null);
  const [premium, setPremium] = useState(false);
  const [draft, setDraft] = useState<OrganizerRow | null>(null);
  const [selectedTemplate, setSelectedTemplate] = useState("");
  const [templateRevision, setTemplateRevision] = useState(0);
  const [savedName, setSavedName] = useState("");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [status, setStatus] = useState("");
  const [confirm, setConfirm] = useState<{ label: string; run: () => void } | null>(null);
  const [preview, setPreview] = useState(false);
  const [sample, setSample] = useState(false);
  const lock = useRef(false);
  const refreshAfterWrite = useRef(false);
  const uncertain = useRef<OrganizerAction | null>(null);
  const blocked = useRef(false);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const read = useRef<AbortController>(null);
  const session = useRef(0);

  const load = useCallback(async (clear = false) => {
    if (lock.current || blocked.current) return;
    read.current?.abort();
    const controller = new AbortController();
    read.current = controller;
    if (clear) setRows(null);
    setPremium(false);
    try {
      const res = await fetch(endpoint, {
        headers: { "X-Prohor-Account": account }, cache: "no-store",
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
      });
      if (controller.signal.aborted) return;
      if (res.status === 401 || res.status === 409 || res.status === 403) {
        blocked.current = true;
        session.current++;
        setRows(null); setDraft(null); setDirty(false); setSavedName(""); setSelectedTemplate(""); setConfirm(null);
        setStatus(t({ en: "Your account access changed. Reload Poth before continuing.", bn: "অ্যাকাউন্টের অনুমতি বদলেছে। আবার পথ খুলুন।" }));
        return;
      }
      const result = organizerList.parse(await res.json());
      if (!res.ok) throw new Error();
      if (controller.signal.aborted) return;
      setRows(result.rows);
      setPremium(result.premium);
      const request = uncertain.current;
      if (request) {
        const recovered = result.rows.find(row => row.id === request.id);
        if (recovered && request.action !== "delete" && recovered.revision > request.revision) {
          if (request.action === "save" && recovered.name === request.name &&
              recovered.sections.length === request.sections.length && recovered.sections.every((entry, index) => {
                const sent = request.sections[index];
                return entry.id === sent.id && entry.title === sent.title && entry.notes === sent.notes;
              })) { setDraft(recovered); setDirty(false); }
          setStatus(t({ en: "Latest saved organizer loaded. Review it before continuing.", bn: "সর্বশেষ সংরক্ষিত সংগঠক দেখা যাচ্ছে। চালিয়ে যাওয়ার আগে দেখুন।" }));
        }
        uncertain.current = null;
        setNeedsRefresh(false);
      }
    } catch {
      if (!controller.signal.aborted) {
        setRows(null);
        setStatus(t({ en: "The organizer could not be loaded. Try again.", bn: "সংগঠক আনা যায়নি। আবার চেষ্টা করুন।" }));
      }
    }
  }, [account, t]);

  useEffect(() => {
    const start = window.setTimeout(() => void load(), 0);
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      if (lock.current) {
        refreshAfterWrite.current = true;
        setRows(null);
      } else void load(true);
    };
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(start);
      read.current?.abort();
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);

  function edit(next: OrganizerRow) {
    setDraft(next);
    setDirty(true);
  }
  function open(row: OrganizerRow) {
    // A real/saved visit is never the synthetic sample: clear the sample
    // banner and preview so her own plan is not mislabelled.
    setSample(false);
    setPreview(false);
    setDraft(row);
    setDirty(false);
  }
  function newVisit() {
    open({ id: crypto.randomUUID(), revision: 0, kind: "visit", name: "", sections: [], updated_at: new Date().toISOString() });
  }
  function sampleVisit() {
    // Synthetic sample only (Handover p03): clearly labelled, session-only
    // until she saves it during a demo; no real record is touched.
    open({ id: crypto.randomUUID(), revision: 0, kind: "visit",
      name: t({ en: "Sample visit layout (synthetic)", bn: "নমুনা সাক্ষাৎ ছক (কৃত্রিম)" }),
      sections: [
        { id: crypto.randomUUID(), title: t({ en: "Questions for the doctor", bn: "চিকিৎসকের জন্য প্রশ্ন" }), notes: t({ en: "Sample: When is my next check-up?", bn: "নমুনা: আমার পরের চেকআপ কবে?" }) },
        { id: crypto.randomUUID(), title: t({ en: "Reports to bring", bn: "যে রিপোর্ট নেবেন" }), notes: t({ en: "Sample: ANC card and latest report.", bn: "নমুনা: ANC কার্ড ও সর্বশেষ রিপোর্ট।" }) },
        { id: crypto.randomUUID(), title: t({ en: "Getting there", bn: "যাতায়াত" }), notes: "" },
      ], updated_at: new Date().toISOString() });
    setSample(true);
    setDirty(true);
  }
  function removeExisting(title: string) {
    if (!draft) return;
    const section = draft.sections.find(item => item.title === title);
    if (!section) return;
    const run = () => edit({ ...draft, sections: draft.sections.filter(item => item.id !== section.id) });
    if (section.notes.trim()) setConfirm({ label: t({ en: "Remove this section and its notes from the draft?", bn: "খসড়া থেকে বিভাগ ও নোট সরাবেন?" }), run });
    else run();
  }
  function addExisting(text: string) {
    if (!draft || draft.sections.length >= 12) return;
    const title = [...text].slice(0, 80).join("");
    if (draft.sections.some(section => section.title === title)) return;
    edit({ ...draft, sections: [...draft.sections, { id: crypto.randomUUID(), title, notes: "" }] });
  }
  function choose(run: () => void) {
    if (dirty) setConfirm({ label: t({ en: "Discard unsaved changes?", bn: "সংরক্ষণ না করা পরিবর্তন বাদ দেবেন?" }), run });
    else run();
  }
  function reorder(index: number, offset: number) {
    if (!draft) return;
    const next = [...draft.sections];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    edit({ ...draft, sections: next });
    setStatus(t({ en: "Section moved. Save the visit to keep this order.", bn: "বিভাগ সরানো হয়েছে। এই ক্রম রাখতে সাক্ষাৎ সংরক্ষণ করুন।" }));
    requestAnimationFrame(() => document.getElementById(`poth-section-${next[index + offset].id}`)?.focus());
  }
  async function write(action: OrganizerAction) {
    if (lock.current || blocked.current || uncertain.current) return;
    const parsed = organizerAction.safeParse(action);
    if (!parsed.success) {
      setStatus(t({ en: "Enter a name for the organizer and each section. Check length limits.", bn: "সংগঠক ও প্রতিটি বিভাগের নাম লিখুন। দৈর্ঘ্যের সীমা দেখুন।" }));
      statusRef.current?.focus();
      return;
    }
    lock.current = true;
    read.current?.abort();
    setBusy(true);
    setStatus("");
    const generation = session.current;
    try {
      const response = await fetch(endpoint, {
        method: "POST", cache: "no-store", signal: AbortSignal.timeout(20000),
        headers: { "Content-Type": "application/json", "X-Prohor-Account": account },
        body: JSON.stringify(parsed.data),
      });
      if (generation !== session.current) return;
      const body = await response.json();
      if (refreshAfterWrite.current && response.ok) {
        uncertain.current = parsed.data;
        setNeedsRefresh(true);
        return;
      }
      if (!response.ok) {
        if (body.code === "account_changed" || response.status === 401) {
          blocked.current = true;
          setRows(null); setDraft(null); setDirty(false); setSavedName(""); setSelectedTemplate(""); setPremium(false);
          setStatus(t({ en: "Your session changed. Reload Poth before continuing.", bn: "সেশন বদলেছে। আবার পথ খুলুন।" }));
        } else if (response.status === 403) {
          setPremium(false);
          setStatus(t({ en: "That action is unavailable. Check your account and membership. Saved content stays available under your existing permissions.", bn: "কাজটি করা যাচ্ছে না। অ্যাকাউন্ট ও সদস্যপদ দেখুন। বর্তমান অনুমতিতে সংরক্ষিত তথ্য পাওয়া যাবে।" }));
        } else if (response.status === 409 || response.status === 404) {
          setStatus(t({ en: "The saved organizer changed. Your draft is still here. Refresh and compare before opening the latest copy.", bn: "সংরক্ষিত সংগঠক বদলেছে। খসড়া এখানে আছে। সর্বশেষ কপি খোলার আগে আবার দেখে নিন।" }));
        } else if (response.status === 400) {
          setStatus(t({ en: "Check the names, note lengths and organizer limits.", bn: "নাম, নোটের দৈর্ঘ্য ও সংগঠকের সীমা দেখুন।" }));
        } else {
          uncertain.current = parsed.data;
          setNeedsRefresh(true);
          setStatus(t({ en: "Save could not be confirmed. Refresh before trying again.", bn: "সংরক্ষণ নিশ্চিত হয়নি। আবার চেষ্টা করার আগে নতুন করে দেখুন।" }));
        }
        return;
      }
      const row = body.row === null && action.action === "delete" ? null : organizerRow.parse(body.row);
      setRows(previous => [...(row ? [row] : []), ...(previous ?? []).filter(item => item.id !== action.id)]);
      if (row?.kind === "visit") open(row);
      if (!row && draft?.id === action.id) { setDraft(null); setDirty(false); }
      if (!row && selectedTemplate === action.id) { setSelectedTemplate(""); setSavedName(""); }
      if (row?.kind === "template") { setSelectedTemplate(row.id); setTemplateRevision(row.revision); setSavedName(row.name); }
      setStatus(t({ en: row ? "Saved." : "Deleted.", bn: row ? "সংরক্ষিত।" : "মুছে ফেলা হয়েছে।" }));
    } catch {
      uncertain.current = parsed.data;
      setNeedsRefresh(true);
      setStatus(t({ en: "Save could not be confirmed. Refresh before trying again.", bn: "সংরক্ষণ নিশ্চিত হয়নি। আবার চেষ্টা করার আগে নতুন করে দেখুন।" }));
    } finally {
      setBusy(false);
      setConfirm(null);
      lock.current = false;
      if (refreshAfterWrite.current) {
        refreshAfterWrite.current = false;
        void load(true);
      }
      requestAnimationFrame(() => statusRef.current?.focus());
    }
  }

  const template = rows?.find(row => row.id === selectedTemplate && row.kind === "template");
  const persisted = rows?.find(row => row.id === draft?.id);
  const act = (action: "apply" | "duplicate" | "template", source: string) =>
    void write({ action, id: crypto.randomUUID(), revision: 0, name: savedName, source });
  const remove = (row: OrganizerRow) => setConfirm({
    label: row.kind === "template" ? t({ en: "Delete this reusable layout?", bn: "এই পুনর্ব্যবহারযোগ্য ছক মুছবেন?" })
      : t({ en: "Delete this organizer visit and its personal notes?", bn: "এই সাক্ষাৎ ও ব্যক্তিগত নোট মুছবেন?" }),
    run: () => void write({ action: "delete", id: row.id, revision: row.revision }),
  });

  function exportOrganizer() {
    if (!rows) return;
    const blob = new Blob([JSON.stringify(rows, null, 2)], { type: "application/json" });
    const href = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = href;
    link.download = "poth-organizer.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  }

  return <AppCard as="section" className="my-5 grid min-w-0 gap-4" aria-labelledby="personal-organizer">
    <h2 className="scroll-mt-32 text-xl font-semibold" id="personal-organizer">{t({ en: "Personal organizer", bn: "ব্যক্তিগত সংগঠক" })}</h2>
    <p>{t({ en: "Poth Plus helps you arrange custom sections and reuse layouts. Your basic visit plan, questions and checklist are still available separately.", bn: "পথ প্লাসে নিজের মতো বিভাগ সাজিয়ে ছক আবার ব্যবহার করুন। প্রাথমিক সাক্ষাৎ পরিকল্পনা, প্রশ্ন ও তালিকা আলাদাভাবে পাওয়া যায়।" })}</p>
    <p ref={statusRef} tabIndex={-1} role="status">{status || (!rows ? t({ en: "Loading organizer…", bn: "সংগঠক আনা হচ্ছে…" }) : "")}</p>
    {!premium && <AppButton href="/account?membership=mother_plus#membership" variant="secondary" className="justify-self-start">{t({ en: "Explore Poth Plus", bn: "পথ প্লাস দেখুন" })}</AppButton>}
    <div className="flex flex-wrap gap-2">
      <AppButton variant="secondary" disabled={busy} onClick={() => void load(true)}>{t({ en: "Refresh organizer", bn: "সংগঠক আবার দেখুন" })}</AppButton>
      {Boolean(rows?.length) && <AppButton variant="secondary" onClick={exportOrganizer}>{t({ en: "Download saved organizer data", bn: "সংরক্ষিত সংগঠকের তথ্য নামান" })}</AppButton>}
    </div>
    <fieldset disabled={busy || needsRefresh || !rows} className="grid min-w-0 gap-4">
      <legend className="font-semibold">{t({ en: "Your visits", bn: "আপনার সাক্ষাৎ" })}</legend>
      <div className="flex flex-wrap gap-2">
        {rows?.filter(row => row.kind === "visit").map(row => <AppButton key={row.id} variant="secondary" onClick={() => choose(() => open(row))}>
          {row.name}
        </AppButton>)}
        {premium && <AppButton onClick={() => choose(newVisit)}>{t({ en: "Start an empty visit", bn: "খালি সাক্ষাৎ শুরু করুন" })}</AppButton>}
        <AppButton variant="secondary" onClick={() => choose(sampleVisit)}>{t({ en: "Try sample Plus layout", bn: "নমুনা প্লাস ছক দেখুন" })}</AppButton>
      </div>
      {rows && !rows.some(row => row.kind === "visit") && <p>{t({ en: "No saved organizer visits yet.", bn: "সংগঠকে এখনো সাক্ষাৎ সংরক্ষিত নেই।" })}</p>}
      {draft && rows && <div className="grid gap-3">
        {sample && !premium && <p>{t({ en: "This sample is for looking only. Saving a custom layout needs Poth Plus; your basic visit plan stays free.", bn: "এই নমুনা শুধু দেখার জন্য। নিজের ছক সংরক্ষণে পথ প্লাস লাগবে; প্রাথমিক সাক্ষাৎ পরিকল্পনা ফ্রি থাকবে।" })}</p>}
        {sample && <p className="rounded-control bg-pro-surface p-3">{t({ en: "Sample layout with synthetic content. It is session-only until you save it during a demo; your real plan above is unchanged.", bn: "কৃত্রিম বিষয়বস্তুসহ নমুনা ছক। ডেমোতে সংরক্ষণ না করা পর্যন্ত এটি শুধু এই সেশনে থাকে; ওপরের আসল পরিকল্পনা বদলায়নি।" })}</p>}
        <p id="poth-reorder-hint" className="text-pro-muted">{t({ en: "Reorder sections with Move up / Move down, or Alt + arrow keys in a section name.", bn: "উপরে নিন / নিচে নিন বোতামে, অথবা বিভাগের নামে Alt + তীর চিহ্ন দিয়ে ক্রম সাজান।" })}</p>
        {premium && (existingQuestions.length > 0 || checklistItems.length > 0) && <fieldset className="grid gap-2 rounded-card border border-pro-border p-3">
          <legend className="px-1 font-semibold">{t({ en: "Add from my existing questions and checklist", bn: "আমার প্রশ্ন ও তালিকা থেকে যোগ করুন" })}</legend>
          {[...new Map([...existingQuestions, ...checklistItems]
            .map(text => [[...text].slice(0, 80).join(""), text] as const)).values()].map(text => {
            const title = [...text].slice(0, 80).join("");
            const added = draft.sections.some(section => section.title === title);
            return <label key={title} className="flex min-h-11 items-center gap-3">
              <input type="checkbox" className="size-5 shrink-0 accent-pro-primary" checked={added}
                disabled={!added && draft.sections.length >= 12}
                onChange={() => added ? removeExisting(title) : addExisting(text)} />
              <span>{text}</span>
            </label>;
          })}
        </fieldset>}
        <label className="grid gap-1">{t({ en: "Visit name", bn: "সাক্ষাতের নাম" })}
          <input className={input} maxLength={80} readOnly={!premium} value={draft.name} onChange={event => edit({ ...draft, name: event.target.value })} />
        </label>
        {draft.sections.map((section, index) => <fieldset key={section.id} className="grid min-w-0 gap-2 rounded-card border border-pro-border p-3">
          <legend className="px-1">{t({ en: "Section", bn: "বিভাগ" })} {new Intl.NumberFormat(language).format(index + 1)}</legend>
          <label className="grid gap-1">{t({ en: "Section name", bn: "বিভাগের নাম" })}
            <input id={`poth-section-${section.id}`} className={input} maxLength={80} readOnly={!premium} value={section.title}
              aria-describedby="poth-reorder-hint"
              onKeyDown={event => {
                if (!premium || !event.altKey) return;
                if (event.key === "ArrowUp" && index > 0) { event.preventDefault(); reorder(index, -1); }
                if (event.key === "ArrowDown" && index < draft.sections.length - 1) { event.preventDefault(); reorder(index, 1); }
              }}
              onChange={event => edit({ ...draft, sections: draft.sections.map(item => item.id === section.id ? { ...item, title: event.target.value } : item) })} />
          </label>
          <label className="grid gap-1">{t({ en: "Personal questions and preparation notes", bn: "ব্যক্তিগত প্রশ্ন ও প্রস্তুতির নোট" })}
            <textarea className={input} rows={3} maxLength={1500} value={section.notes} onChange={event => edit({ ...draft, sections: draft.sections.map(item => item.id === section.id ? { ...item, notes: event.target.value } : item) })} />
          </label>
          {premium && <div className="flex flex-wrap gap-2">
            <AppButton size="sm" variant="secondary" disabled={index === 0} onClick={() => reorder(index, -1)}>{t({ en: "Move up", bn: "উপরে নিন" })}</AppButton>
            <AppButton size="sm" variant="secondary" disabled={index === draft.sections.length - 1} onClick={() => reorder(index, 1)}>{t({ en: "Move down", bn: "নিচে নিন" })}</AppButton>
            <AppButton size="sm" variant="secondary" onClick={() => setConfirm({ label: t({ en: "Remove this section and its notes from the draft?", bn: "খসড়া থেকে বিভাগ ও নোট সরাবেন?" }), run: () => edit({ ...draft, sections: draft.sections.filter(item => item.id !== section.id) }) })}>{t({ en: "Remove section", bn: "বিভাগ সরান" })}</AppButton>
          </div>}
        </fieldset>)}
        <div className="flex flex-wrap gap-2">
          {premium && <AppButton variant="secondary" disabled={draft.sections.length >= 12} onClick={() => edit({ ...draft, sections: [...draft.sections, { id: crypto.randomUUID(), title: "", notes: "" }] })}>{t({ en: "Add section", bn: "বিভাগ যোগ করুন" })}</AppButton>}
          <AppButton disabled={!dirty || !premium} onClick={() => void write({ action: "save", id: draft.id, revision: draft.revision, name: draft.name, sections: draft.sections })}>{t({ en: "Save visit", bn: "সাক্ষাৎ সংরক্ষণ করুন" })}</AppButton>
          <AppButton variant="secondary" aria-expanded={preview} onClick={() => setPreview(!preview)}>{t({ en: "Preview layout", bn: "ছকের পূর্বরূপ" })}</AppButton>
          <AppButton variant="secondary" onClick={() => { setPreview(true); requestAnimationFrame(() => window.print()); }}>{t({ en: "Print layout", bn: "ছক ছাপুন" })}</AppButton>
          {persisted && <AppButton variant="secondary" onClick={() => remove(persisted)}>{t({ en: "Delete visit", bn: "সাক্ষাৎ মুছুন" })}</AppButton>}
        </div>
      </div>}
      {draft && preview && <section aria-labelledby="poth-organizer-preview" className="grid gap-3 rounded-card border border-pro-border bg-pro-surface p-[var(--pro-pad-card)]">
        <h3 id="poth-organizer-preview" className="font-semibold">{draft.name || t({ en: "Untitled visit", bn: "নামহীন সাক্ষাৎ" })}</h3>
        {sample && <p>{t({ en: "Sample (synthetic) — not your real plan.", bn: "নমুনা (কৃত্রিম) — আপনার আসল পরিকল্পনা নয়।" })}</p>}
        {draft.sections.length === 0
          ? <p>{t({ en: "No sections yet. Add a section or pick from your existing questions.", bn: "এখনো বিভাগ নেই। বিভাগ যোগ করুন বা নিজের প্রশ্ন থেকে বেছে নিন।" })}</p>
          : <ol className="grid gap-3">{draft.sections.map((section, index) => <li key={section.id}>
              <p className="font-semibold">{new Intl.NumberFormat(language).format(index + 1)}. {section.title}</p>
              {section.notes && <p className="whitespace-pre-wrap">{section.notes}</p>}
            </li>)}</ol>}
        <p className="text-pro-muted">{dirty
          ? t({ en: "Unsaved changes are session-only until you save during a demo.", bn: "সংরক্ষণ না করা পরিবর্তন ডেমোতে সংরক্ষণের আগ পর্যন্ত শুধু এই সেশনে থাকে।" })
          : t({ en: "Saved to your account. It stays readable and exportable on Free.", bn: "আপনার অ্যাকাউন্টে সংরক্ষিত। ফ্রি পরিকল্পনাতেও পড়া ও রপ্তানি করা যাবে।" })}</p>
      </section>}
      <h3 className="font-semibold">{t({ en: "Saved layouts", bn: "সংরক্ষিত ছক" })}</h3>
      <p>{t({ en: "Layouts store section names and order only. Use generic names. Applying one creates a separate visit with blank notes.", bn: "ছকে শুধু বিভাগের নাম ও ক্রম থাকে। সাধারণ নাম দিন। ছক ব্যবহার করলে খালি নোটসহ আলাদা সাক্ষাৎ তৈরি হবে।" })}</p>
      {rows && !rows.some(row => row.kind === "template") && <p>{t({ en: "No saved layouts yet.", bn: "এখনো ছক সংরক্ষিত নেই।" })}</p>}
      {rows?.some(row => row.kind === "template") && <label className="grid gap-1">{t({ en: "Open a layout", bn: "ছক খুলুন" })}
        <select value={selectedTemplate} className={input} onChange={event => {
          setSelectedTemplate(event.target.value);
          const chosen = rows?.find(row => row.id === event.target.value);
          setSavedName(chosen?.name ?? "");
          setTemplateRevision(chosen?.revision ?? 0);
        }}>
          <option value="">{t({ en: "Choose a layout", bn: "ছক বেছে নিন" })}</option>
          {rows.filter(row => row.kind === "template").map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select>
      </label>}
      {template && <ol className="list-decimal ps-5">{template.sections.map(section => <li key={section.id}>{section.title}</li>)}</ol>}
      {premium && <label className="grid gap-1">{t({ en: "Name for saved layout or new visit", bn: "সংরক্ষিত ছক বা নতুন সাক্ষাতের নাম" })}
        <input className={input} maxLength={80} value={savedName} onChange={event => setSavedName(event.target.value)} />
      </label>}
      <div className="flex flex-wrap gap-2">
        {premium && persisted?.kind === "visit" && !dirty && <AppButton variant="secondary" onClick={() => act("template", persisted.id)}>{t({ en: "Save as reusable layout", bn: "পুনর্ব্যবহারযোগ্য ছক সংরক্ষণ করুন" })}</AppButton>}
        {template && <>
          {premium && <>
            <AppButton onClick={() => choose(() => act("apply", template.id))}>{t({ en: "Apply to a new visit", bn: "নতুন সাক্ষাতে ব্যবহার করুন" })}</AppButton>
            <AppButton variant="secondary" onClick={() => void write({ action: "rename", id: template.id, revision: templateRevision, name: savedName })}>{t({ en: "Rename layout", bn: "ছকের নাম বদলান" })}</AppButton>
            <AppButton variant="secondary" onClick={() => act("duplicate", template.id)}>{t({ en: "Duplicate layout", bn: "ছকের অনুলিপি করুন" })}</AppButton>
          </>}
          <AppButton variant="secondary" onClick={() => remove(template)}>{t({ en: "Delete layout", bn: "ছক মুছুন" })}</AppButton>
        </>}
      </div>
    </fieldset>
    <ConfirmDialog open={Boolean(confirm)} busy={busy} title={confirm?.label ?? ""}
      body={t({ en: "Your other saved visits, layouts and basic Poth plan remain available.", bn: "অন্য সংরক্ষিত সাক্ষাৎ, ছক ও পথের প্রাথমিক পরিকল্পনা পাওয়া যাবে।" })}
      confirmLabel={t({ en: "Confirm", bn: "নিশ্চিত করুন" })} cancelLabel={t({ en: "Cancel", bn: "বাতিল করুন" })}
      onClose={() => setConfirm(null)} onConfirm={() => { const run = confirm?.run; setConfirm(null); run?.(); }} />
  </AppCard>;
}
