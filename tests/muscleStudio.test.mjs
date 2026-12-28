import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dayOf } from "../src/memory.ts";
import { exampleDetails } from "../src/exampleDetails.ts";
import { sampleLogs } from "../src/progress.ts";
import { ledgerMatches, validTraining } from "../src/training.ts";
import { studies } from "../src/study3d.ts";
import {
  areas,
  exerciseAreas,
  muscleHistory,
  muscleValues,
  normalizeRotation,
} from "../src/muscleStudioData.ts";
import { mapClips, muscleGeometry } from "../src/muscleStudioModel.ts";

const date = new Date(2026, 11, 28, 8).getTime();
const today = dayOf(date);
const row = (id, reps, offset = 0) => ({
  date: date - offset * 86400000,
  seconds: 40,
  sets: 1,
  complete: true,
  camera: 0,
  title: "Exercise",
  exerciseReps: { [id]: reps },
  reps,
});
const index = (name) => areas.findIndex((a) => a.name === name);

test("Body map uses counted exercise detail, once per target, with unknown history kept separate", () => {
  const history = muscleHistory(
    [
      row(5, 15),
      row(2, 20),
      row(7, 6),
      row(8, 5),
      row(0, 11, -1),
      { ...row(6, 14), exerciseReps: undefined },
      { ...row(6, 3), exerciseReps: { 6: 4 } },
    ],
    today,
  );
  const reps = muscleValues(history, "Volume", 2, 0);
  assert.equal(history.groups[index("Shoulders")].reps, 35);
  assert.equal(history.groups[index("Back")].reps, 11);
  assert.equal(history.groups[index("Calves")].reps, 20);
  assert.equal(reps[index("Shoulders")], 1);
  assert.equal(reps[index("Calves")], 20 / 35);
  assert.equal(reps[index("Quads")], null);
  assert.equal(history.unknown, 17);
});

test("Recovery shading is elapsed calendar days divided by the selected interval, and frequency counts distinct training dates", () => {
  const logs = [row(0, 5, 1), row(4, 4, 1), row(3, 9, 3), row(6, 8)];
  const history = muscleHistory(logs, today);
  const quads = index("Quads");
  assert.equal(history.days, 3);
  assert.equal(history.groups[quads].gap, 1);
  assert.equal(muscleValues(history, "Balance", 3, 0)[quads], 2 / 3);
  assert.equal(muscleValues(history, "Balance", 3, 0)[index("Glutes")], 1 / 3);
  const recovery = muscleValues(history, "Recovery", 2, 0);
  assert.equal(recovery[quads], 0.5);
  assert.equal(muscleValues(history, "Recovery", 4, 0)[quads], 0.25);
  assert.equal(recovery[index("Biceps")], 0);
  assert.equal(recovery[index("Hip flexors")], 1);
  assert.equal(recovery[index("Back")], null);
});

const lift = (n, score, side = "left", kg = 10, id = 6, reps = 10) => ({
  ...row(id, reps),
  camera: reps,
  training: [
    {
      reps,
      id,
      kg,
      camera: reps,
      target: reps,
      form: {
        n,
        score,
        side,
        range: 90,
        spread: 5,
        liftMs: 1100,
        lowerMs: 1500,
        holdMs: 0,
        cues: 0,
        resolved: 0,
      },
    },
  ],
});

test("Quality uses scored rep weights, isolates exercise, side and load, and rejects weak coverage", () => {
  const history = muscleHistory(
    [
      lift(8, 70),
      lift(10, 88),
      lift(9, 84, "right"),
      lift(10, 75, "left", 15),
      lift(9, 61, "left", 10, 8),
      lift(7, 96),
      lift(2, 95, "left", 10, 6, 2),
      lift(10, 92, "mixed"),
      lift(10, 93, "left", 0, 2),
    ],
    today,
  );
  assert.equal(history.quality.length, 4);
  assert.deepEqual(history.quality[0], {
    id: 6,
    side: "left",
    n: 18,
    sum: 1440,
    score: 80,
    sets: 2,
    kg: 10,
  });
  const values = muscleValues(history, "Quality", 3, 0);
  assert.equal(values[index("Biceps")], 0.8);
  assert.equal(values[index("Back")], null);
  const none = muscleHistory([row(1, 40)], today);
  assert.equal(none.quality.length, 0);
  assert.ok(muscleValues(none, "Quality", 3, 0).every((x) => x === null));
});

test("Only verified external loads contribute to kg volume", () => {
  const mixed = lift(10, 80);
  mixed.exerciseReps = { 6: 5, 1: 5 };
  const history = muscleHistory(
    [lift(9, 90), lift(9, 90, "left", 0), row(6, 10), mixed],
    today,
  );
  const arm = history.groups[index("Biceps")];
  assert.equal(arm.reps, 35);
  assert.equal(arm.volumeKg, 100);
  assert.equal(arm.loadedReps, 10);
  assert.equal(history.quality.length, 2);
  assert.equal(history.quality[0].sets, 1);
});

test("The shared local 3D model exposes ten selectable regions with valid geometry", () => {
  const asset = (name) =>
    Uint8Array.from(
      readFileSync(
        new URL("../public/study3d/" + name + ".bin", import.meta.url),
      ),
    ).buffer;
  const mesh = muscleGeometry(
    asset("body"),
    mapClips.map((i) => asset(studies[i].name)),
  );
  assert.equal(mesh.points.length, mesh.normals.length);
  assert.ok(mesh.points.every(Number.isFinite));
  assert.ok(mesh.normals.every(Number.isFinite));
  assert.equal(mesh.region.length * 3, mesh.points.length);
  assert.ok(mesh.triangles.every((x) => x < mesh.region.length));
  assert.equal(areas.length, 10);
  assert.ok(exerciseAreas.every((g) => g.length > 0));
  assert.ok(areas.every((_, i) => mesh.region.includes(i + 1)));
  assert.equal(normalizeRotation(195), -165);
  assert.equal(normalizeRotation(-735), -15);
});

test("Sample 3D and quality views retain their per-set evidence on partial workouts", () => {
  const sample = sampleLogs(today);
  const logs = exampleDetails(sample);
  for (const log of logs) {
    assert.ok(validTraining(log.training, log.reps), log.sessionId);
    assert.ok(
      ledgerMatches(
        log.training.map(({ form, ...s }) => s),
        log.reps,
        log.camera,
        log.sets,
        log.exerciseReps,
      ),
      log.sessionId,
    );
  }
  assert.equal(muscleHistory(logs, today).quality.length, 6);
  assert.ok(sample.every((l) => l.training === undefined));
});
