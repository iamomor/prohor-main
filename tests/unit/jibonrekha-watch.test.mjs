import assert from "node:assert/strict";
import { register } from "node:module";
import { setImmediate as settle } from "node:timers/promises";
import test from "node:test";

register("data:text/javascript,export async function resolve(s,c,n){return n(s.endsWith('/watch-decoders')?s+'.ts':s,c)}");
const { decodePulse, decodeBattery } = await import("../../src/lib/bluetooth/watch-decoders.ts");
const { WatchTest } = await import("../../src/lib/bluetooth/watch-test.ts");
const bytes = (...values) => new DataView(Uint8Array.from(values).buffer);

test("decodes standard pulse formats and rejects malformed lengths", () => {
  for (const [packet, expected] of [
    [[0, 72], { kind: "sample", bpm: 72 }],
    [[1, 3, 1], { kind: "sample", bpm: 259 }],
    [[4, 72], { kind: "poor-contact" }],
    [[6, 72], { kind: "sample", bpm: 72 }],
    [[1, 72], { kind: "malformed" }],
    [[16, 72, 1], { kind: "malformed" }],
    [[24, 72, 1, 2, 3, 4], { kind: "sample", bpm: 72 }],
    [[8, 72, 1], { kind: "malformed" }],
    [[0, 72, 1], { kind: "malformed" }],
    [[], { kind: "malformed" }],
  ]) assert.deepEqual(decodePulse(bytes(...packet)), expected);
  assert.deepEqual(decodePulse(new DataView(Uint8Array.of(255, 0, 72).buffer, 1)), { kind: "sample", bpm: 72 });
  assert.equal(decodeBattery(bytes(0)), 0);
  assert.equal(decodeBattery(bytes(100)), 100);
  assert.equal(decodeBattery(bytes(101)), null);
  assert.equal(decodeBattery(bytes(20, 0)), null);
});

function boundary(t, options = {}) {
  const calls = [];
  const states = [];
  const pulse = Object.assign(new EventTarget(), {
    startNotifications: async () => { calls.push("subscribe"); },
    stopNotifications: async () => { calls.push("unsubscribe"); },
  });
  const device = Object.assign(new EventTarget(), {
    gatt: {
      connected: false,
      async connect() {
        calls.push("connect");
        if (options.connectError) throw options.connectError;
        await options.connect;
        this.connected = true;
        return this;
      },
      disconnect() { calls.push("disconnect"); this.connected = false; },
      async getPrimaryService(uuid) {
        calls.push(uuid);
        if (options.missing?.includes(uuid)) throw new DOMException("", "NotFoundError");
        return { async getCharacteristic(id) {
          calls.push(id);
          return uuid === 0x180d ? pulse : { readValue: async () => bytes(options.battery ?? 0) };
        } };
      },
    },
  });
  const document = Object.assign(new EventTarget(), { hidden: false });
  const browser = options.unsupported ? {} : { bluetooth: { async requestDevice(request) {
    calls.push(request);
    if (options.error) throw options.error;
    await options.choose;
    return device;
  } } };
  for (const [key, value] of Object.entries({ document, window: { isSecureContext: !options.insecure }, navigator: browser })) {
    const before = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => { if (before) Object.defineProperty(globalThis, key, before); else delete globalThis[key]; });
  }
  const session = new WatchTest(state => states.push(state));
  t.after(() => session.stop());
  return {
    session, calls, device, document, state: () => states.at(-1),
    emit(...values) { pulse.value = bytes(...values); pulse.dispatchEvent(new Event("characteristicvaluechanged")); },
    states,
  };
}

test("only opens on request, negotiates standard services sequentially and preserves zero battery", async t => {
  const h = boundary(t);
  assert.deepEqual(h.calls, []);
  const start = h.session.start(false);
  void h.session.start(true);
  await start;
  assert.deepEqual(h.calls, [
    { filters: [{ namePrefix: "HONOR Band 7" }, { services: [0x180d] }], optionalServices: [0x180d, 0x180f] },
    "connect", 0x180d, 0x2a37, "subscribe", 0x180f, 0x2a19,
  ]);
  assert.deepEqual(h.state(), { phase: "connected", pulse: { kind: "waiting" }, battery: { kind: "sample", percent: 0 } });
  h.session.stop("stopped");
  assert.deepEqual(h.calls.slice(-2), ["unsubscribe", "disconnect"]);
  await h.session.start(true);
  assert.deepEqual(h.calls[9], { acceptAllDevices: true, optionalServices: [0x180d, 0x180f] });
});

for (const [label, options, reason] of [
  ["unavailable browser", { unsupported: true }, "unsupported"],
  ["insecure page", { insecure: true }, "insecure"],
  ["permission denial", { error: new DOMException("", "NotAllowedError") }, "denied"],
  ["chooser cancellation", { error: new DOMException("", "NotFoundError") }, "cancelled"],
  ["busy connection", { connectError: new DOMException("GATT operation already in progress", "NetworkError") }, "busy"],
]) {
  test(label, async t => {
    const h = boundary(t, options);
    await h.session.start(false);
    assert.deepEqual(h.state(), { phase: "ended", reason });
  });
}

test("keeps a partial battery result and distinguishes absent and unreadable values", async t => {
  const h = boundary(t, { missing: [0x180d] });
  await h.session.start(false);
  assert.deepEqual(h.state(), { phase: "connected", pulse: { kind: "unavailable" }, battery: { kind: "sample", percent: 0 } });
});

test("distinguishes two unavailable services", async t => {
  const h = boundary(t, { missing: [0x180d, 0x180f] });
  await h.session.start(false);
  assert.deepEqual(h.state(), { phase: "connected", pulse: { kind: "unavailable" }, battery: { kind: "unavailable" } });
});

test("handles malformed readings, skin contact, freshness and disconnect", async t => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 500 });
  const h = boundary(t, { battery: 101 });
  await h.session.start(false);
  assert.equal(h.state().battery.kind, "malformed");
  h.emit(1, 72);
  assert.equal(h.state().pulse.kind, "malformed");
  h.emit(4, 72);
  assert.equal(h.state().pulse.kind, "poor-contact");
  h.emit(0, 72);
  assert.deepEqual(h.state().pulse, { kind: "sample", bpm: 72, receivedAt: 500 });
  t.mock.timers.tick(9_999);
  assert.equal(h.state().pulse.kind, "sample");
  t.mock.timers.tick(1);
  assert.deepEqual(h.state().pulse, { kind: "stale" });
  h.device.gatt.connected = false;
  h.device.dispatchEvent(new Event("gattserverdisconnected"));
  h.emit(0, 81);
  assert.deepEqual(h.state(), { phase: "ended", reason: "lost" });
});

test("clears at the 60-second deadline and times out a hung operation", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const options = {};
  const h = boundary(t, options);
  await h.session.start(false);
  t.mock.timers.tick(60_000);
  assert.deepEqual(h.state(), { phase: "ended", reason: "timeout" });
  options.connect = new Promise(() => {});
  const start = h.session.start(false);
  await settle();
  t.mock.timers.tick(7_000);
  await start;
  assert.deepEqual(h.state(), { phase: "ended", reason: "timeout" });
});

test("ignores a delayed chooser on close and a delayed connection on stop", async t => {
  const chooser = Promise.withResolvers();
  const options = { choose: chooser.promise };
  const h = boundary(t, options);
  const choosing = h.session.start(false);
  h.session.stop();
  chooser.resolve();
  await choosing;
  await settle();
  assert.equal(h.calls.includes("connect"), false);

  const connection = Promise.withResolvers();
  options.connect = connection.promise;
  const connecting = h.session.start(false);
  await settle();
  h.session.stop("stopped");
  await connecting;
  await h.session.start(false);
  assert.deepEqual(h.state(), { phase: "ended", reason: "busy" });
  assert.equal(h.calls.filter(call => call === "connect").length, 1);
  connection.resolve();
  await settle();
  assert.equal(h.device.gatt.connected, false);
  assert.equal(h.calls.includes(0x180d), false);
  await h.session.start(false);
  assert.equal(h.state().phase, "connected");
});

test("allows chooser visibility changes and stops live collection on hide", async t => {
  const h = boundary(t);
  const start = h.session.start(false);
  h.document.hidden = true;
  h.session.hide();
  await settle();
  assert.equal(h.state().phase, "choosing");
  h.document.hidden = false;
  h.document.dispatchEvent(new Event("visibilitychange"));
  await start;
  assert.equal(h.state().phase, "connected");
  h.session.hide();
  assert.deepEqual(h.state(), { phase: "ended", reason: "hidden" });
});
