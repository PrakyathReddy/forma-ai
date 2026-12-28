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
  | "feet";

// Check only the joints used by the counter. A missing face or hidden far
// limb is normal, particularly for a phone resting on the floor.
export function framingIssue(
  id: number,
  points: Point[],
  width: number,
  height: number,
  standingTrunk?: number,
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
      strict &&
      family === "squat" &&
      standingTrunk &&
      standingTrunk <= 1.5 * trunk
        ? standingTrunk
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
    return left || right || top || bottom ? "center" : null;
  }

  if (side) {
    // Squats, presses and curls use the stricter visibility and link length
    // requirements of motionTracker. Lunges use phase() directly.
    const first = tracksElbow(id) || family === "hinge" ? 11 : 23;
    const usable =
      family === "lunge" ? seen : (i: number) => confidence(i) >= 0.7;
    let problem: FrameIssue = tracksElbow(id) ? "arms" : "legs";
    for (const a of [first, first + 1]) {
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
      if (!edge) return null;
      problem = edge;
    }
    return problem;
  }

  if (family === "march") {
    if (![11, 12].every(seen)) return "upper";
    if (![23, 24, 25, 26].every(seen)) return "knees";
    return edges([...torso, 25, 26]);
  }
  const upper = [...torso, 13, 14];
  if (!upper.every(strict ? (i) => confidence(i) >= 0.7 : seen)) return "upper";
  if (strict) {
    if (![15, 16].every((i) => confidence(i) >= 0.7)) return "arms";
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
  if (
    family === "press" &&
    Math.min(points[11].y, points[12].y) < (arm + extension) * 1.05
  )
    return "back";
  if (family === "jack" && Math.min(points[11].y, points[12].y) < arm * 0.8)
    return "back";
  return null;
}
