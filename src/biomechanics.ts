import type { Trial } from "./formMetrics.ts";
import type { Replay } from "./repReplay.ts";
import { profiles } from "./movementProfiles.ts";
import { comparableCue } from "./repView.ts";
import { angle, type Point } from "./tracker.ts";

// The camera geometry and cues are scoped to these five profiles. Other
// variations retain their existing movement observations and control score.
const checks = {
  squat: ["bodyweight-squat", "Extra tilt on rise", 12],
  pushup: ["push-up", "Body-line shift", 12],
  curl: ["dumbbell-curl", "Upper-arm shift", 12],
  hinge: ["barbell-romanian-deadlift", "Knee bend change", 22],
  press: ["barbell-overhead-press", "Elbow angle gap", 15],
} as const;

export type MechanicsKey = keyof typeof checks;
export function mechanicsKey(id: number): MechanicsKey | undefined {
  const slug = profiles[id]?.slug;
  return (Object.keys(checks) as MechanicsKey[]).find(
    (k) => checks[k][0] === slug,
  );
}

export type Biomechanics = {
  key: MechanicsKey;
  label: string;
  degrees: number;
  visibility: number;
  direction: number;
  // A sustained observation in the local replay, measured from departure.
  window?: { startMs: number; endMs: number };
};
export type MechanicsFeedback = Biomechanics & {
  previousDegrees: number;
  state: "repeated" | "improved";
};

export type MechanicsFrame = {
  t: number;
  value: number;
  visibility: number;
  lengths: number[];
  baseX: number;
  baseY: number;
  scale: number;
  height?: number;
};

const span = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const toDegrees = 180 / Math.PI;

// Keep only scalar geometry. A reliable primary joint is not sufficient to
// infer anything about a less visible joint in the same frame.
export function mechanicsFrame(
  key: MechanicsKey,
  points: Point[],
  joint: number,
  t: number,
  imageHeight: number,
  armLean?: number,
): MechanicsFrame | undefined {
  const s = key === "squat" ? joint - 12 : joint;
  if (s !== 11 && s !== 12) return;
  const shoulder = points[s],
    elbow = points[s + 2],
    wrist = points[s + 4],
    hip = points[s + 12],
    knee = points[s + 14],
    ankle = points[s + 16];
  const involved = [shoulder, hip];
  if (key === "squat" || key === "hinge") involved.push(knee, ankle);
  else involved.push(elbow, wrist);
  if (key === "pushup") involved.push(ankle);
  const opposite = s === 11 ? 12 : 11;
  if (key === "press")
    involved.push(...[0, 2, 4, 12].map((i) => points[opposite + i]));
  if (
    !involved.every(
      (p) =>
        p &&
        (p.visibility ?? 0) >= 0.8 &&
        (p.visibility ?? 0) <= 1 &&
        Number.isFinite(p.x + p.y) &&
        p.x >= 0 &&
        p.y >= 0 &&
        p.y < imageHeight,
    )
  )
    return;
  const visibility = Math.min(...involved.map((p) => p.visibility!));
  const torso = span(shoulder, hip);
  const lengths = [torso];
  if (key === "squat" || key === "hinge")
    lengths.push(span(hip, knee), span(knee, ankle));
  else lengths.push(span(shoulder, elbow), span(elbow, wrist));

  let value: number, height: number | undefined;
  switch (key) {
    case "squat":
      if (shoulder.y >= hip.y || ankle.y <= knee.y) return;
      value = Math.abs(
        Math.atan2(shoulder.x - hip.x, hip.y - shoulder.y) * toDegrees,
      );
      height = ankle.y - hip.y;
      break;
    case "pushup": {
      // Signed bend preserves which way the hip moves through a straight
      // line. The ordinary three-point angle folds back on itself at 180°.
      const ax = hip.x - shoulder.x,
        ay = hip.y - shoulder.y,
        bx = ankle.x - hip.x,
        by = ankle.y - hip.y;
      if (
        ax * bx <= 0 ||
        Math.abs(ax) <= Math.abs(ay) ||
        Math.abs(bx) <= Math.abs(by)
      )
        return;
      lengths.push(span(hip, ankle));
      value = Math.atan2(ax * by - ay * bx, ax * bx + ay * by) * toDegrees;
      break;
    }
    case "curl":
      if (armLean === undefined || hip.y <= shoulder.y || elbow.y <= shoulder.y)
        return;
      value = armLean;
      break;
    case "hinge":
      value = angle(hip, knee, ankle);
      break;
    case "press": {
      const a = points[opposite],
        b = points[opposite + 2],
        c = points[opposite + 4];
      const width = Math.abs(a.x - shoulder.x);
      if (
        width < 0.4 * torso ||
        (a.x - shoulder.x) * (points[opposite + 12].x - hip.x) <= 0
      )
        return;
      lengths.push(width, span(a, b), span(b, c));
      value =
        angle(points[11], points[13], points[15]) -
        angle(points[12], points[14], points[16]);
      break;
    }
  }
  if (
    !Number.isFinite(value) ||
    lengths.some((n) => !Number.isFinite(n) || n < 15)
  )
    return;
  // A turning arm or thigh can shorten in the image without a change
  // in camera distance. Estimate scale from the chain being assessed.
  // For floor-based checks also require a stable foot across the rep.
  const standing = key === "press" || key === "curl";
  const base = standing ? hip : ankle;
  const scale = standing
    ? torso
    : key === "pushup"
      ? torso + span(hip, ankle)
      : torso + span(hip, knee) + span(knee, ankle);
  const stableLengths =
    key === "pushup"
      ? [torso, span(hip, ankle)]
      : key === "squat"
        ? [torso, span(knee, ankle)]
        : lengths;
  return {
    t,
    value,
    visibility,
    lengths: stableLengths,
    height,
    scale,
    baseX: base.x,
    baseY: base.y,
  };
}

const median = (a: number, b: number, c: number) =>
  [a, b, c].sort((x, y) => x - y)[1];

// Largest signed change held continuously for at least 125 ms and three
// samples. Using the minimum throughout the window suppresses isolated
// landmark jumps and avoids giving higher frame rates a larger peak.
function sustained(rows: MechanicsFrame[], deltas: number[]) {
  let high = 0,
    low = 0,
    strength = 0,
    start = 0,
    end = 0,
    enough = false;
  for (let i = 0; i < rows.length - 2; i++) {
    let min = Infinity,
      max = -Infinity;
    for (let j = i; j < rows.length; j++) {
      if (!Number.isFinite(deltas[j])) break;
      min = Math.min(min, deltas[j]);
      max = Math.max(max, deltas[j]);
      if (j - i < 2 || rows[j].t - rows[i].t < 125) continue;
      enough = true;
      high = Math.max(high, min);
      low = Math.min(low, max);
      // The neutral anchor still contributes to the original measurement,
      // but only evidence wholly inside the replay can be highlighted.
      // Retain the earliest supporting interval on a sustained plateau.
      if (i > 0 && Math.max(min, -max) > strength) {
        strength = Math.max(min, -max);
        start = i;
        end = j;
      }
      break;
    }
  }
  if (enough) return { high, low, strength, start, end };
}

export function measureMechanics(
  key: MechanicsKey,
  cycle: { degrees: number; mechanics?: MechanicsFrame }[],
  replay?: Replay,
): Biomechanics | undefined {
  if (cycle.length < 8 || cycle.some((f) => !f.mechanics)) return;
  const rows = cycle.map((f) => f.mechanics!);
  if (
    rows.some(
      ({ t }, i) =>
        !Number.isFinite(t) ||
        (i > 0 && (t <= rows[i - 1].t || t - rows[i - 1].t > 150)),
    )
  )
    return;
  const scale = rows.map((f) => f.scale);
  const smallest = Math.min(...scale);
  if (
    Math.max(...scale) > 1.25 * smallest ||
    rows.some(
      (f) =>
        Math.hypot(f.baseX - rows[0].baseX, f.baseY - rows[0].baseY) >
        0.1 * smallest,
    )
  )
    return;
  // Reject collapsed segments and severe foreshortening in the actual
  // angle. Arm rotation does not determine the hip angle of a push-up.
  const maxRatio = key === "pushup" || key === "squat" ? 1.5 : 1.25;
  for (let i = 0; i < rows[0].lengths.length; i++) {
    const lengths = rows.map((f) => f.lengths[i]);
    if (Math.max(...lengths) > maxRatio * Math.min(...lengths)) return;
    if (
      lengths.some(
        (n, j) =>
          j > 0 &&
          Math.abs(n - lengths[j - 1]) > 0.2 * Math.min(n, lengths[j - 1]),
      )
    )
      return;
  }
  const values = rows.map((f) => f.value);
  let deltas: number[];
  if (key === "squat") {
    // Near the deepest knee bend, require both hip rise relative to the
    // planted ankle and knee extension before evaluating extra torso tilt.
    const knee = cycle.map((f) => f.degrees);
    const bottom = knee.indexOf(Math.min(...knee));
    if (bottom < 1 || bottom >= rows.length - 1) return;
    const tilt = median(values[bottom - 1], values[bottom], values[bottom + 1]);
    const base = rows[bottom];
    deltas = rows.map((f, i) =>
      i > bottom &&
      knee[i] >= knee[bottom] + 5 &&
      f.height! - base.height! >= base.lengths[0] * 0.04
        ? Math.max(0, f.value - tilt)
        : NaN,
    );
  } else if (key === "press") {
    deltas = values;
  } else {
    const start = median(values[0], values[1], values[2]);
    deltas = values.map((v) => v - start);
  }
  const change = sustained(rows, deltas);
  if (!change) return;
  const { high, low } = change;
  const [, label, noise] = checks[key];
  const peak = high >= -low ? high : low;
  // Large changes on both sides are ambiguous for a directional cue.
  const degrees = Math.round(Math.abs(peak));
  const direction =
    !degrees || Math.min(high, -low) >= noise ? 0 : Math.sign(peak);
  const result: Biomechanics = {
    key,
    label,
    degrees,
    direction,
    visibility: Math.round(100 * Math.min(...rows.map((f) => f.visibility))),
  };
  // Match replayBuffer's clock, which starts at the first moving sample.
  // It can retain fewer frames than the full-rate mechanics calculation.
  if (
    replay &&
    direction &&
    Math.round(high) !== Math.round(-low) &&
    change.strength === Math.abs(peak)
  ) {
    const ms = (i: number) => Math.round(rows[i].t - rows[1].t);
    const startMs = ms(change.start),
      endMs = ms(change.end);
    const frames = replay.frames;
    if (
      frames[0]?.ms === 0 &&
      frames.at(-1)?.ms === ms(rows.length - 1) &&
      frames.some((f) => f.ms >= startMs && f.ms <= endMs)
    )
      result.window = { startMs, endMs };
  }
  return result;
}

function validEvidence(trial?: Trial) {
  const m = trial?.metrics,
    e = m?.biomechanics;
  if (
    trial &&
    m &&
    e &&
    e.key === mechanicsKey(trial.id) &&
    m.replay &&
    m.replay.frames.length >= 8 &&
    (m.side === "left" || m.side === "right") &&
    (m.visibility ?? 0) >= 80 &&
    (m.visibility ?? 0) <= 100 &&
    e.visibility >= 80 &&
    e.visibility <= 100 &&
    e.degrees >= 0 &&
    e.degrees <= 180 &&
    m.range >= 15 &&
    m.range <= 180 &&
    (m.fullRange === undefined || (m.fullRange >= 15 && m.fullRange <= 180)) &&
    m.liftMs >= 100 &&
    m.lowerMs >= 100 &&
    m.holdMs >= 0 &&
    m.liftMs + m.lowerMs + m.holdMs <= 15000
  )
    return e;
}

// These thresholds suppress small changes in a 2D projection. They do
// not define an ideal technique, a safe joint angle or an injury risk.
function decision(
  previous?: Trial,
  current?: Trial,
):
  | {
      feedback?: MechanicsFeedback;
      checked?: boolean;
      confirmedAt?: number;
      settledAt?: number;
    }
  | undefined {
  const a = validEvidence(previous),
    b = validEvidence(current);
  if (
    !previous ||
    !current ||
    !a ||
    !b ||
    a.key !== b.key ||
    !comparableCue(previous, current)
  )
    return;
  const x = previous.metrics!,
    y = current.metrics!;
  if (
    Math.abs(x.range - y.range) > 0.15 * x.range ||
    (x.fullRange === undefined) !== (y.fullRange === undefined) ||
    (x.fullRange !== undefined &&
      Math.abs(x.fullRange - y.fullRange!) > 0.15 * x.fullRange)
  )
    return;
  const noise = checks[a.key][2];
  if (
    a.degrees < noise ||
    !a.direction ||
    (b.degrees >= noise && a.direction !== b.direction)
  )
    return;

  // After a clear reduction, stay quiet through a plateau. Restart only
  // after two changes above the new baseline, never a single spike.
  const settled = previous.settledAt;
  if (settled !== undefined && Math.min(a.degrees, b.degrees) < settled + 6)
    return b.degrees >= noise
      ? { settledAt: Math.min(settled, b.degrees) }
      : undefined;
  const feedback = { ...b, previousDegrees: a.degrees };
  const confirmed = previous.confirmedAt;
  if (
    confirmed !== undefined &&
    confirmed - b.degrees >= Math.max(6, confirmed * 0.2)
  ) {
    return {
      feedback: { ...feedback, state: "improved" },
      settledAt: b.degrees >= noise ? b.degrees : undefined,
    };
  }
  // Take the smaller value as the comparison point so an isolated large
  // projection error cannot create a later improvement.
  if (b.degrees >= noise)
    return {
      feedback: { ...feedback, state: "repeated" },
      confirmedAt: Math.min(a.degrees, b.degrees),
    };
  // A small drop below the cue threshold isn't proof of improvement.
  if (confirmed !== undefined) return { checked: true };
}

export function mechanicsFeedback(
  previous?: Trial,
  current?: Trial,
): MechanicsFeedback | undefined {
  return decision(previous, current)?.feedback;
}

export function rememberMechanics(
  previous: Trial | undefined,
  current: Trial,
): Trial {
  const next = decision(previous, current);
  if (next?.confirmedAt !== undefined)
    return { ...current, confirmedAt: next.confirmedAt };
  if (next?.feedback?.state === "improved")
    return { ...current, improvedMechanics: true, settledAt: next.settledAt };
  if (next?.settledAt !== undefined)
    return { ...current, settledAt: next.settledAt };
  return current;
}

// Use the same direction, range, visibility and view checks as live coaching.
// A different path score or an unobserved joint cannot close a cue.
export function cueOutcome(cue: Trial, next: Trial) {
  if (cue.confirmedAt === undefined) return "unavailable";
  const result = decision(cue, next);
  if (result?.feedback?.state === "improved") return "improved";
  if (result?.checked || result?.feedback?.state === "repeated")
    return "inconclusive";
  return "unavailable";
}

// Keep a single-rep celebration conservative even before a repeated cue.
export function clearMechanics(trial: Trial) {
  if (!mechanicsKey(trial.id)) return true;
  const evidence = validEvidence(trial);
  return !!evidence && evidence.degrees < checks[evidence.key][2];
}
