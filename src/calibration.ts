import { tracksElbow } from "./domain.ts";
import { familyOf } from "./movementProfiles.ts";
import { framingIssue, positionChains, type FrameIssue } from "./framing.ts";
import { motionTracker, type MotionRep } from "./motion.ts";
import {
  maxFrameGapMs,
  stableMs,
  strictTracking,
  type Point,
} from "./tracker.ts";

export type Alignment = FrameIssue | "start" | "steady" | "ready";
export type CameraReading = {
  status: Alignment;
  progress: number;
  rep: boolean;
  angleDeg?: number;
  measuredDeg?: number;
  counterReady?: boolean;
  joint?: number;
  sample?: MotionRep;
};

const settleMs = 450;

// A hanging arm can have the same elbow angle as the top of a press.
// Only reject a clearly upright torso. Side views can hide the far hip.
function upright(points: Point[], short: number) {
  return [11, 12].some((i) => {
    const shoulder = points[i],
      hip = points[i + 12],
      knee = points[i + 14];
    return (
      (shoulder?.visibility ?? 0) >= 0.7 &&
      (hip?.visibility ?? 0) >= 0.7 &&
      (knee?.visibility ?? 0) >= 0.7 &&
      knee.y - hip.y > short * 0.1 &&
      hip.y - shoulder.y >
        Math.max(0.14 * short, Math.abs(hip.x - shoulder.x) * 1.8)
    );
  });
}

// One instance per camera mode and set. No pose history is stored.
// A set can only start in a stable neutral pose. After that the athlete
// is free to move, including through the edges of the setup guide.
export function calibratedTracker(
  id: number,
  counting = true,
  previewSettleMs: 200 | 450 = settleMs,
) {
  const family = familyOf(id);
  const strict = strictTracking(id);
  const pull = family === "row" || family === "pulldown";
  const chains = positionChains(id);
  let settled: Point[] = [];
  let raw = motionTracker(id);
  let since = -1,
    frames = 0,
    live = false,
    previous = -Infinity;
  let neutralMs = 0;
  // Projected torso length changes as someone leans into a squat. Compare
  // horizontal breadth to the last clear standing frame until they return.
  // Otherwise ordinary flexion can look like a camera rotation at the turn.
  let standingTrunk: number | undefined;
  let preferredLeg: number | undefined;
  let width = 0,
    height = 0,
    anchor = 0,
    x = 0,
    y = 0,
    drifting = -1;
  function waiting(status: Alignment, progress = 0): CameraReading {
    if (status !== "steady") {
      since = -1;
      frames = 0;
      neutralMs = 0;
      settled = [];
    }
    live = false;
    standingTrunk = undefined;
    drifting = -1;
    return { status, progress, rep: false };
  }
  return function read(
    points: Point[],
    now: number,
    w: number,
    h: number,
  ): CameraReading {
    if (
      !Number.isFinite(now) ||
      !Array.isArray(points) ||
      !Number.isFinite(w + h) ||
      w <= 0 ||
      h <= 0
    ) {
      preferredLeg = undefined;
      raw = motionTracker(id);
      return waiting("empty");
    }
    if (
      now <= previous ||
      now - previous > maxFrameGapMs ||
      w !== width ||
      h !== height
    ) {
      preferredLeg = undefined;
      raw = motionTracker(id);
      waiting("empty");
      width = w;
      height = h;
    }
    previous = now;
    // MediaPipe can project a hidden wrist or knee beyond the picture
    // with high confidence. A visible far arm must not finish that rep.
    if (strict || chains || pull)
      points = points.map((p) =>
        p &&
        (p.x < 0 || p.x > w || p.y < 0 || p.y > h || (p.visibility ?? 0) > 1)
          ? { ...p, visibility: 0 }
          : p,
      );
    // On angled views the projected thigh can vanish behind the knee
    // despite high landmark confidence. Discard the entire partial rep.
    // Try the other leg only after reacquiring a fresh neutral stance.
    if (
      live &&
      strict &&
      family === "squat" &&
      (anchor === 23 || anchor === 24)
    ) {
      const hip = points[anchor],
        knee = points[anchor + 2];
      if (
        hip &&
        knee &&
        Math.min(hip.visibility ?? 0, knee.visibility ?? 0) >= 0.7 &&
        Math.hypot(hip.x - knee.x, hip.y - knee.y) < 10
      ) {
        preferredLeg = anchor === 23 ? 24 : 23;
        raw = motionTracker(id, preferredLeg);
        return waiting("legs");
      }
    }
    const frame = raw(points, now);
    // Do not lock a weaker leg solely because it was the only one
    // visible at the bottom of a discarded squat.
    if (preferredLeg !== undefined && !live && !frame.atStart)
      raw = motionTracker(id, preferredLeg);
    const issue = framingIssue(
      id,
      points,
      w,
      h,
      live ? standingTrunk : undefined,
      chains ? { chains, joint: frame.joint, preview: !counting } : undefined,
    );
    // These exercises need the near hip or knee only. Their own setup
    // prompt explains that camera view instead of asking for both sides.
    if (pull && (issue === "upper" || issue === "knees"))
      return waiting("start");
    if (!frame.available)
      return waiting(
        issue ??
          (strict
            ? "start"
            : family === "pushup"
              ? "arms"
              : tracksElbow(id)
                ? "start"
                : "legs"),
      );
    // A rotated view changes the projection. Never join half a beta rep
    // across a perspective change, even if the landmarks stay visible.
    if (
      strict &&
      (issue === "side" || issue === "front" || issue === "closer")
    ) {
      raw = motionTracker(id, preferredLeg);
      return waiting(issue);
    }
    if (live && counting) {
      // A torso shortens as a squat deepens. Evaluate the view at
      // neutral, never ask for a different angle in the middle of a rep.
      if (issue && frame.atStart) {
        if (drifting < 0) drifting = now;
        if (now - drifting >= 500) return waiting(issue);
      } else drifting = -1;
    } else {
      if (issue) return waiting(issue);
      const short = Math.min(w, h);
      if (family === "pushup" && upright(points, short))
        return waiting("start");
      // After an explicit start, allow a quick take-off following a valid
      // neutral interval, e.g. jacks. Never unlock a preview this way.
      const quick = counting && neutralMs >= stableMs && frames >= 2;
      if (!frame.atStart && !quick) return waiting("start");
      const hip = (points[23]?.visibility ?? 0) > 0.55 ? 23 : 24;
      const joint = frame.joint ?? (family === "lunge" ? hip : 11);
      const p = points[joint];
      if (!p) return waiting("empty");
      // A stationary hip alone doesn't mean a foot has settled. Check the
      // complete measured chain during setup, including both arms on presses.
      // Do not ask for stillness during a live lift or on a hidden far side.
      const chain =
        !counting && chains
          ? chains.length === 1
            ? chains[0]
            : chains.find((c) => c[0] === joint)
          : undefined;
      const moved = chain?.some((i, index) => {
        const q = settled[index];
        return (
          !q || Math.hypot(points[i].x - q.x, points[i].y - q.y) > short * 0.055
        );
      });
      if (
        since < 0 ||
        anchor !== joint ||
        moved ||
        Math.hypot(
          p.x - x,
          (p.y - y) * (family === "jack" && quick ? 0.5 : 1),
        ) >
          short * 0.055
      ) {
        if (!frame.atStart) return waiting("start");
        anchor = joint;
        if (chain)
          settled = chain.map((i) => ({ x: points[i].x, y: points[i].y }));
        x = p.x;
        y = p.y;
        since = now;
        frames = 0;
      }
      frames++;
      neutralMs = now - since;
      const progress = Math.min(
        1,
        neutralMs / (counting ? 120 : previewSettleMs),
        frames / 3,
      );
      if (progress < 1) return waiting("steady", progress);
    }
    if (family === "squat" && frame.atStart && !issue) {
      const trunks = [11, 12].flatMap((i) => {
        const a = points[i],
          b = points[i + 12];
        if (
          ![a, b].every(
            (p) =>
              p && (p.visibility ?? 0) >= 0.8 && Number.isFinite(p.x + p.y),
          )
        )
          return [];
        return [Math.hypot(a.x - b.x, a.y - b.y)];
      });
      if (trunks.length) {
        const span = trunks.reduce((sum, n) => sum + n, 0) / trunks.length;
        standingTrunk =
          standingTrunk === undefined ? span : 0.8 * standingTrunk + 0.2 * span;
      }
    }
    const rep = live && counting && frame.rep;
    live = counting;
    return {
      status: "ready",
      progress: 1,
      rep,
      sample: rep ? frame.sample : undefined,
      angleDeg: frame.angleDeg,
      measuredDeg: frame.measuredDeg,
      counterReady: frame.counterReady,
      joint: frame.joint,
    };
  };
}
