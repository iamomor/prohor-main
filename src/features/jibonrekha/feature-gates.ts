/** Production feature gates for Jibonrekha.
 *
 * The Bluetooth smartwatch connect is a shipped feature: it stays ON
 * everywhere (production included) by default, so it can never silently
 * vanish from the health page because an env var is unset. The only way
 * to switch it off is an explicit NEXT_PUBLIC_JIBONREKHA_WATCH_TEST=false
 * kill switch. Server-side sync still reports honestly when its own
 * configuration is missing; this gate only controls visibility. */
export function smartwatchEnabledFrom(value: string | undefined): boolean {
  return value !== "false";
}
