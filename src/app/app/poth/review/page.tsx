import type { Metadata } from "next";
import Link from "next/link";
import { PothAccessReviewer } from "@/features/poth/PothAccessReviewer";
import { PothFacilityClaim } from "@/features/poth/PothFacilityClaim";
import { getPothPlace } from "@/features/poth/discoveryStore";
import { pothReviewPageAccess } from "@/features/poth/reviewer-access";

export const metadata: Metadata = {
  title: "প্রবেশ-তথ্য যাচাই | পথ · Access evidence review | Poth",
  description: "শুধু অনুমোদিত যাচাইকারীদের জন্য। · For authorised Poth reviewers only.",
};

/**
 * Review/claim page. Reviewer membership comes from the database list, not
 * the account role; a provider account can claim/edit/withdraw a facility
 * here even when it is not a reviewer, and only the reviewer parts stay
 * reviewer-only. Note: this route sits inside the mother shell (/app
 * layout), so a supporter/provider reaches the form through /account/poth
 * instead; moving this page under /account needs a shell decision outside Poth.
 */
export default async function PothReviewPage({ searchParams }: { searchParams: Promise<{ place?: string }> }) {
  const status = await pothReviewPageAccess();
  const { place } = await searchParams;
  const valid = typeof place === "string" && /^(?:dghs|node|way|relation)\/[A-Za-z0-9_-]{1,80}$/.test(place);
  const facility = valid ? getPothPlace(place) : null;
  return <section className="mx-auto grid max-w-2xl gap-4 py-4">
    <h1 className="text-2xl font-bold">পথ: প্রবেশ-তথ্য যাচাই · Poth access evidence review</h1>
    <Link href="/app/poth" className="pro-link">পথে ফিরুন · Return to Poth</Link>
    {!status.reviewer && !status.provider ? (
      <p role="status">
        {status.reason === "not-reviewer"
          ? "আপনার অ্যাকাউন্ট পথের যাচাইকারীর তালিকায় নেই, তাই যাচাইয়ের ফর্ম দেখানো হচ্ছে না। যাচাইকারী হতে হলে ডাটাবেস প্রশাসককে আপনার অ্যাকাউন্ট তালিকায় যোগ করতে হবে। · Your account is not listed as a Poth access reviewer, so the review form is not shown. A database administrator must add your account to the reviewer list."
          : status.reason === "signed-out"
            ? "যাচাইয়ের ফর্ম দেখতে সাইন ইন করুন। · Sign in to see the review form."
            : "যাচাইকারীর অনুমতি এখন যাচাই করা যাচ্ছে না। একটু পরে আবার চেষ্টা করুন। · Reviewer access could not be checked right now. Please try again shortly."}
      </p>
    ) : valid ? (
      facility ? (
        <>
          <p>জায়গা · Facility: <strong>{facility.nameBn ?? facility.name}</strong> ({place})</p>
          {status.reviewer
            ? <PothAccessReviewer facilityId={place} facilityName={facility.nameBn ?? facility.name} />
            : <PothFacilityClaim facilityId={place} facilityName={facility.nameBn ?? facility.name} />}
        </>
      ) : (
        <p role="status">
          এই জায়গাটি ({place}) পথের তালিকায় নেই, তাই এর জন্য যাচাইকৃত তথ্য যোগ করা যাবে না। তালিকার ভেতর থেকে একটি জায়গা খুলুন। ·
          This facility ({place}) is not in the Poth directory, so verified evidence cannot be attached to it. Open a facility from the directory.
        </p>
      )
    ) : (
      <p>যাচাই বা সেবাকেন্দ্র দাবির জন্য পথ থেকে একটি জায়গা বাছুন। · Open a facility in Poth to select it for review or a facility claim.</p>
    )}
  </section>;
}
