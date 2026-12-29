import test from "node:test";
import assert from "node:assert/strict";
import { handSlowing, movementCheck } from "../src/movementCheck.ts";
test("two sustained changes in hand timing are needed, even with a quick first rep", () => {
  assert.equal(handSlowing([300, 500, 1150, 1200]), true);
  for (const times of [
    [300, 500, 1300],
    [300, 550, 1400, 610],
    [500, 510, 700, 810],
    [100, 200, 800, 800],
    [500, 520, NaN, 1400],
  ])
    assert.equal(handSlowing(times), false);
});
test("a pause needs continuous neutral evidence and a counted rep, with no repeats", () => {
  const check = movementCheck();
  const events = [];
  let t = 0;
  function run(ms, neutral, count, allowed = true) {
    for (let i = 0; i < ms; i += 100) {
      let reason = check(t, neutral, count, false, allowed);
      if (reason) events.push(reason);
      t += 100;
    }
  }
  run(9000, true, 0);
  run(10000, false, 1);
  run(5000, true, 1);
  t += 2300;
  run(4000, true, 1);
  run(8000, true, 1, false);
  run(6400, true, 1);
  assert.deepEqual(events, []);
  run(35000, true, 1);
  assert.deepEqual(events, ["idle"]);
  run(7500, true, 2);
  assert.deepEqual(events, ["idle", "idle"]);
});
test("a slower return waits for the starting position and backs off across reps", () => {
  const check = movementCheck();
  const events = [];
  for (let t = 0; t < 15000; t += 100) {
    const event = check(t, t >= 500, 4 + Math.floor(t / 3000), true, true);
    if (event) events.push([t, event]);
  }
  assert.deepEqual(events, [[600, "slower"]]);
});
