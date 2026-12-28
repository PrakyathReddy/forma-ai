import { familyOf, links } from "./movementProfiles.ts";
import { moves, pulldownId, tracksElbow } from "./domain.ts";

export type Point = { x: number; y: number; visibility?: number };
export type Phase = "ready" | "effort" | "middle" | "missing";
export const stableMs = 65;
export const maxFrameGapMs = 450;

// The first nine profiles keep their established counting behavior and
// framing requirements. Require more evidence for the new profiles.
export const strictTracking = (id: number) => id > pulldownId && !!moves[id];

export function bendPhase(id: number, degrees: number): Phase {
  if (!(degrees >= 0 && degrees <= 180)) return "missing";
  switch (familyOf(id)) {
    case "raise":
      return degrees < 35 ? "ready" : degrees > 73 ? "effort" : "middle";
    case "press":
      return degrees >= 15 && degrees <= 105
        ? "ready"
        : degrees > 145
          ? "effort"
          : "middle";
    case "pushup":
    case "curl":
    case "row":
    case "pulldown":
    case "squat":
    case "lunge":
    case "hinge":
      return degrees > 154
        ? "ready"
        : degrees < (tracksElbow(id) ? 108 : 118)
          ? "effort"
          : "middle";
    default:
      return "missing";
  }
}

export function angle(a: Point, b: Point, c: Point) {
  const z =
    (Math.abs(
      Math.atan2(a.y - b.y, a.x - b.x) - Math.atan2(c.y - b.y, c.x - b.x),
    ) *
      180) /
    Math.PI;
  return Math.min(z, 360 - z);
}

const seen = (point?: Point) =>
  point &&
  (point.visibility ?? 0) >= 0.7 &&
  (point.visibility ?? 0) <= 1 &&
  Number.isFinite(point.x + point.y);
const span = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

// Joint angles alone cannot distinguish a row from a curl or a squat from
// a hinge. Check the direction and posture of the limb that supplied the
// measurement. These gates recognize a cycle, they do not certify technique.
export function jointPhase(
  id: number,
  p: Point[],
  first: number,
  degrees: number,
  fromReady = false,
): Phase {
  const stage = bendPhase(id, degrees);
  const family = familyOf(id);
  const strict = strictTracking(id);
  if (stage === "missing" || family === "raise") return stage;
  if (family === "squat" || family === "lunge") {
    if (!strict) return stage;
    const shoulder = p[first - 12],
      hip = p[first],
      knee = p[first + 2],
      ankle = p[first + 4];
    if (!seen(shoulder) || hip.y - shoulder.y < 12 || ankle.y - knee.y < 10)
      return "missing";
    // A leg extension or seated knee flexion should never arm a squat.
    if (stage === "ready" && knee.y - hip.y < 0.65 * span(knee, hip))
      return "middle";
    return stage;
  }
  const shoulder = p[first],
    hip = p[first + 12];
  if (family === "hinge") {
    const knee = p[first + 14],
      ankle = p[first + 16];
    if (
      !seen(ankle) ||
      ankle.y - knee.y < 10 ||
      knee.y - hip.y < 10 ||
      angle(hip, knee, ankle) < 125
    )
      return "missing";
    // A knee lift under a stationary trunk is not a hip hinge. Require
    // the shoulder to leave the hip's vertical axis in a side view.
    const trunk = span(shoulder, hip);
    if (shoulder.y > hip.y + 0.15 * trunk) return "missing";
    const offset = Math.abs(shoulder.x - hip.x) / trunk;
    if (
      (stage === "ready" && offset > 0.42) ||
      (stage === "effort" && offset < 0.52)
    )
      return "middle";
    return stage;
  }
  if (family === "pushup") {
    if (!strict) return stage;
    const wrist = p[first + 4],
      ankle = p[first + 16];
    // A bent-over row can reproduce the same arm and trunk angles. Its
    // legs extend down from the hip, rather than away along the floor.
    return seen(hip) &&
      seen(ankle) &&
      (ankle.x - hip.x) * (hip.x - shoulder.x) > 0 &&
      Math.abs(ankle.x - hip.x) > Math.max(12, Math.abs(ankle.y - hip.y)) &&
      Math.abs(hip.x - shoulder.x) >
        Math.max(12, Math.abs(hip.y - shoulder.y)) &&
      wrist.y - shoulder.y >= 10
      ? stage
      : "missing";
  }
  if (family === "press") {
    const other = first === 11 ? 12 : 11;
    const opposite = pressArm(id, p, other, fromReady);
    const local = pressArm(id, p, first, fromReady, degrees);
    if (local === "missing" || opposite === "missing") return "missing";
    return local === opposite ? local : "middle";
  }
  const elbow = p[first + 2],
    wrist = p[first + 4];
  const dx = elbow.x - shoulder.x,
    dy = elbow.y - shoulder.y;
  const down = dy > Math.abs(dx);
  if (family === "curl") {
    if (
      strict &&
      (!seen(hip) ||
        hip.y - shoulder.y <= Math.max(12, 1.6 * Math.abs(hip.x - shoulder.x)))
    )
      return "missing";
    return down ? stage : "missing";
  }
  if (!seen(hip)) return "missing";
  const hx = hip.x - shoulder.x,
    hy = hip.y - shoulder.y;
  if (Math.hypot(hx, hy) < 10) return "missing";
  if (family === "row") {
    if (strict) {
      const knee = p[first + 14];
      if (!seen(knee) || knee.y - hip.y < Math.max(10, 0.45 * span(hip, knee)))
        return "missing";
    }
    if (
      (strict ? hy < -0.12 * span(shoulder, hip) : hy <= 0) ||
      Math.abs(hx) <= 0.5 * hy
    )
      return "missing";
    if (stage === "ready" && (!down || wrist.y <= elbow.y)) return "middle";
    // In a row the elbow travels back toward the hip. Wrist flexion alone
    // with the elbow hanging below the shoulder must not count.
    if (stage === "effort" && Math.sign(hx) * dx <= 0.2 * Math.hypot(dx, dy))
      return "middle";
  } else if (family === "pulldown") {
    const knee = p[first + 14];
    if (
      !seen(knee) ||
      Math.hypot(knee.x - hip.x, knee.y - hip.y) < 10 ||
      hy <= Math.abs(hx) ||
      Math.abs(knee.x - hip.x) <= Math.abs(knee.y - hip.y)
    )
      return "missing";
    if (stage === "ready" && (-dy <= Math.abs(dx) || wrist.y >= elbow.y))
      return "middle";
    if (stage === "effort" && (dy <= 0 || wrist.y >= elbow.y)) return "middle";
  } else return "missing";
  return stage;
}

function pressArm(
  id: number,
  p: Point[],
  j: number,
  fromReady: boolean,
  degrees?: number,
): Phase {
  const shoulder = p[j],
    elbow = p[j + 2],
    wrist = p[j + 4],
    hip = p[j + 12];
  if (
    ![shoulder, elbow, wrist, hip].every(seen) ||
    span(shoulder, elbow) < 10 ||
    span(elbow, wrist) < 10 ||
    hip.y - shoulder.y <= Math.max(12, Math.abs(hip.x - shoulder.x)) ||
    elbow.y - wrist.y < 0.5 * span(elbow, wrist)
  )
    return "missing";
  const stage = bendPhase(id, degrees ?? angle(shoulder, elbow, wrist));
  // A narrow grip can superimpose the forearm and upper arm at the
  // bottom in a front view. Require the hands to travel from shoulder
  // level to overhead, and the elbows to rise on both sides.
  const upper = span(shoulder, elbow);
  const reach = (shoulder.y - wrist.y) / (upper + span(elbow, wrist));
  if (stage === "effort" && elbow.y < shoulder.y - 0.7 * upper && reach >= 0.8)
    return "effort";
  // A small release band keeps sub-pixel wrist noise from splitting the
  // return into two attempts just before the neutral pose is confirmed.
  if (stage === "ready" && reach >= -0.16 && reach <= (fromReady ? 0.52 : 0.48))
    return "ready";
  return "middle";
}

export function phase(id: number, p: Point[]): Phase {
  const family = familyOf(id);
  if (!family || !Array.isArray(p)) return "missing";
  const strict = strictTracking(id);
  const visible = (...ids: number[]) =>
    ids.every((i) =>
      strict
        ? seen(p[i])
        : p[i] &&
          (p[i].visibility ?? 1) > 0.55 &&
          Number.isFinite(p[i].x + p[i].y),
    );
  const classify = (neutral: boolean, active: boolean): Phase =>
    neutral ? "ready" : active ? "effort" : "middle";
  if (family === "jack" || family === "raise") {
    if (!visible(11, 12, 13, 14, 23, 24)) return "missing";
    const arms = [0, 1].map((s) => angle(p[23 + s], p[11 + s], p[13 + s]));
    if (family === "raise") {
      if (
        strict &&
        [11, 12].some((j) => {
          const a = p[j],
            b = p[j + 2],
            c = p[j + 4],
            hip = p[j + 12];
          return (
            !seen(c) ||
            hip.y - a.y < 12 ||
            span(a, b) < 12 ||
            span(b, c) < 10 ||
            angle(a, b, c) < 120
          );
        })
      )
        return "missing";
      // Reject an overhead press or a jumping jack.
      if (strict && Math.max(...arms) > 125) return "missing";
      return classify(Math.max(...arms) < 35, Math.min(...arms) > 73);
    }
    if (!visible(27, 28)) return "missing";
    const width =
      Math.abs(p[27].x - p[28].x) /
      Math.max(0.001, Math.abs(p[11].x - p[12].x));
    return classify(
      Math.max(...arms) < 45 && width < 1.25,
      Math.min(...arms) > 115 && width > 1.35,
    );
  }
  if (family === "march") {
    if (!visible(11, 12, 23, 24, 25, 26)) return "missing";
    const knees = [0, 1].map(
      (s) =>
        (p[25 + s].y - p[23 + s].y) /
        Math.max(0.001, p[23 + s].y - p[11 + s].y),
    );
    return classify(Math.min(...knees) > 0.43, Math.min(...knees) < 0.24);
  }
  const joint = tracksElbow(id) || family === "hinge" ? 11 : 23;
  const stages = [joint, joint + 1].map((j) => {
    const chain = links(id, j);
    if (!visible(...chain)) return "missing";
    const [a, b, c] = chain.map((i) => p[i]);
    if (strict && (span(a, b) < 10 || span(b, c) < 10)) return "missing";
    return jointPhase(id, p, j, angle(a, b, c));
  });
  if (stages.includes("effort")) return "effort";
  if (
    ["squat", "pushup", "lunge"].includes(family) &&
    stages.includes("middle")
  )
    return "middle";
  return stages.find((s) => s !== "missing") ?? "missing";
}
export function counter(onReady?: () => void, requireTransit = false) {
  let transit = false,
    oppositeTransit = false,
    state: Phase = "missing",
    candidate: Phase = "missing",
    since = -1,
    previous = -Infinity,
    start = -1;
  return (
    next: Phase,
    now: number,
    observedTransit = next === "middle",
    otherObserved = true,
  ) => {
    if (
      now - previous > maxFrameGapMs ||
      now <= previous ||
      !Number.isFinite(now) ||
      next === "missing"
    ) {
      transit = oppositeTransit = false;
      state = "missing";
      candidate = "missing";
    }
    if (!Number.isFinite(now)) return false;
    previous = now;
    if (state !== "missing") {
      transit ||= observedTransit;
      oppositeTransit ||= otherObserved;
    }
    if (next !== candidate) {
      candidate = next;
      since = now;
    }
    if (now - since < stableMs || next === "middle" || next === "missing")
      return false;
    // A jump directly between endpoints can be a tracking glitch. After
    // a stable hold require fresh observed travel, including on the return.
    const moved = !requireTransit || (transit && oppositeTransit);
    transit = oppositeTransit = false;
    if (next === state) return false;
    if (next === "effort" && !moved) {
      state = "missing";
      return false;
    }
    if (next === "effort" && state !== "ready") return false;
    const rep =
      moved && state === "effort" && next === "ready" && now - start >= 220;
    if (next === "effort") start = now;
    state = next;
    if (state === "ready") onReady?.();
    return rep;
  };
}
