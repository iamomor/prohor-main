"use client";

import { useEffect, useState } from "react";
import { useLanguage } from "@/i18n/use-language";
import { loadWellnessEntries } from "../api";
import { seedDemoData } from "./seed-demo";

/** Shown while the account has no check-ins, or on ?demo=1 for testing. Once she saves her own, it disappears and the page works on her real records. */
export function DemoDataBar({ onSeeded }: { onSeeded: () => void }) {
  const { t } = useLanguage();
  const [empty, setEmpty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  useEffect(() => {
    const asked = new URLSearchParams(window.location.search).get("demo") === "1";
    void loadWellnessEntries().then(entries => setEmpty(asked || entries.length === 0)).catch(() => setEmpty(asked));
  }, []);
  if (!empty) return null;
  async function run() {
    setBusy(true);
    const { failed } = await seedDemoData((done, total) => setProgress(`${done}/${total}`));
    setBusy(false);
    if (failed.length) { setProgress(t({ en: `Some demo records could not be added (${failed.length}).`, bn: `কিছু ডেমো রেকর্ড যোগ করা যায়নি (${failed.length})।` })); return; }
    setEmpty(false);
    onSeeded();
    window.location.reload();
  }
  return (
    <p className="note" style={{ marginTop: 16 }}>
      {t({ en: "This test account has no records yet. ", bn: "এই পরীক্ষামূলক অ্যাকাউন্টে এখনও কোনো রেকর্ড নেই। " })}
      <button type="button" className="link plain sm" disabled={busy} onClick={() => void run()}>{busy ? t({ en: "Adding demo records…", bn: "ডেমো রেকর্ড যোগ হচ্ছে…" }) : t({ en: "Load demo data", bn: "ডেমো ডেটা যোগ করুন" })}</button>
      <span className="xs mu" role="status"> {progress}</span>
    </p>
  );
}
