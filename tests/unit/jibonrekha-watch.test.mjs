import assert from "node:assert/strict";
import { register } from "node:module";
import { setImmediate as settle } from "node:timers/promises";
import test from "node:test";

register("data:text/javascript,export async function resolve(s,c,n){return n(s.endsWith('/watch-decoders')?s+'.ts':s,c)}");
const { decodePulse, decodeBattery } = await import("../../src/lib/bluetooth/watch-decoders.ts");
const { WatchConnection, LIMITS, chooserFailure, linkFailure, connectionQuality, detectSupport } = await import("../../src/lib/bluetooth/watch-connection.ts");
const bytes = (...values) => new DataView(Uint8Array.from(values).buffer);
const flush = async () => { for (let i = 0; i < 12; i++) await settle(); };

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

/** Synthetic browser boundary. No real device, identifier or reading is involved. */
function boundary(t, options = {}) {
  const calls = [];
  const states = [];
  const pulse = Object.assign(new EventTarget(), {
    startNotifications: async () => {
      calls.push("subscribe");
      await options.subscribe;
      if (options.subscriptionError) throw options.subscriptionError;
    },
  });
  const makeDevice = (name = "Synthetic band") => Object.assign(new EventTarget(), {
    name,
    async forget() { calls.push("forget"); },
    gatt: {
      connected: false,
      connect() {
        if (options.throwLink) throw options.throwLink;
        return this.completeConnect();
      },
      async completeConnect() {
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
  const device = makeDevice();
  const document = Object.assign(new EventTarget(), { hidden: false, ...(options.policyBlocked ? { featurePolicy: { allowsFeature: () => false, features: () => ["bluetooth"] } } : {}) });
  const bluetooth = Object.assign(new EventTarget(), {
    requestDevice(request) {
      calls.push(request);
      if (options.throwSync) throw options.throwSync;
      return (async () => {
        if (options.error) throw options.error;
        await options.choose;
        return device;
      })();
    },
    ...(options.availability === undefined ? {} : { getAvailability: async () => {
      if (options.availability instanceof Error) throw options.availability;
      return options.availability;
    } }),
    ...(options.permitted ? { getDevices: async () => options.permitted.map(makeDevice) } : {}),
  });
  const browser = options.unsupported ? {} : { bluetooth };
  for (const [key, value] of Object.entries({ document, window: { isSecureContext: !options.insecure }, navigator: browser })) {
    const before = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => { if (before) Object.defineProperty(globalThis, key, before); else delete globalThis[key]; });
  }
  const connection = new WatchConnection(state => states.push(state));
  t.after(() => connection.dispose());
  return {
    connection, calls, device, document, bluetooth, states, state: () => states.at(-1),
    emit(...values) { pulse.value = bytes(...values); pulse.dispatchEvent(new Event("characteristicvaluechanged")); },
  };
}

test("search opens the broad native chooser synchronously, without name or service filters", async t => {
  const h = boundary(t);
  assert.deepEqual(h.calls, [], "nothing runs before the click");
  const searching = h.connection.search();
  // requestDevice() must already have been called, before any await, to keep user activation.
  assert.deepEqual(h.calls, [{ acceptAllDevices: true, optionalServices: [0x180d, 0x180f] }]);
  assert.equal(h.state().phase, "choosing");
  void h.connection.search();
  assert.equal(h.calls.length, 1, "a second click while choosing does not stack a chooser");
  await searching;
  assert.deepEqual(h.calls.slice(1), ["connect", 0x180d, 0x2a37, "subscribe", 0x180f, 0x2a19]);
  assert.deepEqual(h.states.map(s => s.phase), ["choosing", "connecting", "connected", "connected", "connected"]);
  assert.deepEqual(h.state(), { phase: "connected", device: "Synthetic band", pulse: { kind: "waiting" }, battery: h.state().battery });
  assert.equal(h.state().battery.kind, "sample");
  assert.equal(h.state().battery.percent, 0, "zero battery is a value, not missing");
  assert.equal(connectionQuality(h.state()), "checking");
});

test("a watch that does not expose heart rate connects with limited data", async t => {
  const h = boundary(t, { missing: [0x180d] });
  await h.connection.search();
  assert.equal(h.state().phase, "connected");
  assert.equal(h.state().pulse.kind, "unavailable");
  assert.equal(h.state().battery.kind, "sample");
  assert.equal(connectionQuality(h.state()), "limited", "battery alone is not health data");
});

test("distinguishes two unavailable services", async t => {
  const h = boundary(t, { missing: [0x180d, 0x180f] });
  await h.connection.search();
  assert.deepEqual([h.state().pulse.kind, h.state().battery.kind], ["unavailable", "unavailable"]);
});

for (const [label, error, reason] of [
  ["explicit cancel", new DOMException("User cancelled the requestDevice() chooser.", "NotFoundError"), "cancelled"],
  ["ambiguous no device", new DOMException("", "NotFoundError"), "no-selection"],
  ["adapter off or absent", new DOMException("Bluetooth adapter not available.", "NotFoundError"), "bluetooth-unavailable"],
  ["permission denied", new DOMException("", "NotAllowedError"), "denied"],
  ["permission blocked", new DOMException("Bluetooth permission has been blocked.", "NotFoundError"), "denied"],
  ["globally disabled", new DOMException("Web Bluetooth API globally disabled.", "NotFoundError"), "policy"],
  ["policy", new DOMException("Access to the feature \"bluetooth\" is disallowed by permissions policy.", "SecurityError"), "policy"],
  ["chooser already open", new DOMException("Chooser already open", "InvalidStateError"), "chooser-open"],
  ["generic browser request failure", new DOMException("", "InvalidStateError"), "chooser-failed"],
]) {
  test(`chooser failure: ${label}`, async t => {
    const h = boundary(t, { error });
    await h.connection.search();
    assert.deepEqual(h.state(), { phase: "failed", reason });
    assert.equal(chooserFailure(error), reason);
  });
}

test("a synchronous requestDevice throw is reported, not thrown", async t => {
  const h = boundary(t, { throwSync: new DOMException("Must be handling a user gesture to show a permission request.", "SecurityError") });
  await h.connection.search();
  assert.deepEqual(h.state(), { phase: "failed", reason: "activation-required" });
});

for (const [label, options, reason] of [
  ["unsupported browser", { unsupported: true }, "unsupported"],
  ["insecure page", { insecure: true }, "insecure"],
  ["permissions policy", { policyBlocked: true }, "policy"],
]) {
  test(`blocked context: ${label}`, async t => {
    const h = boundary(t, options);
    assert.equal(detectSupport(), reason);
    await h.connection.search();
    assert.deepEqual(h.state(), { phase: "blocked", reason });
    assert.deepEqual(h.calls, [], "no chooser in a blocked context");
  });
}

for (const [label, error, reason] of [
  ["busy device", new DOMException("GATT operation already in progress.", "NetworkError"), "busy"],
  ["auth required", new DOMException("Authentication failed.", "NetworkError"), "not-paired"],
  ["generic failure", new DOMException("Connection failed for unknown reason.", "NetworkError"), "connect-failed"],
]) {
  test(`connection failure: ${label}`, async t => {
    const h = boundary(t, { connectError: error });
    await h.connection.search();
    assert.deepEqual(h.state(), { phase: "failed", reason });
    assert.equal(linkFailure(error), reason);
    assert.ok(h.calls.includes("disconnect"), "a failed link is cleaned up");
  });
}

test("getAvailability is only a hint and handles missing, true, false and rejected", async t => {
  for (const [value, expected] of [[undefined, "unknown"], [true, "available"], [false, "unavailable"], [new Error("x"), "unknown"]]) {
    const h = boundary(t, { availability: value });
    assert.equal(await WatchConnection.availability(), expected);
    void h;
  }
  const h = boundary(t, { availability: false });
  const seen = [];
  const stop = WatchConnection.watchAvailability(value => seen.push(value));
  h.bluetooth.dispatchEvent(Object.assign(new Event("availabilitychanged"), { value: true }));
  stop();
  h.bluetooth.dispatchEvent(Object.assign(new Event("availabilitychanged"), { value: false }));
  assert.deepEqual(seen, ["available"]);
  // Reported available does not mean a connection is possible.
  const failing = boundary(t, { availability: true, connectError: new DOMException("", "NetworkError") });
  await failing.connection.search();
  assert.equal(failing.state().phase, "failed");
});

test("handles malformed readings, skin contact, freshness, no data and loss", async t => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 500 });
  const h = boundary(t, { battery: 101 });
  await h.connection.search();
  assert.equal(h.state().battery.kind, "malformed");
  t.mock.timers.tick(LIMITS.firstSampleMs);
  assert.equal(h.state().pulse.kind, "no-data");
  h.emit(1, 72);
  assert.equal(h.state().pulse.kind, "malformed");
  h.emit(4, 72);
  assert.equal(h.state().pulse.kind, "poor-contact");
  h.emit(0, 72);
  assert.deepEqual(h.state().pulse, { kind: "sample", bpm: 72, receivedAt: 500 + LIMITS.firstSampleMs });
  assert.equal(connectionQuality(h.state()), "live");
  t.mock.timers.tick(LIMITS.staleMs - 1);
  assert.equal(h.state().pulse.kind, "sample");
  t.mock.timers.tick(1);
  assert.deepEqual(h.state().pulse, { kind: "stale" });
  h.device.gatt.connected = false;
  h.device.dispatchEvent(new Event("gattserverdisconnected"));
  h.emit(0, 81);
  assert.deepEqual(h.state(), { phase: "disconnected", reason: "lost", device: "Synthetic band" });
});

test("no 60-second cutoff; the documented foreground session expires and a hung connect times out", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const options = {};
  const h = boundary(t, options);
  await h.connection.search();
  t.mock.timers.tick(60_000);
  assert.equal(h.state().phase, "connected", "the Phase 1 test-only 60 s limit is gone");
  t.mock.timers.tick(LIMITS.sessionMs - 60_000);
  assert.deepEqual(h.state(), { phase: "disconnected", reason: "expired", device: "Synthetic band" });

  options.connect = new Promise(() => {});
  const searching = h.connection.search();
  await flush();
  t.mock.timers.tick(LIMITS.connectMs - 1);
  await flush();
  assert.equal(h.state().phase, "connecting");
  t.mock.timers.tick(1);
  await searching;
  assert.deepEqual(h.state(), { phase: "failed", reason: "timeout" });
});

test("disconnect clears readings and a deliberate reconnect needs no new chooser", async t => {
  const h = boundary(t);
  await h.connection.search();
  h.emit(0, 72);
  h.connection.disconnect();
  assert.deepEqual(h.state(), { phase: "disconnected", reason: "user", device: "Synthetic band" });
  assert.equal(h.calls.at(-1), "disconnect");
  h.emit(0, 90);
  assert.equal(h.state().phase, "disconnected", "late notifications are ignored");
  const choosers = h.calls.filter(call => typeof call === "object").length;
  await h.connection.reconnect();
  assert.equal(h.calls.filter(call => typeof call === "object").length, choosers);
  assert.equal(h.state().phase, "connected");
  assert.equal(h.state().pulse.kind, "waiting", "no old value carried into the new session");
});

test("reconnects from a permitted handle returned by getDevices", async t => {
  const h = boundary(t, { permitted: ["Permitted band"] });
  const [handle] = await WatchConnection.permittedDevices();
  await h.connection.reconnect(handle);
  assert.equal(h.state().phase, "connected");
  assert.equal(h.state().device, "Permitted band");
  assert.equal(h.calls.some(call => typeof call === "object"), false, "no chooser opened");
});

test("stop invalidates a late chooser and a late connection", async t => {
  const chooser = Promise.withResolvers();
  const options = { choose: chooser.promise };
  const h = boundary(t, options);
  const choosing = h.connection.search();
  h.connection.disconnect();
  chooser.resolve();
  await choosing;
  await flush();
  assert.equal(h.calls.includes("connect"), false);
  assert.equal(h.state().phase, "ready");

  options.choose = undefined;
  const connection = Promise.withResolvers();
  options.connect = connection.promise;
  const connecting = h.connection.search();
  await flush();
  assert.equal(h.state().phase, "connecting");
  h.connection.disconnect();
  assert.equal(h.state().phase, "disconnected");
  await connecting;
  connection.resolve();
  await flush();
  assert.equal(h.device.gatt.connected, false, "a connect that resolves after stop is disconnected");
  assert.equal(h.calls.includes(0x180d), false);
});

test("chooser visibility changes are ignored; a hidden connected page closes only after the grace period", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const chooser = Promise.withResolvers();
  const h = boundary(t, { choose: chooser.promise });
  const searching = h.connection.search();
  h.connection.visibility(true);
  t.mock.timers.tick(LIMITS.hiddenGraceMs * 2);
  assert.equal(h.state().phase, "choosing");
  h.connection.visibility(false);
  chooser.resolve();
  await searching;
  assert.equal(h.state().phase, "connected");

  h.connection.visibility(true);
  t.mock.timers.tick(LIMITS.hiddenGraceMs - 1);
  h.connection.visibility(false);
  t.mock.timers.tick(LIMITS.hiddenGraceMs);
  assert.equal(h.state().phase, "connected", "returning within the grace period keeps the session");

  h.connection.visibility(true);
  t.mock.timers.tick(LIMITS.hiddenGraceMs);
  assert.deepEqual(h.state(), { phase: "disconnected", reason: "hidden", device: "Synthetic band" });
});

test("a delayed picker stays reserved until settlement; abandonment ignores selection and allows explicit retry", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const chooser = Promise.withResolvers();
  const options = { choose: chooser.promise };
  const h = boundary(t, options);
  const first = h.connection.search();
  t.mock.timers.tick(LIMITS.chooserHelpMs);
  assert.deepEqual(h.state(), { phase: "choosing", delayed: true });
  h.connection.abandonSearch();
  await first;
  await h.connection.search();
  assert.deepEqual(h.state(), { phase: "failed", reason: "chooser-open" });
  assert.equal(h.calls.length, 1);
  chooser.resolve();
  await flush();
  assert.equal(h.calls.includes("connect"), false);
  options.choose = undefined;
  await h.connection.search();
  assert.equal(h.state().phase, "connected");
});

test("a link established while hidden receives the normal background grace period", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const chooser = Promise.withResolvers();
  const h = boundary(t, { choose: chooser.promise });
  const search = h.connection.search();
  h.document.hidden = true;
  h.connection.visibility(true);
  chooser.resolve();
  await search;
  t.mock.timers.tick(LIMITS.hiddenGraceMs - 1);
  assert.equal(h.state().phase, "connected");
  t.mock.timers.tick(1);
  assert.equal(h.state().reason, "hidden");
});

test("a synchronous GATT exception releases the connection for an explicit retry", async t => {
  const options = { throwLink: new DOMException("", "NetworkError") };
  const h = boundary(t, options);
  await h.connection.search();
  assert.equal(h.state().reason, "connect-failed");
  options.throwLink = undefined;
  await h.connection.reconnect();
  assert.equal(h.state().phase, "connected");
});

test("dispose (unmount, account change) disconnects silently and forgets the handle", async t => {
  const h = boundary(t);
  await h.connection.search();
  const count = h.states.length;
  h.connection.dispose();
  assert.equal(h.states.length, count, "no announcement after unmount");
  assert.ok(h.calls.includes("disconnect"));
  assert.equal(h.connection.hasDevice, false);
  h.emit(0, 72);
  h.device.dispatchEvent(new Event("gattserverdisconnected"));
  assert.equal(h.states.length, count);
});

test("forget revokes the site permission where supported", async t => {
  const h = boundary(t);
  await h.connection.search();
  assert.equal(h.connection.canForget, true);
  assert.equal(await h.connection.forget(), true);
  assert.ok(h.calls.includes("forget"));
  assert.deepEqual(h.state(), { phase: "ready" });
  assert.equal(h.connection.hasDevice, false);
});

test("an unknown policy feature is not treated as a block", t => {
  boundary(t);
  Object.defineProperty(globalThis.document, "featurePolicy", { configurable: true, value: { allowsFeature: () => false, features: () => ["camera"] } });
  assert.equal(detectSupport(), "supported");
});

test("a chooser left open by another card reports chooser-open", async t => {
  const chooser = Promise.withResolvers();
  const h = boundary(t, { choose: chooser.promise });
  void h.connection.search();
  const other = new WatchConnection();
  await other.search();
  assert.deepEqual(other.state, { phase: "failed", reason: "chooser-open" });
  chooser.resolve();
  await flush();
});

test("repeat disconnect preserves the reason and makes no additional GATT calls", async t => {
  const h = boundary(t);
  await h.connection.search();
  h.connection.disconnect();
  const calls = h.calls.slice();
  h.connection.disconnect();
  assert.deepEqual(h.state(), { phase: "disconnected", reason: "user", device: "Synthetic band" });
  assert.deepEqual(h.calls, calls);
});

test("an old disconnect event cannot tear down a new connected session", async t => {
  const h = boundary(t);
  await h.connection.search();
  h.connection.disconnect();
  await h.connection.reconnect();
  h.device.dispatchEvent(new Event("gattserverdisconnected"));
  assert.equal(h.state().phase, "connected");
});

test("a rejected pulse subscription still allows the standard battery read", async t => {
  const h = boundary(t, { subscriptionError: new DOMException("", "OperationError") });
  await h.connection.search();
  assert.equal(h.state().pulse.kind, "subscription-failed");
  assert.equal(h.state().battery.kind, "sample");
  h.emit(0, 72);
  assert.equal(h.state().pulse.kind, "subscription-failed", "the failed subscription's listener was removed");
});

test("a timed-out subscription prevents overlapping battery discovery and reconnect until it settles", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let release;
  const h = boundary(t, { subscribe: new Promise(resolve => { release = resolve; }) });
  const searching = h.connection.search();
  await flush();
  assert.ok(h.calls.includes("subscribe"));
  t.mock.timers.tick(LIMITS.stepMs);
  await searching;
  assert.equal(h.state().pulse.kind, "timeout");
  assert.equal(h.state().battery.kind, "timeout");
  assert.ok(!h.calls.includes(0x180f));
  h.connection.disconnect();
  await h.connection.reconnect();
  assert.deepEqual(h.state(), { phase: "failed", reason: "busy" });
  assert.equal(h.calls.filter(call => call === "connect").length, 1);
  release();
  await flush();
  await h.connection.reconnect();
  assert.equal(h.state().battery.kind, "sample");
});

test("a watch can report live pulse without exposing battery", async t => {
  const h = boundary(t, { missing: [0x180f] });
  await h.connection.search();
  h.emit(0, 72);
  assert.equal(h.state().pulse.kind, "sample");
  assert.equal(h.state().battery.kind, "unavailable");
  assert.equal(connectionQuality(h.state()), "live");
});

test("foreground recovery rediscovers services, clears readings and keeps the original deadline", async t => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 100 });
  const h = boundary(t);
  h.connection.setRecoveryAllowed(true);
  await h.connection.search();
  h.emit(0, 72);
  t.mock.timers.tick(60_000);
  h.device.gatt.connected = false;
  h.device.dispatchEvent(new Event("gattserverdisconnected"));
  assert.equal(h.state().retryPending, true);
  h.device.dispatchEvent(new Event("gattserverdisconnected"));
  t.mock.timers.tick(LIMITS.recoveryDelayMs);
  await flush();
  assert.equal(h.state().phase, "connected");
  assert.equal(h.state().pulse.kind, "waiting");
  assert.equal(h.calls.filter(call => call === "connect").length, 2);
  assert.equal(h.calls.filter(call => call === 0x180d).length, 2);
  assert.equal(h.calls.filter(call => call === "subscribe").length, 2);

  await h.connection.reconnect();
  t.mock.timers.tick(LIMITS.sessionMs - LIMITS.recoveryDelayMs - 100);
  h.device.gatt.connected = false;
  h.device.dispatchEvent(new Event("gattserverdisconnected"));
  t.mock.timers.tick(LIMITS.recoveryDelayMs);
  await flush();
  assert.equal(h.state().phase, "connected");
  t.mock.timers.tick(100);
  assert.equal(h.state().reason, "expired");
});

test("recovery can be cancelled while waiting or while GATT is connecting", async t => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 100 });
  const options = {};
  const h = boundary(t, options);
  const lose = () => { h.device.gatt.connected = false; h.device.dispatchEvent(new Event("gattserverdisconnected")); };
  h.connection.setRecoveryAllowed(true);
  await h.connection.search();
  lose();
  h.connection.visibility(true);
  assert.equal(h.state().retryPending, undefined);
  t.mock.timers.tick(LIMITS.recoveryDelayMs);
  assert.equal(h.calls.filter(call => call === "connect").length, 1);

  await h.connection.reconnect();
  lose();
  let release;
  options.connect = new Promise(resolve => { release = resolve; });
  t.mock.timers.tick(LIMITS.recoveryDelayMs);
  await flush();
  assert.equal(h.state().phase, "connecting");
  h.connection.setRecoveryAllowed(false);
  release();
  await flush();
  assert.equal(h.state().reason, "lost");
  assert.equal(h.device.gatt.connected, false);
});

test("transient recovery failures back off exponentially and stop at the session limit", async t => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 100 });
  const h = boundary(t, {});
  h.connection.setRecoveryAllowed(true);
  await h.connection.search();
  h.device.gatt.connected = false;
  const connect = h.device.gatt.connect;
  let attempts = 0;
  h.device.gatt.connect = () => {
    attempts++;
    return Promise.reject(new DOMException("", "NetworkError"));
  };
  h.device.dispatchEvent(new Event("gattserverdisconnected"));
  for (let i = 0; i < LIMITS.recoveryAttempts; i++) {
    t.mock.timers.tick(LIMITS.recoveryDelayMs * 2 ** i - 1);
    await flush();
    assert.equal(attempts, i);
    t.mock.timers.tick(1);
    await flush();
    assert.equal(attempts, i + 1);
  }
  assert.equal(h.state().phase, "failed");
  t.mock.timers.tick(60_000);
  assert.equal(attempts, LIMITS.recoveryAttempts);
  h.device.gatt.connect = connect;
  await h.connection.reconnect();
  assert.equal(h.state().phase, "connected");
});

test("short-lived reconnects consume the same budget and an explicit disconnect cancels a scheduled retry", async t => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 100 });
  const h = boundary(t);
  const lose = () => {
    h.device.gatt.connected = false;
    h.device.dispatchEvent(new Event("gattserverdisconnected"));
  };
  h.connection.setRecoveryAllowed(true);
  await h.connection.search();
  for (let i = 0; i < LIMITS.recoveryAttempts; i++) {
    lose();
    t.mock.timers.tick(LIMITS.recoveryDelayMs * 2 ** i);
    await flush();
    assert.equal(h.state().phase, "connected");
  }
  lose();
  assert.equal(h.state().retryPending, undefined);
  await h.connection.reconnect();
  lose();
  assert.equal(h.state().retryPending, true);
  h.connection.disconnect();
  t.mock.timers.tick(60_000);
  assert.equal(h.state().reason, "user");
  assert.equal(h.calls.filter(call => call === "connect").length, 2 + LIMITS.recoveryAttempts);
});
