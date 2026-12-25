/** Production feature gates for Jibonrekha.
 *
 * The Bluetooth smartwatch card is a test/preview feature: it stays OFF
 * everywhere (production included) unless explicitly enabled with
 * NEXT_PUBLIC_JIBONREKHA_WATCH_TEST=true. Any other value — unset, "false",
 * "1", "yes" — keeps it off, so a preview flag can never leak into
 * production by being merely present. */
export function smartwatchEnabledFrom(value: string | undefined): boolean {
  return value === "true";
}
