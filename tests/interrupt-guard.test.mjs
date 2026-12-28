import { setImmediate as tick } from "node:timers/promises";
import test from "node:test";
import assert from "node:assert/strict";
import { interruptGuard } from "../src/interruptGuard.ts";
function feed(guard, loud = 14, silence = 30) {
  const voice = new Int16Array(640).fill(2000).buffer,
    quiet = new ArrayBuffer(1280);
  for (let i = 0; i < loud; i++) guard.push(voice);
  for (let i = 0; i < silence; i++) guard.push(quiet);
}
test("missed turn recheck covers short spoken halts only, never a resume or change", async () => {
  for (const [words, expected] of [
    ["stop", "stop"],
    ["ఆపండి", "stop"],
    ["stop listening", "mute"],
    ["wait", "pause"],
    ["yes"],
    ["keep going"],
    ["don't stop"],
    ["skip squats"],
    ["resume"],
  ]) {
    const calls = [],
      actions = [];
    const g = interruptGuard(
      (d) => actions.push(d),
      async (clip) => {
        calls.push(clip);
        return words;
      },
    );
    feed(g);
    await tick();
    assert.deepEqual(actions, expected ? [expected] : []);
    assert.equal(calls.length, 1);
    const buf = Buffer.from(await calls[0].arrayBuffer());
    assert.equal(buf.readUInt32LE(40), buf.length - 44);
    assert.equal(buf.readUInt32LE(24), 16000);
    assert.equal(buf.readUInt16LE(22), 1);
    assert.ok(buf.length <= 160044);
    g.close();
  }
});
test("no audio leaves on silence, clicks, long continuous noise, delivered speech or closure", async () => {
  let requests = 0;
  const g = interruptGuard(
    () => assert.fail(),
    async () => {
      requests++;
      return "resume";
    },
  );
  feed(g, 0, 250);
  feed(g, 2, 50);
  feed(g, 240, 60);
  feed(g, 14, 4);
  g.received();
  feed(g, 0, 35);
  g.close();
  feed(g);
  await tick();
  assert.equal(requests, 0);
});
test("a late backup stop cannot escape a closed session or overrule a delivered transcript", async () => {
  for (const mode of ["close", "received"]) {
    let pending, signal;
    const actions = [];
    const g = interruptGuard(
      (c) => actions.push(c),
      async (_, s) => {
        signal = s;
        return new Promise((done) => (pending = done));
      },
    );
    feed(g);
    g[mode]();
    assert.ok(signal.aborted);
    pending("stop");
    await tick();
    assert.deepEqual(actions, []);
  }
});
test("a repeated stop is checked even while the previous speech request is slow", async () => {
  const pending = [],
    actions = [];
  const g = interruptGuard(
    (action) => actions.push(action),
    (_, signal) => new Promise((resolve) => pending.push({ signal, resolve })),
  );
  feed(g);
  feed(g);
  assert.equal(pending.length, 2);
  pending[1].resolve("stop");
  await tick();
  assert.deepEqual(actions, ["stop"]);
  assert.ok(pending[0].signal.aborted);
  pending[0].resolve("pause");
  await tick();
  assert.deepEqual(actions, ["stop"]);
  g.close();
});
test("if both speech paths fail, pause without changing the workout", async () => {
  for (const response of [
    async () => "",
    async () => {
      throw Error("offline");
    },
  ]) {
    const actions = [];
    const g = interruptGuard((action) => actions.push(action), response);
    feed(g);
    await tick();
    assert.deepEqual(actions, ["pause"]);
    g.close();
  }
});
test("cancelled backup failures never pause a delivered turn or disrupt a repeated stop", async () => {
  for (const mode of ["received", "close", "retry"]) {
    const actions = [],
      pending = [];
    const g = interruptGuard(
      (action) => actions.push(action),
      () => new Promise((resolve, reject) => pending.push({ resolve, reject })),
    );
    feed(g);
    if (mode === "retry") feed(g);
    else g[mode]();
    pending[0].reject(Error("offline"));
    await tick();
    assert.deepEqual(actions, []);
    if (mode === "retry") {
      pending[1].resolve("stop");
      await tick();
      assert.deepEqual(actions, ["stop"]);
    }
    g.close();
  }
});
test("rechecks are bounded even with multiple unrecognized turns", async () => {
  let attempts = 0;
  const g = interruptGuard(
    () => assert.fail(),
    async () => {
      attempts++;
      return "tell me more";
    },
  );
  for (let i = 0; i < 8; i++) {
    feed(g);
    await tick();
  }
  assert.equal(attempts, 3);
  g.close();
});
