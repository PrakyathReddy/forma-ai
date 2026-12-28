import assert from "node:assert/strict";
import test from "node:test";
import { moves } from "../src/domain.ts";
import { cycleSeconds, dist, jointArc, studyPose } from "../src/kinematics.ts";

function near(a, b, tolerance = 1e-6) {
  assert.ok(Math.abs(a - b) < tolerance, a + " differs from " + b);
}

test("movement illustrations loop seamlessly with all joints in frame", () => {
  // Other profiles use the per-exercise models tested in library.test.mjs.
  assert.equal(cycleSeconds.length, 9);
  for (const [id, move] of moves.slice(0, cycleSeconds.length).entries()) {
    const first = studyPose(id, 0),
      last = studyPose(id, 1);
    assert.equal(first.front, move.view === "Front");
    assert.ok(cycleSeconds[id] > 0);
    assert.deepEqual(first.legs, last.legs);
    assert.deepEqual(first.arms, last.arms);
    for (let i = 0; i <= 100; i++) {
      const { legs, arms, spine, highlight, scale, floor } = studyPose(
        id,
        i / 100,
      );
      const { angle } = jointArc(highlight);
      assert.ok(angle >= 0 && angle <= 180);
      for (const [x, y] of [...arms.flat(), ...legs.flat(), ...spine]) {
        assert.ok(x > 0 && x < 460 && y > 0 && y < floor);
      }
      // Marching limbs move towards the viewer and shorten in projection.
      if (id === 3) continue;
      for (const [a, b, c] of legs) {
        near(dist(a, b), 64 * scale);
        near(dist(b, c), 62 * scale);
      }
      for (const [a, b, c] of arms) {
        near(dist(a, b), 42 * scale);
        near(dist(b, c), 38 * scale);
      }
      near(dist(...spine), 74 * scale);
    }
  }
});

test("push-up hands, squat feet and the front foot of a lunge stay planted", () => {
  for (const id of [0, 1, 4]) {
    const start = studyPose(id, 0);
    for (let i = 1; i <= 50; i++) {
      const pose = studyPose(id, i / 50);
      assert.deepEqual(pose.legs[1][2], start.legs[1][2]);
      if (id === 1) {
        for (const side of [0, 1])
          assert.deepEqual(pose.arms[side][2], start.arms[side][2]);
        near(dist(pose.legs[1][2], pose.arms[1][0]), 200 * pose.scale);
      }
    }
    assert.ok(
      jointArc(start.highlight).angle >
        jointArc(studyPose(id, 0.5).highlight).angle,
    );
  }
});

test("jumping jacks land on both feet, while marching alternates sides", () => {
  for (const t of [0, 0.5, 1]) {
    const pose = studyPose(2, t);
    for (const leg of pose.legs) near(leg[2][1] + 12 * pose.scale, pose.floor);
  }
  for (const side of [0, 1]) {
    const pose = studyPose(3, 0.25 + side / 2);
    assert.equal(pose.liftSide, side);
    assert.equal(pose.highlight, pose.legs[side]);
    assert.ok(pose.legs[side][1][1] < pose.legs[1 - side][1][1]);
    near(pose.legs[1 - side][2][1] + 12, pose.floor);
  }
});
