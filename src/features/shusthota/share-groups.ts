/**
 * How Shusthota's active shares are grouped for display.
 *
 * A named recipient always wins over a sample/demo purpose: a share to a
 * named person is grouped (and bulk-stop protected) as named even when its
 * stored purpose is demo wording. Sample precedence put named shares into
 * the bulk-stop group, so "stop the demo shares" stopped named people's
 * shares too. Only a grant with no named recipient can be sample/unnamed,
 * and only those two groups are ever bulk-stopped. A grant whose recipient
 * is not among her connected care recipients has no named recipient here —
 * that is stated plainly instead of guessing it is demo data.
 */
export type ShareGroupKind = "named" | "sample" | "unnamed";

export type GroupableShare = { who: string; purpose: string };

const samplePurposePattern = /fixture|showcase|seeded|demo|sample|নমুনা/i;

export function isSampleSharePurpose(purpose: string): boolean {
  return samplePurposePattern.test(purpose);
}

export function shareGroupKind(share: GroupableShare): ShareGroupKind {
  if (share.who.trim()) return "named";
  return isSampleSharePurpose(share.purpose) ? "sample" : "unnamed";
}

export function groupShares<T extends GroupableShare>(shares: readonly T[]): Record<ShareGroupKind, T[]> {
  const groups: Record<ShareGroupKind, T[]> = { named: [], sample: [], unnamed: [] };
  for (const share of shares) groups[shareGroupKind(share)].push(share);
  return groups;
}

/** One list per named recipient, in the order each first appears. Two people with the same name stay apart by id. */
export function groupByRecipient<T extends { who: string; granteeUserId?: string }>(shares: readonly T[]): T[][] {
  const byPerson = new Map<string, T[]>();
  for (const share of shares) {
    const key = share.granteeUserId ?? share.who;
    byPerson.set(key, [...(byPerson.get(key) ?? []), share]);
  }
  return [...byPerson.values()];
}
