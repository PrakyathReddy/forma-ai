import test from "node:test";
import assert from "node:assert/strict";
import {
  zoomRequest,
  cameraCandidate,
  conflictingZoom,
  fullFrame,
  subjectBounds,
  changeView,
} from "../src/cameraZoom.ts";
test("only explicit zoom requests modify the preview", () => {
  for (const [text, key] of [
    ["Hey Forma, zoom in.", "in"],
    ["Adjust camera", "fit"],
    ["Can you just fix the framing for me?", "fit"],
    ["You need to go back a little.", "out"],
    ["Please pull the camera back a bit", "out"],
    ["Go a bit further back", "out"],
    ["Bring the camera a little closer", "in"],
    ["You're too close", "out"],
    ["Can you widen the shot?", "out"],
    ["Restore the original view", "reset"],
    ["Could you zoom the camera out a little?", "out"],
    ["Fit me in the frame", "fit"],
    ["Zoom out to fit me properly, please", "fit"],
    ["Can you zoom in to fit me in the frame?", "fit"],
    ["Set the camera back to normal", "reset"],
    ["Reset zoom", "reset"],
    ["zoom in చేయి", "in"],
    ["ज़ूम आउट करो", "out"],
  ])
    assert.equal(zoomRequest(text), key);
  for (const text of [
    "Why did you zoom in?",
    "stop",
    "Go back to the previous exercise",
    "My back hurts a little",
    "Do I need to go back a little?",
    "Should I come closer to the camera?",
    "Go back",
    "A little more",
    "Please don't adjust camera",
    "don't zoom in",
    "zoom out and stop",
    "I feel dizzy",
    "zoom out or zoom in",
  ])
    assert.equal(zoomRequest(text), undefined);
});
test("fit uses a single well-framed observation and respects image edges", () => {
  for (const hand of [true, false]) {
    const points = Array.from({ length: hand ? 21 : 33 }, (_, i) => ({
      x: 40 + 5 * i,
      y: 70 + 10 * i,
      visibility: 1,
    }));
    const bounds = subjectBounds(points, 1000, 600, hand);
    const view = changeView(fullFrame, "fit", bounds);
    assert.ok(view.scale > 1 && view.scale <= 3);
    for (const point of points) {
      assert.ok(Math.abs(point.x / 1000 - view.x) * view.scale <= 0.5);
      assert.ok(Math.abs(point.y / 600 - view.y) * view.scale <= 0.5);
    }
    points[0].visibility = 0.1;
    assert.equal(subjectBounds(points, 1000, 600, hand), undefined);
    assert.equal(changeView(view, "fit"), fullFrame);
    assert.equal(changeView(view, "reset"), fullFrame);
  }
});
test("manual crop cannot go beyond the feed or exceed 3x", () => {
  let v = fullFrame;
  for (let i = 0; i < 20; i++) v = changeView(v, "in");
  assert.equal(v.scale, 3);
  for (let i = 0; i < 20; i++) v = changeView(v, "out");
  assert.equal(v, fullFrame);
});

test("relative camera follow-ups and guarded model requests", () => {
  assert.equal(zoomRequest("A little bit more", "out"), "out");
  assert.equal(zoomRequest("the other way", "out"), "in");
  assert.equal(zoomRequest("one more rep", "in"), undefined);
  assert.equal(
    cameraCandidate("Can you give me some extra room in the frame?"),
    true,
  );
  for (const t of [
    "Can I move closer to the camera?",
    "Do not change camera zoom",
    "How can I adjust camera?",
    "Zoom in and then zoom out",
    "Zoom in or zoom out",
    "Move my hips back in the frame",
  ]) {
    assert.equal(cameraCandidate(t), false, t);
  }
  assert.ok(conflictingZoom("Zoom out a bit then zoom in"));
});
