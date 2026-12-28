import test from "node:test";
import assert from "node:assert/strict";
import { measurementNotes } from "../src/measurementNotes.ts";
import { controlMetrics } from "../src/formMetrics.ts";
import {
  profiles,
  scored,
  markerLabel,
  angleLabel,
} from "../src/movementProfiles.ts";
import { mechanicsKey } from "../src/biomechanics.ts";

const sample = {
  start: 165,
  turn: 55,
  finish: 155,
  path: 210,
  side: "left",
  visibility: 94,
};
const note = (t) => Object.fromEntries(measurementNotes(t));

test("the review identifies the joint and vertical marker for every scored profile", () => {
  for (const [id] of profiles.entries()) {
    if (!scored(id)) continue;
    const d = note({ id, metrics: sample });
    assert.ok(d["2D video"].includes("Left " + angleLabel(id).toLowerCase()));
    assert.match(d["2D video"], /165° → 55° → 155°/);
    assert.ok(d.Estimate.includes(markerLabel(id).toLowerCase()));
    assert.match(d.Estimate, /need a calibrated height/);
    assert.equal(!!d["Form check"], !!mechanicsKey(id));
    assert.equal(d["Rep match"], undefined);
    const estimated = note({ id, metrics: { ...sample, cm: 12 } });
    assert.match(estimated.Estimate, /calibrated height scales/);
    assert.deepEqual(Object.keys(note({ id })), ["Count only"]);
  }
});

test("control arithmetic uses the shorter excursion, and repeatability cites the original reference", () => {
  const metrics = controlMetrics(
    6,
    [165, 115, 55, 90, 155].map((degrees, i) => ({ degrees, lean: i * 2 })),
  );
  const t = { id: 6, metrics, number: 10, reference: { first: 3 } };
  const d = note(t);
  assert.equal(metrics.drift, 4);
  assert.match(d["Path score"], /100 × \(2 × 100°\) ÷ \(210° \+ 4° drift\)/);
  assert.equal(d["Rep match"], undefined);
  assert.match(note({ ...t, match: { score: 89 } })["Rep match"], /reps 3–5/);
});

test("one clear rep or uncertain evidence cannot imply a confirmed pattern", () => {
  for (const [id] of profiles.entries()) {
    const key = mechanicsKey(id);
    if (!key) continue;
    const metrics = { ...sample, biomechanics: { key, visibility: 85 } };
    const trial = { id, metrics };
    assert.match(note(trial)["Form check"], /needs a repeated pattern/);
    assert.doesNotMatch(
      note({ ...trial, settledAt: 8 })["Form check"],
      /pattern eased/,
    );
    const confirmed = { ...trial, confirmedAt: 20 };
    assert.match(note(confirmed)["Form check"], /repeated on comparable reps/);
    assert.match(
      note({ ...trial, improvedMechanics: true })["Form check"],
      /pattern eased/,
    );
    for (const missing of [
      { visibility: 79 },
      { biomechanics: undefined },
      { biomechanics: { key, visibility: 79 } },
    ]) {
      const d = note({ ...confirmed, metrics: { ...metrics, ...missing } })[
        "Form check"
      ];
      assert.match(d, /Too little evidence/);
      assert.ok(d.includes(profiles[id].view.toLowerCase() + " view"));
    }
  }
});
