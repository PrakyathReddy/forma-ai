import { curlId, moves, pulldownId, rowId, tracksElbow } from "./domain.ts";

export type Point = { x: number; y: number; visibility?: number };
export type Phase = "ready" | "effort" | "middle" | "missing";
export const stableMs = 65;
export const maxFrameGapMs = 450;
export function bendPhase(id: number, bend: number): Phase {
  if (bend > 154) return "ready";
  return bend < (tracksElbow(id) ? 108 : 118) ? "effort" : "middle";
}
// Angle alone cannot distinguish a curl, a row and a pulldown. Check postures
// from the same side as the arm. Missing landmarks break a partial rep.
export function jointPhase(
  id: number,
  p: Point[],
  first: number,
  degrees: number,
): Phase {
  const stage = bendPhase(id, degrees);
  if (id !== curlId && id !== rowId && id !== pulldownId) return stage;
  const shoulder = p[first],
    elbow = p[first + 2],
    wrist = p[first + 4];
  const dx = elbow.x - shoulder.x,
    dy = elbow.y - shoulder.y;
  const down = dy > Math.abs(dx);
  if (id === curlId) return down ? stage : "missing";
  const seen = (point: Point) =>
    point &&
    (point.visibility ?? 0) >= 0.7 &&
    (point.visibility ?? 0) <= 1 &&
    Number.isFinite(point.x + point.y);
  const hip = p[first + 12];
  if (!seen(hip)) return "missing";
  const hx = hip.x - shoulder.x,
    hy = hip.y - shoulder.y;
  if (Math.hypot(hx, hy) < 10) return "missing";
  if (id === rowId) {
    if (hy <= 0 || Math.abs(hx) <= 0.5 * hy) return "missing";
    if (stage === "ready" && (!down || wrist.y <= elbow.y)) return "middle";
    // In a row the elbow travels back toward the hip. Wrist flexion alone
    // with the elbow hanging below the shoulder must not count.
    if (stage === "effort" && Math.sign(hx) * dx <= 0.2 * Math.hypot(dx, dy))
      return "middle";
  } else {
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
  }
  return stage;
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
export function phase(id: number, p: Point[]): Phase {
  if (!moves[id]) return "missing";
  const seen = (...ids: number[]) =>
    ids.every(
      (i) =>
        p[i] &&
        (p[i].visibility ?? 1) > 0.55 &&
        Number.isFinite(p[i].x + p[i].y),
    );
  const classify = (neutral: boolean, active: boolean): Phase =>
    neutral ? "ready" : active ? "effort" : "middle";
  if (id === 2 || id === 5) {
    if (!seen(11, 12, 13, 14, 23, 24)) return "missing";
    const arms = [0, 1].map((s) => angle(p[23 + s], p[11 + s], p[13 + s]));
    if (id === 5)
      return classify(Math.max(...arms) < 35, Math.min(...arms) > 73);
    if (!seen(27, 28)) return "missing";
    const width =
      Math.abs(p[27].x - p[28].x) /
      Math.max(0.001, Math.abs(p[11].x - p[12].x));
    return classify(
      Math.max(...arms) < 45 && width < 1.25,
      Math.min(...arms) > 115 && width > 1.35,
    );
  }
  if (id === 3) {
    if (!seen(11, 12, 23, 24, 25, 26)) return "missing";
    const knees = [0, 1].map(
      (s) =>
        (p[25 + s].y - p[23 + s].y) /
        Math.max(0.001, p[23 + s].y - p[11 + s].y),
    );
    return classify(Math.min(...knees) > 0.43, Math.min(...knees) < 0.24);
  }
  const joint = tracksElbow(id) ? 11 : 23;
  const sides = [0, 1].filter((s) =>
    seen(joint + s, joint + 2 + s, joint + 4 + s),
  );
  if (!sides.length) return "missing";
  if (id === curlId || id === rowId || id === pulldownId) {
    const stages = sides.map((s) =>
      jointPhase(
        id,
        p,
        joint + s,
        angle(p[joint + s], p[joint + s + 2], p[joint + s + 4]),
      ),
    );
    return stages.includes("effort")
      ? "effort"
      : (stages.find((s) => s !== "missing") ?? "missing");
  }
  const bends = sides.map((s) =>
    angle(p[joint + s], p[joint + 2 + s], p[joint + 4 + s]),
  );
  return bendPhase(id, Math.min(...bends));
}
export function counter(onReady?: () => void) {
  let state: Phase = "missing",
    candidate: Phase = "missing",
    since = -1,
    previous = -Infinity,
    start = -1;
  return (next: Phase, now: number) => {
    if (now - previous > maxFrameGapMs) {
      state = "missing";
      candidate = "missing";
    }
    previous = now;
    if (next !== candidate) {
      candidate = next;
      since = now;
    }
    if (now - since < stableMs || next === "middle" || next === state)
      return false;
    if (next === "missing") {
      state = "missing";
      return false;
    }
    if (next === "effort" && state !== "ready") return false;
    const rep = state === "effort" && next === "ready" && now - start >= 220;
    if (next === "effort") start = now;
    state = next;
    if (state === "ready") onReady?.();
    return rep;
  };
}
