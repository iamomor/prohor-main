import { decodeBattery, decodePulse } from "./watch-decoders";

const HEART_RATE_SERVICE = 0x180d;
const HEART_RATE_MEASUREMENT = 0x2a37;
const BATTERY_SERVICE = 0x180f;
const BATTERY_LEVEL = 0x2a19;
const SESSION_MS = 60_000;
const STALE_MS = 10_000;
const GATT_WAIT_MS = 7_000;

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
  getPrimaryService(uuid: number): Promise<{
    getCharacteristic(uuid: number): Promise<Characteristic>;
  }>;
}

interface WatchDevice extends EventTarget {
  readonly gatt?: GattServer;
}

type ChooserOptions = { optionalServices: number[] } & (
  | { acceptAllDevices: true }
  | { filters: Array<{ namePrefix: string } | { services: number[] }> }
);

interface Bluetooth {
  requestDevice(options: ChooserOptions): Promise<WatchDevice>;
}

type Issue = "denied" | "busy" | "failed";
type MetricIssue = Issue | "unavailable" | "malformed";
type Pulse = { kind: "sample"; bpm: number; receivedAt: number } |
  { kind: "checking" | "waiting" | "poor-contact" | "stale" | MetricIssue };
type Battery = { kind: "sample"; percent: number } | { kind: "checking" | MetricIssue };
type EndReason = "stopped" | "hidden" | "cancelled" | "timeout" | "lost" | "unsupported" | "insecure" | Issue;

export type WatchTestState =
  | { phase: "idle" | "choosing" | "connecting" }
  | { phase: "ended"; reason: EndReason }
  | { phase: "connected"; pulse: Pulse; battery: Battery };

// A browser chooser and a pending GATT connection cannot reliably be cancelled by JS.
const pendingChoosers = new WeakSet<Bluetooth>();
const pendingConnections = new WeakSet<GattServer>();

function nameOf(error: unknown) {
  return error instanceof Error ? error.name : "";
}

function issueOf(error: unknown): Issue {
  const name = nameOf(error);
  if (name === "SecurityError" || name === "NotAllowedError") return "denied";
  if (error instanceof Error && /busy|in progress|already connecting/i.test(error.message)) return "busy";
  return "failed";
}

function metricIssueOf(error: unknown): MetricIssue {
  const name = nameOf(error);
  return name === "NotFoundError" || name === "NotSupportedError" ? "unavailable" : issueOf(error);
}

function abortable<T>(operation: Promise<T>, signal: AbortSignal, timeout?: number): Promise<T> {
  return new Promise((resolve, reject) => {
    signal.addEventListener("abort", onAbort, { once: true });
    const timer = timeout === undefined ? undefined : setTimeout(() => {
      cleanup();
      reject(new DOMException("", "TimeoutError"));
    }, timeout);

    function cleanup() {
      signal.removeEventListener("abort", onAbort);
      clearTimeout(timer);
    }
    function onAbort() {
      cleanup();
      reject(signal.reason);
    }

    operation.then(
      value => { cleanup(); resolve(value); },
      error => { cleanup(); reject(error); },
    );
    if (signal.aborted) onAbort();
  });
}

export class WatchTest {
  private attempt: AbortController | undefined;
  private usingGatt = false;
  private readonly update: (state: WatchTestState) => void;

  constructor(update: (state: WatchTestState) => void) {
    this.update = update;
  }

  stop(reason?: EndReason) {
    this.attempt?.abort();
    this.attempt = undefined;
    this.usingGatt = false;
    if (reason) this.update({ phase: "ended", reason });
  }

  hide() {
    if (this.usingGatt) this.stop("hidden");
  }

  async start(showAll: boolean) {
    if (this.attempt) return;
    if (!window.isSecureContext) return this.stop("insecure");
    const bluetooth = (navigator as Navigator & { bluetooth?: Bluetooth }).bluetooth;
    if (!bluetooth?.requestDevice) return this.stop("unsupported");
    if (pendingChoosers.has(bluetooth)) return this.stop("busy");

    const attempt = new AbortController();
    this.attempt = attempt;
    const { signal } = attempt;
    const end = (reason: EndReason) => { if (!signal.aborted) this.stop(reason); };
    const bounded = <T,>(operation: Promise<T>) => abortable(operation, signal, GATT_WAIT_MS);
    const optionalServices = [HEART_RATE_SERVICE, BATTERY_SERVICE];
    this.update({ phase: "choosing" });

    let device: WatchDevice;
    try {
      pendingChoosers.add(bluetooth);
      // Invoke in the click's call stack, before the first await.
      const choice = bluetooth.requestDevice(showAll
        ? { acceptAllDevices: true, optionalServices }
        : { filters: [{ namePrefix: "HONOR Band 7" }, { services: [HEART_RATE_SERVICE] }], optionalServices });
      device = await abortable(choice.finally(() => pendingChoosers.delete(bluetooth)), signal);
    } catch (error) {
      if (!signal.aborted) {
        pendingChoosers.delete(bluetooth);
        end(nameOf(error) === "NotFoundError" || nameOf(error) === "AbortError" ? "cancelled" : issueOf(error));
      }
      return;
    }
    if (signal.aborted) return;

    const expiry = setTimeout(() => end("timeout"), SESSION_MS);
    signal.addEventListener("abort", () => clearTimeout(expiry), { once: true });

    // Some OS choosers hide the tab. Wait for the foreground before starting GATT.
    if (document.hidden) {
      await new Promise<void>(resolve => {
        function resume() {
          if (document.hidden && !signal.aborted) return;
          document.removeEventListener("visibilitychange", resume);
          signal.removeEventListener("abort", resume);
          resolve();
        }
        document.addEventListener("visibilitychange", resume);
        signal.addEventListener("abort", resume, { once: true });
      });
    }
    if (signal.aborted) return;

    const gatt = device.gatt;
    if (!gatt) return end("failed");
    if (gatt.connected || pendingConnections.has(gatt)) return end("busy");

    let pulse: Pulse = { kind: "checking" };
    let battery: Battery = { kind: "checking" };
    let stale: ReturnType<typeof setTimeout> | undefined;
    let measurement: Characteristic | undefined;
    const publish = () => { if (!signal.aborted) this.update({ phase: "connected", pulse, battery }); };
    const onDisconnect = () => end("lost");
    const onPulse = () => {
      if (signal.aborted) return;
      clearTimeout(stale);
      const reading = decodePulse(measurement?.value);
      pulse = reading.kind === "sample" ? { ...reading, receivedAt: Date.now() } : reading;
      if (pulse.kind === "sample") {
        stale = setTimeout(() => { pulse = { kind: "stale" }; publish(); }, STALE_MS);
      }
      publish();
    };

    this.usingGatt = true;
    this.update({ phase: "connecting" });
    device.addEventListener("gattserverdisconnected", onDisconnect);
    signal.addEventListener("abort", () => {
      clearTimeout(stale);
      device.removeEventListener("gattserverdisconnected", onDisconnect);
      measurement?.removeEventListener("characteristicvaluechanged", onPulse);
      pulse = { kind: "checking" };
      battery = { kind: "checking" };
      try {
        if (measurement && gatt.connected) void measurement.stopNotifications().catch(() => {});
      } finally {
        gatt.disconnect();
      }
    }, { once: true });

    try {
      const connection = gatt.connect();
      pendingConnections.add(gatt);
      await bounded(connection.then(server => {
        if (signal.aborted && server.connected) server.disconnect();
      }).finally(() => pendingConnections.delete(gatt)));
      signal.throwIfAborted();
      publish();

      const characteristic = async (serviceId: number, characteristicId: number) => {
        const service = await bounded(gatt.getPrimaryService(serviceId));
        signal.throwIfAborted();
        return bounded(service.getCharacteristic(characteristicId));
      };

      try {
        const heartRate = await characteristic(HEART_RATE_SERVICE, HEART_RATE_MEASUREMENT);
        signal.throwIfAborted();
        measurement = heartRate;
        measurement.addEventListener("characteristicvaluechanged", onPulse);
        await bounded(measurement.startNotifications());
        signal.throwIfAborted();
        if (pulse.kind === "checking") pulse = { kind: "waiting" };
      } catch (error) {
        if (signal.aborted || nameOf(error) === "TimeoutError") throw error;
        measurement?.removeEventListener("characteristicvaluechanged", onPulse);
        clearTimeout(stale);
        pulse = { kind: metricIssueOf(error) };
      }
      publish();
      signal.throwIfAborted();

      try {
        const level = await characteristic(BATTERY_SERVICE, BATTERY_LEVEL);
        signal.throwIfAborted();
        const value = await bounded(level.readValue());
        signal.throwIfAborted();
        const percent = decodeBattery(value);
        battery = percent === null ? { kind: "malformed" } : { kind: "sample", percent };
      } catch (error) {
        if (signal.aborted || nameOf(error) === "TimeoutError") throw error;
        battery = { kind: metricIssueOf(error) };
      }
      publish();
    } catch (error) {
      end(nameOf(error) === "TimeoutError" ? "timeout" : issueOf(error));
    }
  }
}
