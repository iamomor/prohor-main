import { homepagePreferenceBootstrap } from "@/components/marketing/preference-bootstrap";
import { Brand } from "@/components/ui/Brand";
import { BartaAccessControl } from "@/features/barta/BartaAccessControl";
import { BartaHelpCard } from "@/features/barta/BartaHelpCard";
import { BartaWorkspace } from "@/features/barta/BartaWorkspace";
import type { Metadata } from "next";
import Link from "next/link";
import styles from "@/features/barta/barta-workspace.module.css";

export const metadata: Metadata = {
  title: "Ask Barta",
  description:
    "Ask a general maternal-health education question in Bangla or English.",
};

export default async function AskBartaPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.slice(0, 1200) : "";
  return (
    <>
      <script
        dangerouslySetInnerHTML={{ __html: homepagePreferenceBootstrap }}
      />
      <a
        href="#barta-main"
        className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-pro-bg focus:p-3"
      >
        Skip to Barta
      </a>
      <header className={`${styles.publicHeader} border-b border-pro-border`}>
        <div className="pro-shell flex flex-wrap items-center justify-between gap-4 py-4">
          <Brand />
          <nav
            className="flex max-w-full min-w-0 flex-wrap gap-3"
            aria-label="Barta navigation"
          >
            <Link href="#barta-help" className="pro-btn pro-btn-secondary">
              Help without chat
            </Link>
            <BartaAccessControl />
          </nav>
        </div>
      </header>
      <main id="barta-main" tabIndex={-1} className={styles.page}>

        <BartaWorkspace initialQuestion={query} help={<BartaHelpCard variant="public" />} />
        <details className="pro-note mt-6 max-w-prose space-y-2">
          <summary className="min-h-11 cursor-pointer font-semibold">
            Education only, not a diagnosis · <span lang="bn">শুধু শিক্ষামূলক, রোগ নির্ণয় নয়</span>
          </summary>
          <p>
            <strong>Educational prototype · No sign-in needed.</strong> Sources
            have project reference checks; clinical review is pending. Barta
            cannot diagnose, prescribe, or contact a clinician for you.
          </p>
          <p lang="bn">
            শিক্ষামূলক প্রোটোটাইপ। সাইন ইন করতে হবে না। সূত্র প্রকল্পের পক্ষ
            থেকে যাচাই করা হয়েছে; চিকিৎসাবিষয়ক পর্যালোচনা বাকি আছে। বার্তা রোগ
            নির্ণয়, ওষুধ দেওয়া বা চিকিৎসকের সঙ্গে যোগাযোগ করে না।
          </p>
        </details>
      </main>
    </>
  );
}
