import { familyOf, links, ascendingAngle, scored } from "./movementProfiles.ts";
import { maxFrameGapMs, type Point } from "./tracker.ts";

type XY = { x: number; y: number };
export type ReplayFrame = {
  ms: number;
  degrees: number;
  points: Partial<Record<number, XY>>;
};
export type Replay = { joint: number; frames: ReplayFrame[] };

const landmarks = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
const maxFrames = 360;
const interval = 1000 / 24;
const maxDuration = 15000;

// The tracker identifies a side by its hip (squat) or shoulder (arm work).
function supported(id: number, joint: number) {
  if (familyOf(id) === "squat") return joint === 23 || joint === 24;
  return scored(id) && (joint === 11 || joint === 12);
}

function visible(p?: Point): p is Point {
  return (
    !!p &&
    (p.visibility ?? 0) >= 0.7 &&
    (p.visibility ?? 0) <= 1 &&
    Number.isFinite(p.x + p.y) &&
    p.x >= 0 &&
    p.y >= 0
  );
}

// Copy coordinates only. Do not hold a reference to the detector's arrays,
// face landmarks, media frames, depth estimates or absolute frame times.
function sample(points: Point[], degrees: number, ms: number): ReplayFrame {
  const body: ReplayFrame["points"] = {};
  for (const i of landmarks) {
    const p = points[i];
    if (visible(p)) body[i] = { x: p.x, y: p.y };
  }
  return { points: body, degrees, ms };
}

export function replayBuffer(id: number) {
  let side: number | undefined;
  let previous = -Infinity;
  let start = 0;
  let frames: ReplayFrame[] = [];
  let pending: { clip: Replay; at: number } | undefined;
  function reset() {
    side = pending = undefined;
    previous = -Infinity;
    frames = [];
  }

  function frame(
    points: Point[],
    joint: number,
    degrees: number,
    neutral: boolean,
    t: number,
    rep: boolean,
  ): Replay | undefined {
    if (
      !supported(id, joint) ||
      !Number.isFinite(t) ||
      !Number.isFinite(degrees) ||
      degrees < 0 ||
      degrees > 180 ||
      !links(id, joint).every((i) => visible(points[i]))
    ) {
      reset();
      return;
    }
    if (side !== joint || t <= previous || t - previous > 250) reset();
    previous = t;
    if (!neutral) {
      pending = undefined;
      if (side === undefined) return;
      if (!frames.length) start = t;
      if (rep || t - start > maxDuration) {
        reset();
        return;
      }
      const ms = Math.round(t - start);
      const last = frames.at(-1);
      if ((!last || ms - last.ms >= interval) && frames.length < maxFrames - 1)
        frames.push(sample(points, degrees, ms));
      return;
    }

    side = joint;
    // End at the first return. Never add the counter's confirmation delay
    // to a rep, even if the user stays at rest for several more frames.
    if (frames.length) {
      const ms = Math.round(t - start);
      if (ms >= 250 && ms <= maxDuration) {
        if (ms - frames.at(-1)!.ms < interval) frames.pop();
        frames.push(sample(points, degrees, ms));
        pending = { clip: { joint, frames }, at: t };
      }
      frames = [];
    }
    if (pending && t - pending.at > maxFrameGapMs) pending = undefined;
    if (rep && pending) {
      const { clip } = pending;
      pending = undefined;
      return clip;
    }
  }
  return { reset, frame };
}

const distance = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y);

// Compare the same body segment at departure, deepest turn and return.
// The ankle or wrist stays planted in a squat or press. Use the near hip
// for rows, pulldowns and lateral raises, and the shoulder for a curl.
export function anchorJoint(id: number, joint: number) {
  switch (familyOf(id)) {
    case "squat":
    case "pushup":
      return joint + 4;
    case "curl":
      return joint;
    case "hinge":
      return joint + 16;
    default:
      return joint + 12;
  }
}
function view({ joint, frames }: Replay, id: number) {
  if (frames.length < 5 || frames.length > maxFrames) return;
  const torso = ["row", "pulldown", "raise", "press", "hinge"].includes(
    familyOf(id),
  );
  const root = anchorJoint(id, joint);
  const end = joint + (torso ? 12 : 2);
  let turn = 0;
  for (let i = 1; i < frames.length; i++) {
    if (
      ascendingAngle(id)
        ? frames[i].degrees > frames[turn].degrees
        : frames[i].degrees < frames[turn].degrees
    )
      turn = i;
  }
  if (turn === 0 || turn === frames.length - 1) return;
  const marks = [];
  for (const i of [0, turn, frames.length - 1]) {
    const p = frames[i].points,
      a = p[joint],
      b = p[end],
      origin = p[root];
    if (!a || !b || !origin) return;
    const size = distance(a, b);
    if (!Number.isFinite(size + origin.x + origin.y) || size < 12) return;
    marks.push({
      origin,
      size,
      dx: (b.x - a.x) / size,
      dy: (b.y - a.y) / size,
    });
  }
  // A side label alone cannot detect a mirrored image. Check which way
  // the measured joint bends, away from a straight/ambiguous extension.
  // A press is almost straight at the turn, so compare its bend at departure.
  const p = frames[familyOf(id) === "press" ? 0 : turn].points;
  const [a, b, c] = links(id, joint).map((i) => p[i]);
  if (!a || !b || !c) return;
  const cross =
    ((a.x - b.x) * (c.y - b.y) - (a.y - b.y) * (c.x - b.x)) /
    (distance(a, b) * distance(b, c));
  if (!Number.isFinite(cross) || Math.abs(cross) < 0.2) return;
  return { marks, bend: Math.sign(cross) };
}

// A conservative 2D comparability check. Permit a small translation but
// withhold overlays after a material change in zoom, direction or framing.
export function sameView(a: Replay, b: Replay, id: number): boolean {
  if (a.joint !== b.joint || !supported(id, a.joint)) return false;
  const first = view(a, id),
    next = view(b, id);
  if (!first || !next || first.bend !== next.bend) return false;
  return first.marks.every((m, i) => {
    const n = next.marks[i];
    const scale = Math.min(m.size, n.size);
    return (
      Math.abs(m.size - n.size) <= 0.2 * scale &&
      distance(m.origin, n.origin) <= 0.6 * scale &&
      m.dx * n.dx + m.dy * n.dy >= Math.cos((25 * Math.PI) / 180)
    );
  });
}
