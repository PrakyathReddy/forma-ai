import { mechanicsKey, type MechanicsKey } from "./biomechanics.ts";
import type { Trial } from "./formMetrics.ts";
import { angleLabel, markerLabel, profiles } from "./movementProfiles.ts";

const checks: Record<MechanicsKey, [string, string]> = {
  squat: [
    "Extra torso tilt as your hips rise",
    "shoulder, hip, knee and ankle",
  ],
  pushup: [
    "Change in the shoulder–hip–ankle line",
    "shoulder, elbow, wrist, hip and ankle",
  ],
  curl: [
    "Upper-arm movement relative to the torso",
    "shoulder, elbow, wrist and hip",
  ],
  hinge: ["Knee angle change from the start", "shoulder, hip, knee and ankle"],
  press: [
    "Difference between the two elbow angles",
    "both shoulders, elbows, wrists and hips",
  ],
};

// Use the scalar evidence recorded when the rep finished. Older replays can
// already have been discarded, so their absence cannot explain a missed cue.
function coachingNote(t: Trial) {
  const key = mechanicsKey(t.id);
  if (!key) return;
  const [measure, joints] = checks[key];
  const r = t.metrics;
  if (
    r?.biomechanics?.key !== key ||
    (r.visibility ?? 0) < 80 ||
    r.biomechanics.visibility < 80
  )
    return `Too little evidence for a cue. Keep ${joints} in a steady ${profiles[t.id].view.toLowerCase()} view.`;
  if (t.confirmedAt !== undefined)
    return measure + " repeated on comparable reps.";
  if (t.improvedMechanics)
    return measure + ". The pattern eased on a comparable rep.";
  return measure + ". A cue needs a repeated pattern on two comparable reps.";
}

export function measurementNotes(t: Trial) {
  const r = t.metrics;
  const camera = profiles[t.id].view.toLowerCase();
  if (!r)
    return [
      [
        "Count only",
        `Too little evidence to score both directions. Keep a steady ${camera} view through the whole rep.`,
      ],
    ];
  const marker = markerLabel(t.id).toLowerCase();
  const joint = angleLabel(t.id);
  const side = r.side === "left" ? "Left" : r.side === "right" ? "Right" : "";
  const name = side ? side + " " + joint.toLowerCase() : joint;
  const shorter = Math.min(
    Math.abs(r.start - r.turn),
    Math.abs(r.finish - r.turn),
  );
  const total =
    r.drift === undefined ? r.path + "°" : `(${r.path}° + ${r.drift}° drift)`;
  const notes = [
    [
      "2D video",
      `${name} · ${r.start}° → ${r.turn}° → ${r.finish}°. Phase times use frame timestamps.`,
    ],
    [
      "Estimate",
      r.cm
        ? `Your calibrated height scales vertical ${marker} travel to centimetres.`
        : `Centimetres need a calibrated height, a fixed view and a clear ${marker} path.`,
    ],
    [
      "Path score",
      `100 × (2 × ${shorter}°) ÷ ${total}. We double the smaller angle change and divide by total travel.`,
    ],
  ];
  if (t.match && t.reference)
    notes.push([
      "Rep match",
      `Combines control with range and tempo relative to reps ${t.reference.first}–${t.reference.first + 2}.`,
    ]);
  const cue = coachingNote(t);
  if (cue) notes.push(["Form check", cue]);
  return notes;
}
