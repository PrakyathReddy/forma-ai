import assert from "node:assert/strict";
import test from "node:test";
import { framingIssue } from "../src/framing.ts";
import { handTestId } from "../src/domain.ts";

const point = (x, y, visibility = 1) => ({ x, y, visibility });
const issue = (id, points) => framingIssue(id, points, 640, 480);
function limb(first = 23, x = 300, visibility = 1) {
  const points = [];
  for (let i = 0; i < 3; i++)
    points[first + i * 2] = point(x, 200 + i * 100, visibility);
  return points;
}
function standing(spread = 1) {
  const points = [];
  for (const i of [0, 1]) {
    const sign = (1 - 2 * i) * spread;
    points[11 + i] = point(320 + sign * 50, 105);
    points[13 + i] = point(320 + sign * 54, 172);
    points[15 + i] = point(320 + sign * 55, 235);
    points[23 + i] = point(320 + sign * 32, 230);
    points[25 + i] = point(320 + sign * 31, 328);
    points[27 + i] = point(320 + sign * 30, 431);
  }
  return points;
}

test("a clear single limb works with the far side occluded or clipped", () => {
  for (const id of [0, 1, 4]) {
    const first = id === 1 ? 11 : 23;
    const p = limb(first, 2);
    assert.equal(issue(id, p), "center");
    Object.assign(p, limb(first + 1));
    assert.equal(issue(id, p), null);
    p[first].visibility = 0;
    assert.equal(issue(id, p), null);
    p[first + 3] = point(370, 210);
    assert.equal(issue(id, p), null, "a bent pose is a separate check");
    p[first + 5].x = 680;
    assert.equal(issue(id, p), id === 1 ? "arms" : "legs");
  }
});

test("visibility follows the exercise's counter and rejects invalid samples", () => {
  const p = limb(23, 300, 0.7);
  assert.equal(issue(0, p), null);
  p[25].visibility = 0.69;
  assert.equal(issue(0, p), "legs");
  assert.equal(issue(4, p), null);
  p[25].visibility = 0.55;
  assert.equal(issue(4, p), "legs");
  for (const visibility of [undefined, NaN, Infinity, 1.3, -0.5]) {
    p[25].visibility = visibility;
    assert.equal(issue(0, p), "legs");
  }
  p[25] = point(NaN, 290);
  assert.equal(issue(0, p), "legs");
  assert.equal(issue(2, []), "empty");
  assert.equal(issue(3, null), "empty");
  assert.equal(issue(handTestId, standing()), "empty");
  for (const n of [NaN, Infinity, -1, 0]) {
    assert.equal(framingIssue(2, standing(), n, 480), "empty");
    assert.equal(framingIssue(2, standing(), 640, n), "empty");
  }
});

test("the guide distinguishes size, a single edge, and opposing edges", () => {
  const p = limb();
  p[25].y = 204;
  assert.equal(issue(0, p), "closer");
  p[25].y = 220;
  p[27].y = 240;
  assert.equal(issue(0, p), "closer");
  p[27].y = 474;
  assert.equal(issue(0, p), "center");
  p[23].y = 12;
  assert.equal(issue(0, p), "back");
  assert.equal(framingIssue(0, limb(), 480, 640), null);
});

test("front exercises check the relevant joints without requiring a face", () => {
  const p = standing();
  for (const id of [2, 3, 5]) assert.equal(issue(id, p), null);
  p[28].y = 500;
  assert.equal(issue(2, p), "feet");
  assert.equal(issue(3, p), null);
  assert.equal(issue(5, p), null);
  p[25].visibility = 0.2;
  assert.equal(issue(3, p), "knees");
  assert.equal(issue(5, p), null);
  p[13].visibility = 0.55;
  assert.equal(issue(5, p), "upper");
  p[12].visibility = 0;
  assert.equal(issue(3, p), "upper");
});

test("only clear mismatches trigger view guidance", () => {
  for (const id of [2, 3, 5]) {
    assert.equal(issue(id, standing(0.1)), "front");
    assert.equal(issue(id, standing(0.55)), null);
  }
  for (const id of [0, 4, 6, 7, 8]) {
    assert.equal(issue(id, standing()), "side");
    assert.equal(issue(id, standing(0.55)), null);
    const p = standing();
    p[12].visibility = 0.1;
    assert.equal(issue(id, p), null);
  }
});

test("space for the upcoming movement matters even with all joints visible", () => {
  const p = standing();
  p.forEach((pt) => {
    pt.x += 225;
  });
  assert.equal(issue(5, p), "center");
  assert.equal(issue(3, p), null);
  const q = standing();
  q.forEach((pt) => {
    pt.y -= 70;
  });
  assert.equal(issue(2, q), "back");
  assert.equal(issue(5, q), null);
});
