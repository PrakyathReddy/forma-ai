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
