import { decodeBattery, decodePulse } from "./watch-decoders";

/*
 * Foreground Web Bluetooth connection to a watch the mother chooses herself.
 * Only the standard Heart Rate (0x180D) and Battery (0x180F) services are requested.
 * Nothing here is persisted, logged or sent anywhere: state lives in this object's memory
 * and is cleared on disconnect, expiry, hidden-page grace, account change or unmount.
 */

export const HEART_RATE_SERVICE = 0x180d;
export const HEART_RATE_MEASUREMENT = 0x2a37;
export const BATTERY_SERVICE = 0x180f;
export const BATTERY_LEVEL = 0x2a19;
export const OPTIONAL_SERVICES = [HEART_RATE_SERVICE, BATTERY_SERVICE];

export const LIMITS = {
  /** A GATT connection to a band that is also talking to its phone can take well over 7 s. */
  connectMs: 20_000,
  /** Each service/characteristic step. */
  stepMs: 10_000,
  /** A pulse sample older than this is cleared, not shown. */
  staleMs: 10_000,
  /** After subscribing, wait this long for a first sample before saying none is arriving. */
  firstSampleMs: 20_000,
  /** Documented foreground session lifetime; a deliberate reconnect starts a new one. */
  sessionMs: 30 * 60_000,
  /** The page may be hidden this long (screen lock, app switch) before the session is closed. */
  hiddenGraceMs: 60_000,
} as const;

interface Characteristic extends EventTarget {
  value?: DataView;
  readValue(): Promise<DataView>;
  startNotifications(): Promise<unknown>;
  stopNotifications(): Promise<unknown>;
}

interface GattServer {
  readonly connected: boolean;
  connect(): Promise<GattServer>;
  disconnect(): void;
  getPrimaryService(uuid: number): Promise<{ getCharacteristic(uuid: number): Promise<Characteristic> }>;
}

export interface WatchDevice extends EventTarget {
  readonly name?: string | null;
  readonly gatt?: GattServer;
  forget?(): Promise<void>;
}

type ChooserOptions = { acceptAllDevices: true; optionalServices: number[] };

interface Bluetooth extends EventTarget {
  requestDevice(options: ChooserOptions): Promise<WatchDevice>;
  getAvailability?(): Promise<boolean>;
  getDevices?(): Promise<WatchDevice[]>;
}

/** Whether this page can use Web Bluetooth at all. Never proof the radio is on or a watch is in range. */
export type Support = "supported" | "unsupported" | "insecure" | "policy";
/** A hint from getAvailability(). "unknown" when the API is missing or rejected. */
export type Availability = "unknown" | "available" | "unavailable";

export type FailureReason =
  | "cancelled" // the browser said the chooser was cancelled
  | "no-selection" // chooser closed without a device; the exact reason is not exposed
  | "bluetooth-unavailable" // adapter off, absent or not reachable
  | "denied" // a browser or OS permission refused the request
  | "policy" // Bluetooth disabled for this page by browser/site policy
  | "chooser-open" // a chooser is already open
  | "busy" // the watch or Bluetooth stack is busy (often the companion app)
  | "connect-failed"
  | "timeout"
  | "not-paired"; // the watch rejected the link, often because it requires pairing first

export type EndReason = "user" | "lost" | "hidden" | "expired";

export type MetricIssue = "unavailable" | "denied" | "malformed" | "failed";
export type Pulse =
  | { kind: "sample"; bpm: number; receivedAt: number }
  | { kind: "checking" | "waiting" | "no-data" | "poor-contact" | "stale" | MetricIssue };
export type Battery = { kind: "sample"; percent: number; receivedAt: number } | { kind: "checking" | MetricIssue };

export type ConnectionState =
  | { phase: "ready" }
  | { phase: "blocked"; reason: Exclude<Support, "supported"> }
  | { phase: "choosing" }
  | { phase: "connecting"; device: string | null }
  | { phase: "connected"; device: string | null; pulse: Pulse; battery: Battery }
  | { phase: "disconnected"; reason: EndReason; device: string | null }
  | { phase: "failed"; reason: FailureReason };

/** Live pulse received → "live"; connected but no usable health data yet → "limited". */
export function connectionQuality(state: ConnectionState): "live" | "limited" | "checking" | null {
  if (state.phase !== "connected") return null;
  if (state.pulse.kind === "sample") return "live";
  if (state.pulse.kind === "checking" || state.pulse.kind === "waiting") return "checking";
  return "limited";
}

type BluetoothNavigator = Navigator & { bluetooth?: Bluetooth };
type Policy = { allowsFeature(feature: string): boolean; features?(): string[] };
type PolicyDocument = Document & { permissionsPolicy?: Policy; featurePolicy?: Policy };

function bluetoothOf(): Bluetooth | undefined {
  return (globalThis.navigator as BluetoothNavigator | undefined)?.bluetooth;
}

export function detectSupport(): Support {
  if (!globalThis.window?.isSecureContext) return "insecure";
  const bluetooth = bluetoothOf();
  if (!bluetooth || typeof bluetooth.requestDevice !== "function") return "unsupported";
  const policy = (globalThis.document as PolicyDocument | undefined);
  const allows = policy?.permissionsPolicy ?? policy?.featurePolicy;
  try {
    // allowsFeature() also returns false for a feature this browser build does not know,
    // so only a known-and-disallowed feature counts as a policy block.
    const known = allows?.features ? allows.features().includes("bluetooth") : false;
    if (allows && known && !allows.allowsFeature("bluetooth")) return "policy";
  } catch { /* an unknown feature name is not a refusal */ }
  return "supported";
}

function nameOf(error: unknown) {
  return error instanceof Error ? error.name : "";
}
function textOf(error: unknown) {
  return error instanceof Error ? error.message : "";
}

/** Maps a requestDevice() rejection to the narrowest reason the evidence supports. */
export function chooserFailure(error: unknown): FailureReason {
  const name = nameOf(error);
  const text = textOf(error);
  if (/globally disabled|permissions? policy|feature policy/i.test(text)) return "policy";
  if (/adapter (?:is )?not available|bluetooth (?:is )?(?:turned off|off|disabled|unavailable)|no bluetooth adapter/i.test(text)) return "bluetooth-unavailable";
  if (/permission.*(?:blocked|denied)|not allowed/i.test(text) || name === "NotAllowedError") return "denied";
  if (name === "SecurityError") return /user gesture/i.test(text) ? "denied" : "policy";
  if (/chooser.*already|already.*(?:open|in progress)/i.test(text) || name === "InvalidStateError") return "chooser-open";
  if (name === "NotFoundError" && /cancel/i.test(text)) return "cancelled";
  if (name === "NotFoundError" || name === "AbortError") return "no-selection";
  return "connect-failed";
}

/** Maps a GATT connect/service rejection. */
export function linkFailure(error: unknown): FailureReason {
  const name = nameOf(error);
  const text = textOf(error);
  if (name === "TimeoutError") return "timeout";
  if (name === "SecurityError" || name === "NotAllowedError") return "denied";
  if (/busy|in progress|already connecting/i.test(text)) return "busy";
  if (/auth|pair|bond|encrypt/i.test(text)) return "not-paired";
  return "connect-failed";
}

function metricIssue(error: unknown): MetricIssue {
  const name = nameOf(error);
  if (name === "NotFoundError" || name === "NotSupportedError") return "unavailable";
  if (name === "SecurityError" || name === "NotAllowedError") return "denied";
  return "failed";
}

function bounded<T>(operation: Promise<T>, signal: AbortSignal, timeout?: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = timeout === undefined ? undefined : setTimeout(() => { cleanup(); reject(new DOMException("", "TimeoutError")); }, timeout);
    const onAbort = () => { cleanup(); reject(signal.reason); };
    function cleanup() {
      signal.removeEventListener("abort", onAbort);
      clearTimeout(timer);
    }
    signal.addEventListener("abort", onAbort, { once: true });
    operation.then(value => { cleanup(); resolve(value); }, error => { cleanup(); reject(error); });
    if (signal.aborted) onAbort();
  });
}

// A browser chooser or pending GATT connect cannot be cancelled from script; never stack a second one.
const openChoosers = new WeakSet<Bluetooth>();
const pendingLinks = new WeakSet<GattServer>();

export class WatchConnection {
  private attempt: AbortController | undefined;
  private device: WatchDevice | undefined;
  private hiddenTimer: ReturnType<typeof setTimeout> | undefined;
  private current: ConnectionState = { phase: "ready" };
  private readonly listeners = new Set<(state: ConnectionState) => void>();

  constructor(listener?: (state: ConnectionState) => void) {
    if (listener) this.listeners.add(listener);
  }

  get state() { return this.current; }
  /** The device chosen in this page session, kept in memory only. */
  get hasDevice() { return Boolean(this.device); }

  subscribe(listener: (state: ConnectionState) => void) {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  private set(state: ConnectionState) {
    this.current = state;
    for (const listener of this.listeners) listener(state);
  }

  private get busy() {
    return this.current.phase === "choosing" || this.current.phase === "connecting";
  }

  /** A capability hint. Never awaited by search(); never proof the radio is on. */
  static async availability(): Promise<Availability> {
    const bluetooth = bluetoothOf();
    if (!bluetooth?.getAvailability) return "unknown";
    try {
      return (await bluetooth.getAvailability()) ? "available" : "unavailable";
    } catch {
      return "unknown";
    }
  }

  static watchAvailability(onChange: (value: Availability) => void) {
    const bluetooth = bluetoothOf();
    if (!bluetooth?.addEventListener) return () => {};
    const handler = (event: Event) => {
      const value = (event as Event & { value?: boolean }).value;
      onChange(value === undefined ? "unknown" : value ? "available" : "unavailable");
    };
    bluetooth.addEventListener("availabilitychanged", handler);
    return () => bluetooth.removeEventListener("availabilitychanged", handler);
  }

  /** Previously permitted device handles (not a scan: they may be off or out of range). */
  static async permittedDevices(): Promise<WatchDevice[]> {
    const bluetooth = bluetoothOf();
    if (!bluetooth?.getDevices) return [];
    try { return await bluetooth.getDevices(); } catch { return []; }
  }

  /**
   * Opens the browser's own nearby-device chooser. Must be called directly from a click handler:
   * requestDevice() is invoked before the first await so transient user activation is kept.
   * The chooser is deliberately broad: many watches (HONOR bands among them) do not advertise
   * the Heart Rate service, and an exact-name filter hides renamed or suffixed devices.
   */
  search(): Promise<void> {
    if (this.busy) return Promise.resolve();
    const support = detectSupport();
    if (support !== "supported") {
      this.end();
      this.set({ phase: "blocked", reason: support });
      return Promise.resolve();
    }
    const bluetooth = bluetoothOf()!;
    if (openChoosers.has(bluetooth)) {
      this.set({ phase: "failed", reason: "chooser-open" });
      return Promise.resolve();
    }
    this.end();
    const attempt = new AbortController();
    this.attempt = attempt;
    let choice: Promise<WatchDevice>;
    try {
      choice = bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: OPTIONAL_SERVICES });
    } catch (error) {
      choice = Promise.reject(error);
    }
    openChoosers.add(bluetooth);
    const settled = choice.finally(() => openChoosers.delete(bluetooth));
    this.set({ phase: "choosing" });
    return this.afterChoice(settled, attempt.signal);
  }

  private async afterChoice(choice: Promise<WatchDevice>, signal: AbortSignal) {
    let device: WatchDevice;
    try {
      // The chooser is user-controlled and has no timeout; page visibility changes during it are ignored.
      device = await bounded(choice, signal);
    } catch (error) {
      if (!signal.aborted) {
        this.attempt = undefined;
        this.set({ phase: "failed", reason: chooserFailure(error) });
      }
      return;
    }
    if (signal.aborted) return;
    this.device = device;
    await this.link(device, signal);
  }

  /** Reconnects to the device chosen earlier in this page session, or to a permitted handle. */
  async reconnect(device?: WatchDevice) {
    if (this.busy) return;
    const target = device ?? this.device;
    if (!target) return;
    const support = detectSupport();
    if (support !== "supported") {
      this.set({ phase: "blocked", reason: support });
      return;
    }
    this.end();
    this.device = target;
    const attempt = new AbortController();
    this.attempt = attempt;
    await this.link(target, attempt.signal);
  }

  private async link(device: WatchDevice, signal: AbortSignal) {
    const label = typeof device.name === "string" && device.name.trim() ? device.name.trim().slice(0, 40) : null;
    const gatt = device.gatt;
    if (!gatt) return this.fail(signal, "connect-failed");
    if (pendingLinks.has(gatt)) return this.fail(signal, "busy");

    let pulse: Pulse = { kind: "checking" };
    let battery: Battery = { kind: "checking" };
    let measurement: Characteristic | undefined;
    let staleTimer: ReturnType<typeof setTimeout> | undefined;
    let firstSampleTimer: ReturnType<typeof setTimeout> | undefined;
    let connected = false;
    const publish = () => {
      if (!signal.aborted && connected) this.set({ phase: "connected", device: label, pulse, battery });
    };
    const onLost = () => this.close("lost", signal);
    const onPulse = () => {
      if (signal.aborted) return;
      clearTimeout(staleTimer);
      clearTimeout(firstSampleTimer);
      const reading = decodePulse(measurement?.value);
      pulse = reading.kind === "sample" ? { ...reading, receivedAt: Date.now() } : reading;
      if (pulse.kind === "sample") staleTimer = setTimeout(() => { pulse = { kind: "stale" }; publish(); }, LIMITS.staleMs);
      publish();
    };

    this.set({ phase: "connecting", device: label });
    device.addEventListener("gattserverdisconnected", onLost);
    const expiry = setTimeout(() => this.close("expired", signal), LIMITS.sessionMs);
    signal.addEventListener("abort", () => {
      clearTimeout(expiry);
      clearTimeout(staleTimer);
      clearTimeout(firstSampleTimer);
      device.removeEventListener("gattserverdisconnected", onLost);
      measurement?.removeEventListener("characteristicvaluechanged", onPulse);
      pulse = { kind: "checking" };
      battery = { kind: "checking" };
      try {
        if (measurement && gatt.connected) void measurement.stopNotifications().catch(() => {});
      } finally {
        // Also cancels a connect() still in progress.
        gatt.disconnect();
      }
    }, { once: true });

    try {
      pendingLinks.add(gatt);
      const connection = gatt.connect();
      await bounded(connection.then(server => {
        // A late connect after stop/timeout must not leave a live link behind.
        if (signal.aborted && server.connected) server.disconnect();
      }).finally(() => pendingLinks.delete(gatt)), signal, LIMITS.connectMs);
      signal.throwIfAborted();
      connected = true;
      publish();

      const characteristic = async (service: number, id: number) => {
        const primary = await bounded(gatt.getPrimaryService(service), signal, LIMITS.stepMs);
        signal.throwIfAborted();
        return bounded(primary.getCharacteristic(id), signal, LIMITS.stepMs);
      };

      // Services are inspected one at a time; one missing service does not hide the other.
      try {
        measurement = await characteristic(HEART_RATE_SERVICE, HEART_RATE_MEASUREMENT);
        signal.throwIfAborted();
        measurement.addEventListener("characteristicvaluechanged", onPulse);
        await bounded(measurement.startNotifications(), signal, LIMITS.stepMs);
        signal.throwIfAborted();
        if (pulse.kind === "checking") {
          pulse = { kind: "waiting" };
          firstSampleTimer = setTimeout(() => {
            if (pulse.kind === "waiting") { pulse = { kind: "no-data" }; publish(); }
          }, LIMITS.firstSampleMs);
        }
      } catch (error) {
        if (signal.aborted) throw error;
        measurement?.removeEventListener("characteristicvaluechanged", onPulse);
        measurement = undefined;
        pulse = { kind: nameOf(error) === "TimeoutError" ? "failed" : metricIssue(error) };
      }
      publish();

      try {
        const level = await characteristic(BATTERY_SERVICE, BATTERY_LEVEL);
        signal.throwIfAborted();
        const value = await bounded(level.readValue(), signal, LIMITS.stepMs);
        signal.throwIfAborted();
        const percent = decodeBattery(value);
        battery = percent === null ? { kind: "malformed" } : { kind: "sample", percent, receivedAt: Date.now() };
      } catch (error) {
        if (signal.aborted) throw error;
        battery = { kind: nameOf(error) === "TimeoutError" ? "failed" : metricIssue(error) };
      }
      publish();
    } catch (error) {
      if (signal.aborted) return;
      this.fail(signal, linkFailure(error));
    }
  }

  private fail(signal: AbortSignal, reason: FailureReason) {
    if (signal.aborted) return;
    this.end();
    this.set({ phase: "failed", reason });
  }

  private close(reason: EndReason, signal: AbortSignal) {
    if (signal.aborted) return;
    const device = this.current.phase === "connected" || this.current.phase === "connecting" ? this.current.device : null;
    this.end();
    this.set({ phase: "disconnected", reason, device });
  }

  /** Stops subscriptions and timers, disconnects and invalidates any pending chooser or GATT result. */
  private end() {
    clearTimeout(this.hiddenTimer);
    this.hiddenTimer = undefined;
    this.attempt?.abort();
    this.attempt = undefined;
  }

  /** User-chosen disconnect. The device handle stays in memory for a deliberate reconnect. */
  disconnect() {
    const signal = this.attempt?.signal;
    if (signal && this.current.phase === "connected") return this.close("user", signal);
    const device = this.current.phase === "connecting" ? this.current.device : null;
    const wasConnecting = this.current.phase === "connecting";
    this.end();
    this.set(wasConnecting ? { phase: "disconnected", reason: "user", device } : { phase: "ready" });
  }

  /** Revokes this site's permission for the device where the browser supports it. */
  async forget() {
    const device = this.device;
    this.end();
    this.device = undefined;
    this.set({ phase: "ready" });
    if (device?.forget) {
      try { await device.forget(); return true; } catch { return false; }
    }
    return false;
  }

  get canForget() { return typeof this.device?.forget === "function"; }

  /** Page visibility. The chooser and connection steps are never cut short by it. */
  visibility(hidden: boolean) {
    clearTimeout(this.hiddenTimer);
    this.hiddenTimer = undefined;
    const signal = this.attempt?.signal;
    if (!hidden || !signal || this.current.phase !== "connected") return;
    this.hiddenTimer = setTimeout(() => this.close("hidden", signal), LIMITS.hiddenGraceMs);
  }

  /** Unmount, sign-out, account change or page exit: everything is cleared and nothing is announced. */
  dispose() {
    this.end();
    this.device = undefined;
    this.current = { phase: "ready" };
  }
}
