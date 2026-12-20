import { decodeBattery, decodePulse } from "./watch-decoders";

/*
 * Foreground Web Bluetooth connection to a watch the mother chooses herself.
 * Only the standard Heart Rate (0x180D) and Battery (0x180F) services are requested.
 * Measurements and device names are kept in memory and never logged. Measurements
 * are cleared on disconnect, expiry, hidden-page grace, account change or unmount.
 */

export const HEART_RATE_SERVICE = 0x180d;
export const HEART_RATE_MEASUREMENT = 0x2a37;
export const BATTERY_SERVICE = 0x180f;
export const BATTERY_LEVEL = 0x2a19;
export const OPTIONAL_SERVICES = [HEART_RATE_SERVICE, BATTERY_SERVICE];

export const LIMITS = {
  /** Show recovery guidance without ending the browser's request. */
  chooserHelpMs: 15_000,
  recoveryDelayMs: 1_500,
  recoveryAttempts: 3,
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
  | "chooser-open" // an earlier chooser is still pending or the browser says one is open
  | "activation-required"
  | "chooser-failed"
  | "busy" // the watch or Bluetooth stack is busy (often the companion app)
  | "connect-failed"
  | "timeout"
  | "not-paired"; // the watch rejected the link, often because it requires pairing first

export type EndReason = "user" | "lost" | "hidden" | "expired";

export type MetricIssue = "unavailable" | "denied" | "malformed" | "failed" | "timeout";
export type Pulse =
  | { kind: "sample"; bpm: number; receivedAt: number }
  | { kind: "checking" | "waiting" | "no-data" | "poor-contact" | "stale" | "subscription-failed" | MetricIssue };
export type Battery = { kind: "sample"; percent: number; receivedAt: number } | { kind: "checking" | MetricIssue };

export type ConnectionState =
  | { phase: "ready" }
  | { phase: "blocked"; reason: Exclude<Support, "supported"> }
  | { phase: "choosing"; delayed?: true }
  | { phase: "connecting"; device: string | null; recovering?: true }
  | { phase: "connected"; device: string | null; pulse: Pulse; battery: Battery }
  | { phase: "disconnected"; reason: EndReason; device: string | null; retryPending?: true }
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
  if (/user gesture|user activation/i.test(text)) return "activation-required";
  if (/chooser.*already|already.*(?:open|in progress)/i.test(text)) return "chooser-open";
  if (/permission.*(?:blocked|denied)|not allowed/i.test(text) || name === "NotAllowedError" || name === "SecurityError") return "denied";
  if (name === "NotFoundError" && /cancel/i.test(text)) return "cancelled";
  if (name === "NotFoundError" || name === "AbortError") return "no-selection";
  return "chooser-failed";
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

// Timing out our wait does not cancel a browser operation. Reserve the underlying
// server until the browser settles it, even across a disconnect or card remount.
const openChoosers = new WeakSet<Bluetooth>();
const pendingGatt = new WeakSet<GattServer>();

function gattOperation<T>(gatt: GattServer, operation: () => Promise<T>): Promise<T> {
  if (pendingGatt.has(gatt)) return Promise.reject(new DOMException("", "InvalidStateError"));
  pendingGatt.add(gatt);
  return (async () => {
    try { return await operation(); }
    finally { pendingGatt.delete(gatt); }
  })();
}

type Recovery = { deadline: number; number: number };

export class WatchConnection {
  private attempt: AbortController | undefined;
  private device: WatchDevice | undefined;
  private hiddenTimer: ReturnType<typeof setTimeout> | undefined;
  private recoveryAllowed = false;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private retrying = false;
  private traceStart: number | undefined;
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

  // Opt-in timing diagnostics contain only stage names and elapsed milliseconds.
  private beginTrace() {
    if (process.env.NODE_ENV !== "development" || !globalThis.window?.location ||
        new URLSearchParams(window.location.search).get("watchTrace") !== "1") return;
    this.traceStart = performance.now();
  }

  private trace(stage: string) {
    if (this.traceStart !== undefined) console.debug("[PROHOR watch]", stage, Math.round(performance.now() - this.traceStart));
  }

  private set(state: ConnectionState) {
    this.current = state;
    for (const listener of this.listeners) listener(state);
  }

  private get busy() {
    return this.current.phase === "choosing" || this.current.phase === "connecting" || this.recoveryPending;
  }

  get recoveryPending() {
    return this.current.phase === "disconnected" && this.current.retryPending === true;
  }

  setRecoveryAllowed(allowed: boolean) {
    this.recoveryAllowed = allowed;
    if (!allowed) this.cancelRecovery();
  }

  cancelRecovery() {
    if (this.recoveryPending && this.current.phase === "disconnected") {
      clearTimeout(this.retryTimer);
      this.retryTimer = undefined;
      this.set({ phase: "disconnected", reason: "lost", device: this.current.device });
    } else if (this.retrying) {
      const signal = this.attempt?.signal;
      if (signal) this.close("lost", signal);
    }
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
    this.beginTrace();
    this.trace("chooser-requested");
    let choice: Promise<WatchDevice>;
    try {
      choice = bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: OPTIONAL_SERVICES });
    } catch (error) {
      choice = Promise.reject(error);
    }
    openChoosers.add(bluetooth);
    const settled = choice.finally(() => openChoosers.delete(bluetooth));
    this.set({ phase: "choosing" });
    const helpTimer = setTimeout(() => this.set({ phase: "choosing", delayed: true }), LIMITS.chooserHelpMs);
    return this.afterChoice(settled, attempt.signal, helpTimer);
  }

  /** Discard this attempt while the browser retains control of its picker. */
  abandonSearch() {
    if (this.current.phase !== "choosing") return;
    this.end();
    this.set({ phase: "failed", reason: "chooser-open" });
  }

  private async afterChoice(choice: Promise<WatchDevice>, signal: AbortSignal, helpTimer: ReturnType<typeof setTimeout>) {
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
    } finally {
      clearTimeout(helpTimer);
    }
    if (signal.aborted) return;
    this.trace("device-selected");
    this.device = device;
    await this.link(device, signal);
  }

  /** Reconnects to the device chosen earlier in this page session, or to a permitted handle. */
  async reconnect(device?: WatchDevice) {
    return this.resumeDevice(device ?? this.device);
  }

  private async resumeDevice(target: WatchDevice | undefined, recovery?: Recovery) {
    if (this.busy && !recovery) return;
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
    if (!recovery) this.beginTrace();
    this.retrying = Boolean(recovery);
    this.trace(recovery ? `automatic-reconnect-${recovery.number}` : "manual-reconnect");
    await this.link(target, attempt.signal, recovery);
  }

  private async link(device: WatchDevice, signal: AbortSignal, recovery?: Recovery) {
    const deadline = recovery?.deadline ?? Date.now() + LIMITS.sessionMs;
    const label = typeof device.name === "string" && device.name.trim() ? device.name.trim().slice(0, 40) : null;
    const scheduleRecovery = () => {
      const number = (recovery?.number ?? 0) + 1;
      const delay = LIMITS.recoveryDelayMs * 2 ** (number - 1);
      if (signal.aborted || !this.recoveryAllowed || document.hidden ||
          number > LIMITS.recoveryAttempts || deadline - Date.now() <= delay) return false;
      this.end();
      this.retryTimer = setTimeout(() => {
        this.retryTimer = undefined;
        if (!this.recoveryAllowed || document.hidden || Date.now() >= deadline || this.device !== device) {
          this.cancelRecovery();
          return;
        }
        void this.resumeDevice(device, { deadline, number });
      }, delay);
      this.trace(`recovery-scheduled-${number}`);
      this.set({ phase: "disconnected", reason: "lost", device: label, retryPending: true });
      return true;
    };
    const linkFailed = (reason: FailureReason) => {
      this.trace("gatt-" + reason);
      if (recovery && (reason === "busy" || reason === "timeout" || reason === "connect-failed") && scheduleRecovery()) return;
      this.fail(signal, reason);
    };
    const gatt = device.gatt;
    if (!gatt) return linkFailed("connect-failed");
    if (pendingGatt.has(gatt)) return linkFailed("busy");

    let pulse: Pulse = { kind: "checking" };
    let battery: Battery = { kind: "checking" };
    let measurement: Characteristic | undefined;
    let staleTimer: ReturnType<typeof setTimeout> | undefined;
    let firstSampleTimer: ReturnType<typeof setTimeout> | undefined;
    let connected = false;
    let receivedSample = false;
    const publish = () => {
      if (!signal.aborted && connected) this.set({ phase: "connected", device: label, pulse, battery });
    };
    const onLost = () => {
      if (!connected || gatt.connected || signal.aborted) return;
      this.trace("gatt-lost");
      if (!scheduleRecovery()) this.close("lost", signal);
    };
    const onPulse = () => {
      if (signal.aborted) return;
      clearTimeout(staleTimer);
      clearTimeout(firstSampleTimer);
      const reading = decodePulse(measurement?.value);
      pulse = reading.kind === "sample" ? { ...reading, receivedAt: Date.now() } : reading;
      if (pulse.kind === "sample") {
        if (!receivedSample) this.trace("first-valid-sample");
        receivedSample = true;
        staleTimer = setTimeout(() => {
          pulse = { kind: "stale" };
          this.trace("pulse-stale");
          publish();
        }, LIMITS.staleMs);
      }
      publish();
    };

    device.addEventListener("gattserverdisconnected", onLost);
    const expiry = setTimeout(() => this.close("expired", signal), Math.max(0, deadline - Date.now()));
    signal.addEventListener("abort", () => {
      this.trace("gatt-cleanup");
      clearTimeout(expiry);
      clearTimeout(staleTimer);
      clearTimeout(firstSampleTimer);
      device.removeEventListener("gattserverdisconnected", onLost);
      measurement?.removeEventListener("characteristicvaluechanged", onPulse);
      pulse = { kind: "checking" };
      battery = { kind: "checking" };
      // Disconnect invalidates this client's notifications and pending GATT calls.
      // Avoid sending a second GATT operation during teardown.
      try { gatt.disconnect(); } catch { /* the attempt has already been invalidated */ }
    }, { once: true });
    this.set({ phase: "connecting", device: label, ...(recovery ? { recovering: true } : {}) });

    try {
      signal.throwIfAborted();
      this.trace("gatt-connect");
      await bounded(gattOperation(gatt, async () => {
        const server = await gatt.connect();
        // A late connect after stop/timeout must not leave a live link behind.
        if (signal.aborted && server.connected) server.disconnect();
      }), signal, LIMITS.connectMs);
      signal.throwIfAborted();
      if (!gatt.connected) return linkFailed("connect-failed");
      connected = true;
      this.retrying = false;
      this.trace("gatt-connected");
      publish();
      this.visibility(document.hidden);

      const characteristic = async (service: number, id: number) => {
        const metric = service === HEART_RATE_SERVICE ? "pulse" : "battery";
        this.trace(metric + "-service");
        const primary = await bounded(gattOperation(gatt, () => gatt.getPrimaryService(service)), signal, LIMITS.stepMs);
        signal.throwIfAborted();
        this.trace(metric + "-characteristic");
        return bounded(gattOperation(gatt, () => primary.getCharacteristic(id)), signal, LIMITS.stepMs);
      };

      // Services are inspected one at a time; one missing service does not hide the other.
      let subscribing = false;
      try {
        const pulseCharacteristic = await characteristic(HEART_RATE_SERVICE, HEART_RATE_MEASUREMENT);
        signal.throwIfAborted();
        measurement = pulseCharacteristic;
        measurement.addEventListener("characteristicvaluechanged", onPulse);
        subscribing = true;
        this.trace("pulse-subscribe");
        await bounded(gattOperation(gatt, () => pulseCharacteristic.startNotifications()), signal, LIMITS.stepMs);
        signal.throwIfAborted();
        this.trace("pulse-subscribed");
        if (pulse.kind === "checking") {
          pulse = { kind: "waiting" };
          firstSampleTimer = setTimeout(() => {
            if (pulse.kind === "waiting") { pulse = { kind: "no-data" }; this.trace("pulse-no-data"); publish(); }
          }, LIMITS.firstSampleMs);
        }
      } catch (error) {
        if (signal.aborted) throw error;
        measurement?.removeEventListener("characteristicvaluechanged", onPulse);
        measurement = undefined;
        clearTimeout(staleTimer);
        clearTimeout(firstSampleTimer);
        const issue = metricIssue(error);
        pulse = { kind: nameOf(error) === "TimeoutError" ? "timeout" : subscribing && issue === "failed" ? "subscription-failed" : issue };
        this.trace("pulse-" + pulse.kind);
      }
      publish();
      signal.throwIfAborted();

      if (pendingGatt.has(gatt)) {
        battery = { kind: "timeout" };
        this.trace("battery-skipped-pending-gatt");
        publish();
        return;
      }

      try {
        const level = await characteristic(BATTERY_SERVICE, BATTERY_LEVEL);
        signal.throwIfAborted();
        this.trace("battery-read");
        const value = await bounded(gattOperation(gatt, () => level.readValue()), signal, LIMITS.stepMs);
        signal.throwIfAborted();
        const percent = decodeBattery(value);
        battery = percent === null ? { kind: "malformed" } : { kind: "sample", percent, receivedAt: Date.now() };
      } catch (error) {
        if (signal.aborted) throw error;
        battery = { kind: nameOf(error) === "TimeoutError" ? "timeout" : metricIssue(error) };
      }
      this.trace("battery-" + battery.kind);
      publish();
    } catch (error) {
      if (signal.aborted) return;
      linkFailed(linkFailure(error));
    }
  }

  private fail(signal: AbortSignal, reason: FailureReason) {
    if (signal.aborted) return;
    this.trace("connection-" + reason);
    this.end();
    this.set({ phase: "failed", reason });
  }

  private close(reason: EndReason, signal: AbortSignal) {
    if (signal.aborted) return;
    this.trace("ended-" + reason);
    const device = this.current.phase === "connected" || this.current.phase === "connecting" ? this.current.device : null;
    this.end();
    this.set({ phase: "disconnected", reason, device });
  }

  /** Stops subscriptions and timers, disconnects and invalidates any pending chooser or GATT result. */
  private end() {
    clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
    this.retrying = false;
    clearTimeout(this.hiddenTimer);
    this.hiddenTimer = undefined;
    this.attempt?.abort();
    this.attempt = undefined;
  }

  /** User-chosen disconnect. The device handle stays in memory for a deliberate reconnect. */
  disconnect() {
    if (this.recoveryPending && this.current.phase === "disconnected") {
      const device = this.current.device;
      this.end();
      this.set({ phase: "disconnected", reason: "user", device });
      return;
    }
    const signal = this.attempt?.signal;
    if (!signal) return;
    if (this.current.phase === "connected" || this.current.phase === "connecting") return this.close("user", signal);
    this.end();
    this.set({ phase: "ready" });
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
    if (hidden) this.cancelRecovery();
    clearTimeout(this.hiddenTimer);
    this.hiddenTimer = undefined;
    const signal = this.attempt?.signal;
    if (!signal || this.current.phase !== "connected") return;
    this.trace(hidden ? "page-hidden" : "page-visible");
    if (!hidden) return;
    this.hiddenTimer = setTimeout(() => this.close("hidden", signal), LIMITS.hiddenGraceMs);
  }

  /** Unmount, sign-out, account change or page exit: everything is cleared and nothing is announced. */
  dispose() {
    this.recoveryAllowed = false;
    if (this.attempt) this.trace("disposed");
    this.end();
    this.device = undefined;
    this.current = { phase: "ready" };
  }
}
