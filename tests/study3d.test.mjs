import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { moves, handTestId } from "../src/domain.ts";
import { hasStudy3D, studies } from "../src/study3d.ts";
import { figure } from "../src/study3d/geometry.ts";

function read(name) {
  const bytes = readFileSync(
    new URL("../public/study3d/" + name + ".bin", import.meta.url),
  );
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  );
}

test("All nine core illustrations have a local 3D reference and a distinct mistake", () => {
  assert.ok(!hasStudy3D(handTestId));
  assert.ok(!hasStudy3D(-1));
  assert.equal(studies.length, 9);
  assert.deepEqual(
    studies.map((s) => s.name),
    moves.slice(0, studies.length).map((m) => m.slug),
  );
  const body = read("body");
  for (const [id, entry] of studies.entries()) {
    assert.ok(hasStudy3D(id));
    assert.equal(entry.muscles.length, 2);
    const data = figure(id, body, read(entry.name));
    const {
      positions,
      triangles,
      patches: [zone, issue],
    } = data;
    assert.ok(triangles.every((i) => i * 3 < positions.length));
    assert.ok(zone.includes(255) && zone.includes(135) && issue.includes(255));
    let changed = false;
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      data.pose(t, false);
      const reference = positions.slice();
      data.pose(t, true);
      assert.ok(
        positions.every(Number.isFinite) && reference.every(Number.isFinite),
      );
      changed ||= positions.some(
        (x, i) => issue[Math.floor(i / 3)] && Math.abs(x - reference[i]) > 0.01,
      );
    }
    assert.ok(changed, entry.name + " must change the highlighted region");
  }
});

test("The high knees illustration keeps a foot on the ground during both march variants", () => {
  const data = figure(3, read("body"), read(studies[3].name));
  for (const mistake of [false, true]) {
    for (let step = 0; step <= 64; step++) {
      data.pose(step / 64, mistake);
      let lowest = Infinity;
      for (let i = 1; i < data.positions.length; i += 3)
        lowest = Math.min(lowest, data.positions[i]);
      assert.ok(Math.abs(lowest) < 0.005, "Grounded march at step " + step);
    }
  }
});
