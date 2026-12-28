import { familyOf, links } from "./movementProfiles.ts";
import { moves, tracksElbow } from "./domain.ts";
import { strictTracking, type Point } from "./tracker.ts";

export type FrameIssue =
  | "empty"
  | "back"
  | "closer"
  | "center"
  | "side"
  | "front"
  | "legs"
  | "arms"
  | "knees"
  | "upper"
  | "feet"
  | "tiltUp"
  | "tiltDown"
  | "shoulder"
  | "elbow"
  | "wrist"
  | "hip"
  | "knee"
  | "ankle";

const jointIssue: Partial<Record<number, FrameIssue>> = {
  11: "shoulder",
  12: "shoulder",
  13: "elbow",
  14: "elbow",
  15: "wrist",
  16: "wrist",
  23: "hip",
  24: "hip",
  25: "knee",
  26: "knee",
  27: "ankle",
  28: "ankle",
};

// Match the joints required for an uninterrupted measurement. A side view
// needs one complete limb. A front press needs both sides at the same time.
export function positionChains(id: number): number[][] | undefined {
  const strict = strictTracking(id);
  const paired = (left: number[]) => [left, left.map((i) => i + 1)];
  switch (familyOf(id)) {
    case "squat":
      return paired(strict ? [23, 25, 27, 11] : [23, 25, 27]);
    case "hinge":
      return paired([11, 23, 25, 27]);
    case "pushup":
      return paired(strict ? [11, 13, 15, 23, 27] : [11, 13, 15]);
    case "curl":
      return paired(strict ? [11, 13, 15, 23] : [11, 13, 15]);
    case "press":
      return [[11, 12, 13, 14, 15, 16, 23, 24]];
  }
}

// Check only the joints used by the counter. A missing face or hidden far
// limb is normal, particularly for a phone resting on the floor.
export function framingIssue(
  id: number,
  points: Point[],
  width: number,
  height: number,
  standingTrunk?: number,
  setup?: { chains: number[][]; joint?: number; preview: boolean },
): FrameIssue | null {
  if (
    !Number.isInteger(id) ||
    id < 0 ||
    id >= moves.length ||
    !Array.isArray(points) ||
    !Number.isFinite(width + height) ||
    width <= 0 ||
    height <= 0
  )
    return "empty";
  const family = familyOf(id);
  const strict = strictTracking(id);
  const short = Math.min(width, height);
  const guide = setup?.chains;
  function confidence(i: number) {
    const p = points[i];
    if (!p || !(p.x >= 0 && p.y >= 0 && p.x <= width && p.y <= height))
      return 0;
    const v =
      p.visibility ?? (strict || family === "squat" || tracksElbow(id) ? 0 : 1);
    return Number.isFinite(v) && v <= 1 ? v : 0;
  }
  if (!points.some((_, i) => confidence(i) > 0.55)) return "empty";
  const distance = (a: number, b: number) =>
    Math.hypot(points[a].x - points[b].x, points[a].y - points[b].y);
  const torso = [11, 12, 23, 24];
  const seen = (i: number) => confidence(i) > 0.55;
  const side = moves[id].view === "Side";

  // Shoulder and hip spans both shrink in a profile view. Leave oblique
  // views alone and avoid guessing orientation from a single visible side.
  // A plank can project to a very short torso. For presses use the
  // working arm, not an upright person's shoulder-to-hip proportions.
  if ((strict || family !== "pushup") && torso.every(seen)) {
    const trunk = (distance(11, 23) + distance(12, 24)) / 2;
    if (trunk < Math.max(10, 0.075 * short)) return "closer";
    const viewScale =
      family === "squat" && standingTrunk && standingTrunk <= 1.5 * trunk
        ? Math.max(standingTrunk, trunk)
        : trunk;
    const shoulders = Math.abs(points[11].x - points[12].x) / viewScale;
    const hips = Math.abs(points[23].x - points[24].x) / viewScale;
    if (!side && shoulders < 0.22 && hips < 0.18) return "front";
    if (
      side &&
      shoulders > 0.62 &&
      hips > 0.4 &&
      torso.every((i) => confidence(i) >= 0.8)
    )
      return "side";
  }

  function edges(joints: number[]): FrameIssue | null {
    const x = joints.map((i) => points[i].x / width);
    const y = joints.map((i) => points[i].y / height);
    const left = Math.min(...x) < 0.035,
      right = Math.max(...x) > 0.965;
    const top = Math.min(...y) < 0.035,
      bottom = Math.max(...y) > 0.965;
    if ((left && right) || (top && bottom)) return "back";
    // A visible joint close to one vertical edge is evidence for tilting.
    // Do not infer the height of the phone, or direct a mirrored left/right.
    if (guide && (top || bottom)) {
      if (Math.max(...y) - Math.min(...y) > 0.88) return "back";
      return top ? "tiltUp" : "tiltDown";
    }
    return left || right || top || bottom ? "center" : null;
  }

  // Identify a single missing landmark only when every other required
  // landmark on the same side is clear. Never splice two partial limbs.
  function missing(fallback: FrameIssue): FrameIssue {
    if (!guide) return fallback;
    const candidates = guide.map((chain) =>
      chain.filter((i) => confidence(i) < 0.7),
    );
    if (candidates.some((gaps) => gaps.length === 0)) return fallback;
    const single = candidates.filter((gaps) => gaps.length === 1);
    if (single.length !== 1) return fallback;
    const [index] = single[0];
    // An incomplete detector packet is not evidence of a particular crop.
    return points[index] ? (jointIssue[index] ?? fallback) : fallback;
  }

  if (side) {
    // Squats, presses and curls use the stricter visibility and link length
    // requirements of motionTracker. Lunges use phase() directly.
    const first = tracksElbow(id) || family === "hinge" ? 11 : 23;
    const usable =
      family === "lunge" ? seen : (i: number) => confidence(i) >= 0.7;
    let problem: FrameIssue = tracksElbow(id) ? "arms" : "legs";
    for (const a of [first, first + 1]) {
      if (setup?.preview && setup.joint !== undefined && setup.joint !== a)
        continue;
      const chain = links(id, a);
      if (!chain.every(usable)) continue;
      const near = distance(chain[0], chain[1]),
        far = distance(chain[1], chain[2]);
      if (
        family === "row" ||
        family === "pulldown" ||
        (strict && (family === "pushup" || family === "curl"))
      ) {
        chain.push(a + 12);
        const knee = family === "pulldown" || (strict && family === "row");
        if (knee) chain.push(a + 14);
        if (strict && family === "pushup") {
          if (!usable(a + 16)) {
            problem = "feet";
            continue;
          }
          chain.push(a + 16);
        }
        if (!chain.every(usable)) {
          problem = knee ? "knees" : "upper";
          continue;
        }
      } else if (family === "hinge" || (strict && family === "squat")) {
        const extra = family === "hinge" ? a + 16 : a - 12;
        if (!usable(extra)) {
          problem = family === "hinge" ? "legs" : "upper";
          continue;
        }
        chain.push(extra);
      }
      if (Math.min(near, far) < 10 || near + far < short * 0.11) {
        problem = "closer";
        continue;
      }
      const edge = edges(chain);
      if (!edge) {
        // In preview reserve lateral space for the part about to move.
        // A segment length is a scale estimate, not a prescribed range.
        if (guide && setup?.preview) {
          const span =
            family === "hinge"
              ? 0.65 * near
              : family === "squat"
                ? 0.5 * near
                : family === "curl"
                  ? 0.8 * far
                  : 0.55 * far;
          const pivot = family === "hinge" || family === "squat" ? a : a + 2;
          const room = span + width * 0.035;
          if (2 * room > width) return "back";
          if (Math.min(points[pivot].x, width - points[pivot].x) < room)
            return "center";
        }
        return null;
      }
      problem = edge;
    }
    return missing(problem);
  }

  if (family === "march") {
    if (![11, 12].every(seen)) return "upper";
    if (![23, 24, 25, 26].every(seen)) return "knees";
    return edges([...torso, 25, 26]);
  }
  const upper = [...torso, 13, 14];
  if (!upper.every(strict ? (i) => confidence(i) >= 0.7 : seen))
    return missing("upper");
  if (strict) {
    if (![15, 16].every((i) => confidence(i) >= 0.7)) return missing("arms");
    upper.push(15, 16);
  }
  if (family === "jack" && ![27, 28].every(seen)) return "feet";
  const edge = edges(family === "jack" ? [...upper, 27, 28] : upper);
  if (edge) return edge;

  // Reserve room for the elbows to swing out, or up during a jack.
  const arm = (distance(11, 13) + distance(12, 14)) / 2;
  if (arm < Math.max(10, short * 0.035)) return "closer";
  const left = Math.min(points[11].x, points[12].x);
  const right = Math.max(points[11].x, points[12].x);
  const extension = strict ? (distance(13, 15) + distance(14, 16)) / 2 : 0;
  if (strict && extension < 10) return "closer";
  const reach = family === "raise" ? arm + extension : arm;
  if (right - left + reach * 2 > width) return "back";
  if (Math.min(left, width - right) < reach * 0.9) return "center";
  if (family === "press") {
    // The longer visible arm determines the clearance needed. Averaging
    // both can hide one wrist crossing the frame edge at full extension.
    for (const a of [11, 12]) {
      const length = distance(a, a + 2) + distance(a + 2, a + 4);
      const clearance = Math.max(1.05 * length, length + height * 0.035);
      if (points[a].y < clearance) return "back";
    }
  }
  if (family === "jack" && Math.min(points[11].y, points[12].y) < arm * 0.8)
    return "back";
  return null;
}
