import { curlId, needsEquipment, tracksElbow } from "./domain.ts";
import { framingIssue, type FrameIssue } from "./framing.ts";
import { motionTracker, type MotionRep } from "./motion.ts";
import { maxFrameGapMs, stableMs, type Point } from "./tracker.ts";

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
export function calibratedTracker(id: number, counting = true) {
  let raw = motionTracker(id);
  let since = -1,
    frames = 0,
    live = false,
    previous = -Infinity;
  let neutralMs = 0;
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
    }
    live = false;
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
      now <= previous ||
      now - previous > maxFrameGapMs ||
      w !== width ||
      h !== height
    ) {
      raw = motionTracker(id);
      waiting("empty");
      width = w;
      height = h;
    }
    previous = now;
    // MediaPipe can project a hidden wrist or knee beyond the picture
    // with high confidence. A visible far arm must not finish that rep.
    if (id === curlId || needsEquipment(id))
      points = points.map((p) =>
        p &&
        (p.x < 0 || p.x > w || p.y < 0 || p.y > h || (p.visibility ?? 0) > 1)
          ? { ...p, visibility: 0 }
          : p,
      );
    const frame = raw(points, now);
    const issue = framingIssue(id, points, w, h);
    // These exercises need the near hip or knee only. Their own setup
    // prompt explains that camera view instead of asking for both sides.
    if (needsEquipment(id) && (issue === "upper" || issue === "knees"))
      return waiting("start");
    if (!frame.available)
      return waiting(
        issue ?? (id === 1 ? "arms" : tracksElbow(id) ? "start" : "legs"),
      );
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
      if (id === 1 && upright(points, short)) return waiting("start");
      // After an explicit start, allow a quick take-off following a valid
      // neutral interval, e.g. jacks. Never unlock a preview this way.
      const quick = counting && neutralMs >= stableMs && frames >= 2;
      if (!frame.atStart && !quick) return waiting("start");
      const hip = (points[23]?.visibility ?? 0) > 0.55 ? 23 : 24;
      const joint = frame.joint ?? (id === 4 ? hip : 11);
      const p = points[joint];
      if (!p) return waiting("empty");
      if (
        since < 0 ||
        anchor !== joint ||
        Math.hypot(p.x - x, (p.y - y) * (id === 2 && quick ? 0.5 : 1)) >
          short * 0.055
      ) {
        if (!frame.atStart) return waiting("start");
        anchor = joint;
        x = p.x;
        y = p.y;
        since = now;
        frames = 0;
      }
      frames++;
      neutralMs = now - since;
      const progress = Math.min(
        1,
        neutralMs / (counting ? 120 : settleMs),
        frames / 3,
      );
      if (progress < 1) return waiting("steady", progress);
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
