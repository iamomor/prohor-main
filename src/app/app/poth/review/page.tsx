import Link from "next/link";
import { notFound } from "next/navigation";
import { PothAccessReviewer } from "@/features/poth/PothAccessReviewer";
import { canReviewPothAccess } from "@/features/poth/reviewer-access";

export default async function PothReviewPage({ searchParams }: { searchParams: Promise<{ place?: string }> }) {
  if (!await canReviewPothAccess()) notFound();
  const { place } = await searchParams;
  const valid = typeof place === "string" && /^(?:dghs|node|way|relation)\/[A-Za-z0-9_-]{1,80}$/.test(place);
  return <section className="mx-auto grid max-w-2xl gap-4 py-4">
    <h1 className="text-2xl font-bold">Poth access evidence review</h1>
    <Link href="/app/poth" className="pro-link">Return to Poth</Link>
    {valid ? <><p>Facility {place}</p><PothAccessReviewer facilityId={place} /></>
      : <p>Open a facility in Poth to select it for review.</p>}
  </section>;
}
