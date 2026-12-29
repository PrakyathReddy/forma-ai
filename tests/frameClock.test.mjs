import test from "node:test";
import assert from "node:assert/strict";
import { watchVideoFrames } from "../src/frameClock.ts";
import { maxFrameGapMs } from "../src/tracker.ts";
import { handTracker } from "../src/hand.ts";

// Separate clocks let us emulate a busy main thread, frame repeats, and a
// camera that stops sending callbacks despite the page remaining active.
function camera(mode = "native") {
  let wall = 0,
    handle = 0,
    pending,
    timer;
  const events = [];
  function request(kind, callback) {
    assert.equal(pending, undefined);
    pending = { kind, callback, id: ++handle };
    return handle;
  }
  function cancel(kind, id) {
    assert.equal(pending.kind, kind);
    assert.equal(pending.id, id);
    pending = undefined;
  }
  const video = {
    readyState: 2,
    videoWidth: 640,
    videoHeight: 480,
    currentTime: 99,
    requestVideoFrameCallback:
      mode === "fallback"
        ? undefined
        : (callback) => {
            if (mode === "unsupported") throw Error("Unsupported stream");
            return request("native", callback);
          },
    cancelVideoFrameCallback: (id) => cancel("native", id),
  };
  const host = {
    performance: { now: () => wall },
    requestAnimationFrame: (callback) => request("raf", callback),
    cancelAnimationFrame: (id) => cancel("raf", id),
    setTimeout(callback, ms) {
      assert.equal(timer, undefined);
      timer = { callback, at: wall + ms, id: ++handle };
      return handle;
    },
    clearTimeout(id) {
      if (id === timer?.id) timer = undefined;
    },
  };
  const stop = watchVideoFrames(
    video,
    (t) => events.push(t),
    () => events.push("stall"),
    host,
  );
  function wait(ms) {
    wall += ms;
    if (timer && wall >= timer.at) {
      const { callback } = timer;
      timer = undefined;
      callback();
    }
  }
  function frame(mediaMs, elapsed = 33, presentedFrames) {
    wall += elapsed;
    const { callback, kind } = pending;
    pending = undefined;
    if (kind === "native")
      callback(wall, { mediaTime: mediaMs / 1000, presentedFrames });
    else {
      video.currentTime = mediaMs / 1000;
      callback(wall);
    }
  }
  function cleanup() {
    const { callback } = pending;
    stop();
    assert.equal(pending, undefined);
    assert.equal(timer, undefined);
    callback(wall, { mediaTime: 123 });
    assert.equal(pending, undefined);
  }
  return { events, video, wait, frame, cleanup };
}

test("native frames retain media timing through inference jitter and duplicate callbacks", () => {
  const { events, video, frame, cleanup } = camera();
  frame(0);
  frame(33.333, 120);
  frame(33.333, 3);
  frame(NaN);
  frame(-5);
  video.readyState = 1;
  frame(40);
  video.readyState = 2;
  video.videoWidth = 0;
  frame(60);
  video.videoWidth = 640;
  frame(66.666, 7);
  cleanup();
  assert.deepEqual(events, [0, 33, 67]);
});

test("missing or unsupported frame callbacks use RAF and ignore repeated media", () => {
  for (const mode of ["fallback", "unsupported"]) {
    const { frame, events, cleanup } = camera(mode);
    frame(50);
    frame(50);
    frame(100);
    cleanup();
    assert.deepEqual(events, [50, 100]);
  }
});

test("a frozen camera reports once, rearms after recovery and never joins a partial rep", () => {
  const { frame, events, wait, cleanup } = camera();
  for (const t of [0, 80, 160, 240]) frame(t);
  wait(maxFrameGapMs); // The initial watchdog wakes before the most recent deadline.
  assert.deepEqual(events, [0, 80, 160, 240]);
  wait(1);
  frame(240);
  wait(2000);
  assert.deepEqual(events, [0, 80, 160, 240, "stall"]);
  frame(320);
  frame(400);
  assert.ok(events[5] - 240 > maxFrameGapMs);
  assert.equal(events[6] - events[5], 80);
  const track = handTracker();
  const reps = events.filter(Number.isFinite).map((t, i) =>
    track(
      {
        categoryName: i === 2 || i === 3 ? "Closed_Fist" : "Open_Palm",
        score: 0.95,
      },
      "Left",
      t,
    ),
  );
  assert.equal(reps[3].step, "reopen");
  assert.equal(reps[5].step, "close");
  assert.equal(
    reps.some((r) => r.rep),
    false,
  );
  wait(maxFrameGapMs + 1);
  assert.equal(events.at(-1), "stall");
  cleanup();
});

test("backward jumps, forward gaps, and late watchdogs interrupt before inference", () => {
  for (const [media, elapsed] of [
    [0, 10],
    [2000, 10],
    [1040, maxFrameGapMs + 1],
  ]) {
    const { frame, events, cleanup } = camera();
    frame(1000);
    frame(media, elapsed);
    frame(media + 40);
    assert.equal(events[1], "stall");
    assert.ok(events[2] - events[0] > maxFrameGapMs);
    assert.equal(events[3] - events[2], 40);
    cleanup();
  }
});

test("zero WebKit timestamps require both a new presentation and an advancing clock", () => {
  const { frame, events, video, cleanup } = camera();
  for (const [count, time] of [
    [1, 0],
    [2, 0.04],
    [2, 0.07],
    [3, 0.08],
    [4, 0.08],
    [5, 0.16],
  ]) {
    video.currentTime = time;
    frame(0, 33, count);
  }
  assert.deepEqual(events, [0, 40, 80, 160]);
  cleanup();
});
