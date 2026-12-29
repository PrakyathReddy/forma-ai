import test from "node:test";
import assert from "node:assert/strict";
import {
  zoomRequest,
  fullFrame,
  subjectBounds,
  changeView,
} from "../src/cameraZoom.ts";
test("only explicit zoom requests modify the preview", () => {
  for (const [text, key] of [
    ["Hey Forma, zoom in.", "in"],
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
