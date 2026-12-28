import test from "node:test";
import assert from "node:assert/strict";
import { segmentSpeech } from "../src/openMic.ts";
test("continuous speech keeps pre-roll, ignores clicks, respects pauses and rejects truncated instructions", () => {
  const clips = [];
  let starts = 0;
  const push = segmentSpeech(
    () => starts++,
    (x) => clips.push(x),
  );
  const feed = (n, loud = false) => {
    for (let i = 0; i < n; i++)
      push(new Int16Array(640).fill(loud ? 2000 : 0).buffer);
  };
  feed(100);
  feed(2, true);
  feed(100);
  assert.equal(starts, 0);
  feed(8, true);
  feed(11);
  assert.equal(clips.length, 0);
  feed(1);
  assert.equal(clips.length, 1);
  assert.ok(clips[0].length > 20);
  feed(33, true);
  feed(16);
  feed(6, true);
  feed(17);
  assert.equal(clips.length, 2);
  feed(220, true);
  feed(17);
  assert.equal(clips.at(-1), null);
  feed(8, true);
  feed(12);
  assert.equal(clips.length, 4);
  assert.equal(starts, 4);
});

test("a mid-sentence pause cancels early recognition and never commits the fragment", () => {
  const events = [];
  const push = segmentSpeech(
    () => events.push("start"),
    (frames) => events.push(frames?.length ?? "overflow"),
    (frames) => {
      events.push("preview " + frames.length);
      return () => events.push("discard");
    },
  );
  const feed = (n, loud = false) => {
    for (let i = 0; i < n; i++)
      push(new Int16Array(640).fill(loud ? 2000 : 0).buffer);
  };
  feed(35, true);
  feed(7);
  assert.deepEqual(events, ["start", "preview 42"]);
  feed(5, true);
  feed(16);
  assert.equal(events.at(-1), "discard");
  feed(1);
  assert.deepEqual(events, ["start", "preview 42", "discard", 64]);
  feed(6, true);
  feed(12);
  assert.deepEqual(events.slice(-3), ["start", "preview 13", 18]);
  feed(190, true);
  feed(17);
  assert.deepEqual(events.slice(-4), [
    "start",
    "preview 197",
    "discard",
    "overflow",
  ]);
});

test("a trailing fragment leaves one second for more words without splitting the turn", () => {
  const events = [];
  let fragment = true;
  const push = segmentSpeech(
    () => events.push("start"),
    (frames) => events.push(frames.length),
    undefined,
    () => fragment,
  );
  const feed = (n, loud) => {
    for (let i = 0; i < n; i++)
      push(new Int16Array(640).fill(loud ? 2000 : 0).buffer);
  };
  feed(31, true);
  feed(25, false);
  assert.deepEqual(events, ["start"]);
  feed(12, true);
  fragment = false;
  feed(17, false);
  assert.deepEqual(events, ["start", 85]);
});
