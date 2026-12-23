/**
 * How Shusthota's active shares are grouped for display.
 *
 * A grant is only called a sample/demo share when its stored purpose says
 * so. A grant whose recipient is not among her connected care recipients
 * (no doctor or midwife connected, so Bondhon shows nobody) has no named
 * recipient here — that is stated plainly instead of guessing it is demo
 * data, and it is grouped separately from shares to a named person so a
 * long list of sample/no-recipient shares never buries a real one.
 */
export type ShareGroupKind = "named" | "sample" | "unnamed";

export type GroupableShare = { who: string; purpose: string };

const samplePurposePattern = /fixture|showcase|seeded|demo|sample|নমুনা/i;

export function isSampleSharePurpose(purpose: string): boolean {
  return samplePurposePattern.test(purpose);
}

export function shareGroupKind(share: GroupableShare): ShareGroupKind {
  if (isSampleSharePurpose(share.purpose)) return "sample";
  return share.who.trim() ? "named" : "unnamed";
}

export function groupShares<T extends GroupableShare>(shares: readonly T[]): Record<ShareGroupKind, T[]> {
  const groups: Record<ShareGroupKind, T[]> = { named: [], sample: [], unnamed: [] };
  for (const share of shares) groups[shareGroupKind(share)].push(share);
  return groups;
}
