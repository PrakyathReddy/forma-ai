import { test } from "node:test";
import assert from "node:assert/strict";
import { coachInput, coachReply } from "../coach.mjs";
import {
  curlId,
  handTestId,
  initial,
  languages,
  moves,
  pulldownId,
  rowId,
  validPlan,
} from "../src/domain.ts";
import { buildBackup } from "../src/backup.ts";
import { calibratedTracker } from "../src/calibration.ts";
import { studyPose } from "../src/kinematics.ts";
import { phase } from "../src/tracker.ts";
import { prompts } from "../src/voicePrompts.ts";
import { voiceCommand } from "../src/voiceIntent.ts";
import {
  recover,
  remainingItems,
  startWorkout,
  totalReps,
} from "../src/workout.ts";

const pulls = [curlId, rowId, pulldownId];
const point = (x, y, visibility = 0.95) => ({ x, y, visibility });
function arm(id, t, first = 11) {
  const { arms, legs } = studyPose(id, t);
  const p = [];
  for (const [j, [x, y]] of [...arms[1], ...legs[1]].entries()) {
    p[first + [0, 2, 4, 12, 14, 16][j]] = point(first === 11 ? x : 460 - x, y);
  }
  return p;
}
function feed(id, counting = true) {
  const track = calibratedTracker(id, counting);
  let time = 0;
  return (points, n = 8) =>
    Array.from({ length: n }, () => track(points, (time += 75), 460, 320));
}
const hits = (frames) => frames.filter((f) => f.rep);

for (const id of pulls) {
  test(
    moves[id].name +
      " guide counts one rep on each side and reads the near elbow",
    () => {
      for (const first of [11, 12]) {
        const next = feed(id);
        const frames = [];
        for (let i = 0; i <= 60; i++)
          frames.push(...next(arm(id, i / 60, first), 1));
        assert.equal(hits(frames).length, 1);
        assert.equal(hits(frames)[0].joint, first);
        assert.ok(hits(frames)[0].sample.rangeDeg > 80);
        assert.ok(frames[30].angleDeg < 108);
        assert.ok(frames.at(-1).angleDeg > 154);
      }
    },
  );
  test(
    moves[id].name + " needs a stable start and never joins two different arms",
    () => {
      const start = arm(id, 0);
      const turn = arm(id, 0.5);
      assert.equal(phase(id, start), "ready");
      assert.equal(phase(id, turn), "effort");
      const preview = feed(id, false);
      assert.equal(preview(turn).at(-1).status, "start");
      assert.equal(preview(start).at(-1).status, "ready");
      assert.equal(hits([...preview(turn), ...preview(start)]).length, 0);
      const active = feed(id);
      active(start);
      active(turn);
      assert.equal(hits(active(arm(id, 1, 12))).length, 0);
    },
  );
}

test("a curl works with just the nearer arm, even with the other arm straight", () => {
  const start = arm(curlId, 0).slice(0, 16);
  const turn = arm(curlId, 0.5).slice(0, 16);
  const overhead = arm(pulldownId, 0).slice(0, 16);
  const next = feed(curlId);
  assert.equal(next(overhead).at(-1).status, "start");
  next(start);
  const opposite = arm(curlId, 0, 12);
  assert.equal(next(Object.assign(opposite, turn)).at(-1).joint, 11);
  assert.equal(hits(next(start)).length, 1);
  assert.equal(next(turn.slice(0, 15)).at(-1).status, "arms");
  assert.equal(hits(next(start)).length, 0);
});

test("a curl does not count as a row, including when leaning forward", () => {
  const next = feed(rowId);
  assert.equal(next(arm(curlId, 0)).at(-1).status, "start");
  const start = arm(rowId, 0);
  const bent = arm(rowId, 0);
  bent[15] = point(bent[13].x + 30, bent[13].y - 10);
  next(start);
  next(bent);
  assert.equal(hits(next(start)).length, 0);
  assert.equal(next(start.slice(0, 16)).at(-1).status, "start");
});

test("a standing overhead press or a cropped seat cannot arm a pulldown", () => {
  const next = feed(pulldownId);
  for (const t of [0.5, 0, 0.5, 0]) {
    const p = arm(pulldownId, t);
    p[25] = point(p[23].x, p[23].y + 65);
    assert.ok(next(p).every((f) => f.status === "start" && !f.rep));
  }
  const overhead = arm(pulldownId, 0);
  assert.equal(next(overhead.slice(0, 25)).at(-1).status, "start");
  next(overhead);
  next(arm(pulldownId, 0.5));
  next(overhead.slice(0, 25));
  assert.equal(hits(next(overhead)).length, 0);
});

test("offscreen estimates and a collapsed thigh break a partial rep", () => {
  for (const [id, index] of [
    [curlId, 15],
    [rowId, 23],
    [pulldownId, 25],
  ]) {
    const next = feed(id);
    next(arm(id, 0));
    next(arm(id, 0.5));
    const clipped = arm(id, 0.5);
    clipped[index].x = -2;
    assert.notEqual(next(clipped, 1)[0].status, "ready");
    assert.equal(hits(next(arm(id, 0))).length, 0);
  }
  const p = arm(pulldownId, 0);
  p[25] = point(p[23].x + 1, p[23].y);
  assert.equal(feed(pulldownId)(p).at(-1).status, "start");
});

test("a maximum-length legacy plan recovers to the last rep and excludes hand practice", () => {
  assert.equal(handTestId, 53);
  const plan = {
    title: "Full catalog",
    rounds: 4,
    items: moves.slice(0, 9).map((_, id) => ({ id, reps: 30 })),
  };
  assert.ok(validPlan(plan));
  const last = { ...startWorkout(plan), index: 35, count: 29 };
  assert.equal(totalReps(recover(last, [])), 1079);
  assert.equal(recover({ ...last, banked: 2, adapted: true }, []), null);
  assert.equal(
    validPlan({ ...initial, items: [{ id: handTestId, reps: 1 }] }),
    false,
  );
});

test("equipment only survives prior user selection and compatible limits", () => {
  const plan = {
    title: "Pulls",
    rounds: 1,
    items: pulls.map((id) => ({ id, reps: 5 })),
  };
  const reply = (kind, text, selected = initial) =>
    coachReply(
      coachInput({ text, lang: "en-IN", plan: selected }),
      JSON.stringify({ kind, reply: "OK", plan }),
    );
  const onlyCurl = [plan.items[0]];
  assert.deepEqual(reply("normal", "Give me a routine.").plan.items, onlyCurl);
  assert.deepEqual(reply("backup", "A shorter option.", plan).plan, plan);
  assert.deepEqual(reply("backup", "No equipment.", plan).plan.items, onlyCurl);
  const work = startWorkout(plan);
  const standing = { ...work.limits, standing: true };
  assert.deepEqual(buildBackup(plan, standing).items, plan.items.slice(0, 2));
  assert.deepEqual(remainingItems(work, standing), plan.items.slice(0, 2));
});

test("pull prompts name the exercise in every language and distinguish a change from a stop", () => {
  for (const id of pulls) {
    const work = startWorkout({ ...initial, items: [{ id, reps: 3 }] });
    for (const lang of Object.keys(languages)) {
      const p = prompts(lang);
      assert.ok(p.moves[id] && p.question("ready", work).includes(p.moves[id]));
      assert.ok(p.review(work).includes(p.moves[id]));
      if (lang !== "en-IN") assert.doesNotMatch(p.moves[id], /[a-z]/i);
    }
    const request = "Stop doing " + moves[id].name;
    assert.equal(voiceCommand(request), null);
    assert.equal(voiceCommand(request + " and end the workout"), "stop");
  }
});
