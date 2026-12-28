import {
  angle,
  bendPhase,
  maxFrameGapMs,
  stableMs,
  type Point,
} from "./tracker.ts";
import type { CameraReading } from "./calibration.ts";
import { familyOf } from "./movementProfiles.ts";

// Fractions of the source video height, before letterboxing.
export const heightGuides: [number, number] = [0.08, 0.92];

// The person sets the scale by aligning to the marks. A face landmark can
// reject obvious cropping but cannot tell us where the crown actually is.
function standing(points: Point[], side: number, w: number, h: number) {
  const visible = (p?: Point): p is Point =>
    !!p &&
    (p.visibility ?? 0) >= 0.7 &&
    (p.visibility ?? 0) <= 1 &&
    p.x > 0 &&
    p.x < w &&
    p.y > 0 &&
    p.y < h;
  const head = [points[0], points[7 + side], points[2 + 3 * side]].find(
    visible,
  );
  const leg = [11, 23, 25, 27].map((i) => points[i + side]);
  const feet = [points[29 + side], points[31 + side]].filter(visible);
  if (!head || !leg.every(visible) || !feet.length) return;
  const [shoulder, hip, knee, ankle] = leg;
  const floor = Math.max(...feet.map((p) => p.y));
  const [top, bottom] = heightGuides;
  if (
    head.y / h < top + 0.025 ||
    head.y / h > top + 0.13 ||
    Math.abs(floor / h - bottom) > 0.035 ||
    floor < ankle.y ||
    floor - ankle.y > 0.1 * h ||
    feet.some((p) => Math.abs(p.x - ankle.x) > 0.2 * h) ||
    shoulder.y - head.y < 0.025 * h ||
    Math.abs(head.x - shoulder.x) > 0.18 * h ||
    hip.y - shoulder.y < 0.14 * h ||
    knee.y - hip.y < 0.1 * h ||
    ankle.y - knee.y < 0.1 * h ||
    Math.abs(shoulder.x - ankle.x) > 0.2 * h ||
    angle(shoulder, hip, knee) < 150 ||
    angle(hip, knee, ankle) < 155
  )
    return;
  return [head, ...leg, { x: ankle.x, y: floor }];
}

export function createHeightCheck() {
  let previous = -Infinity;
  let anchor:
    | {
        side: number;
        w: number;
        h: number;
        start: number;
        frames: number;
        pose: Point[];
      }
    | undefined;
  return (
    points: Point[],
    now: number,
    width: number,
    height: number,
  ): boolean => {
    if (
      !Number.isFinite(now) ||
      !Number.isFinite(width + height) ||
      width <= 0 ||
      height <= 0 ||
      !Array.isArray(points)
    ) {
      anchor = undefined;
      return false;
    }
    if (
      now <= previous ||
      now - previous > maxFrameGapMs ||
      anchor?.w !== width ||
      anchor.h !== height
    )
      anchor = undefined;
    previous = now;
    // Keep the same visible side. Never join an ankle with the far heel.
    let side = anchor?.side ?? 0;
    let pose = standing(points, side, width, height);
    if (!pose) {
      side = 1 - side;
      pose = standing(points, side, width, height);
    }
    if (!pose) {
      anchor = undefined;
      return false;
    }
    // Compare to a fixed reference so slow drift also breaks the hold.
    const reference = anchor?.pose;
    if (
      !anchor ||
      side !== anchor.side ||
      !reference ||
      pose.some(
        (p, i) =>
          Math.hypot(p.x - reference[i].x, p.y - reference[i].y) >
          height * 0.025,
      )
    ) {
      anchor = {
        side,
        w: width,
        h: height,
        start: now,
        frames: 1,
        pose: pose.map(({ x, y }) => ({ x, y })),
      };
      return false;
    }
    anchor.frames++;
    return anchor.frames >= 3 && now - anchor.start >= stableMs;
  };
}

type ScaleStatus = "ok" | "uncertain" | "moved";

// Compare projected segment lengths, not the height of a crouched body.
// Use leg segments for squats and hinges, and the arm on a row or pulldown.
// Front presses and raises need comparable links on both sides of the body.
function scaleLinks(id: number, points: Point[], side: number, h: number) {
  const family = familyOf(id);
  const chain =
    family === "squat" || family === "hinge"
      ? [23, 25, 27]
      : family === "row" || family === "pulldown" || family === "press"
        ? [11, 13, 15]
        : family === "pushup" || family === "raise" || family === "curl"
          ? [23, 11, 13]
          : undefined;
  if (!chain || !Array.isArray(points) || !Number.isFinite(h) || h <= 0) return;
  const links = chain.map((i) => points[i + side]);
  if (
    !links.every(
      (p) =>
        p &&
        (p.visibility ?? 0) >= 0.7 &&
        (p.visibility ?? 0) <= 1 &&
        Number.isFinite(p.x) &&
        p.x >= 0 &&
        p.y >= 0 &&
        p.y <= h,
    )
  )
    return;
  const [a, b, c] = links;
  const lengths = [
    Math.hypot(a.x - b.x, a.y - b.y),
    Math.hypot(b.x - c.x, b.y - c.y),
  ];
  if (lengths.some((v) => v < 10 || !Number.isFinite(v))) return;
  return lengths.map((v) => v / h);
}

// A guard for estimated vertical travel only. Agreement of two body links
// cannot establish camera angle, but can reject a changed scale. Thresholds
// are conservative heuristics, not confidence intervals.
export function createScaleGuard(id: number) {
  let reference: (number[] | undefined)[] = [];
  let last = -Infinity,
    side = -1,
    trusted = false,
    moved = false;
  let streak = 0,
    since = 0,
    frames = 0;

  function lose() {
    trusted = false;
    streak = frames = 0;
    return "uncertain" as const;
  }
  function reset() {
    lose();
    reference = [];
    moved = false;
    last = -Infinity;
    side = -1;
  }
  function capture(points: Point[], height: number) {
    reset();
    reference = [0, 1].map((s) => scaleLinks(id, points, s, height));
  }
  function check(
    points: Point[],
    reading: CameraReading,
    height: number,
    t: number,
  ): ScaleStatus {
    if (moved) return "moved";
    if (!Number.isFinite(t) || reading.status !== "ready") return lose();
    const family = familyOf(id);
    const next =
      family === "raise"
        ? 0
        : (reading.joint ?? -1) - (family === "squat" ? 23 : 11);
    if (next !== 0 && next !== 1) return lose();
    if (side !== next || t <= last || t - last > maxFrameGapMs) lose();
    side = next;
    last = t;

    const ratios: number[] = [];
    for (const s of family === "raise" || family === "press"
      ? [0, 1]
      : [side]) {
      const base = reference[s],
        current = scaleLinks(id, points, s, height);
      if (!current || !base) return lose();
      ratios.push(current[0] / base[0], current[1] / base[1]);
    }

    const direction = ratios.every((r) => r <= 0.85)
      ? -1
      : ratios.every((r) => r >= 1.15)
        ? 1
        : 0;
    // Withhold cm for this rep if both links change together. A bend can
    // shorten their projections, so only latch a change at neutral.
    const degrees = reading.measuredDeg ?? reading.angleDeg;
    const neutral =
      reading.counterReady ??
      (degrees !== undefined && bendPhase(id, degrees) === "ready");
    if (!neutral) {
      if (direction) return lose();
      streak = frames = 0;
      return trusted ? "ok" : "uncertain";
    }
    if (!direction && ratios.some((r) => Math.abs(r - 1) > 0.12)) return lose();
    if (!frames || direction !== streak) {
      streak = direction;
      since = t;
      frames = 0;
    }
    frames++;
    if (direction) {
      trusted = false;
      moved = frames >= 3 && t - since >= 450;
      return moved ? "moved" : "uncertain";
    }
    if (frames >= 3 && t - since >= 100) trusted = true;
    return trusted ? "ok" : "uncertain";
  }
  return { capture, check, reset };
}
