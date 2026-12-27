export type Point = { x: number; y: number; visibility?: number };
export type Phase = "ready" | "effort" | "middle" | "missing";
export const stableMs = 65;
export const maxFrameGapMs = 450;
export function bendPhase(id: number, bend: number): Phase {
  if (bend > 154) return "ready";
  return bend < (id === 1 ? 108 : 118) ? "effort" : "middle";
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
  const joint = id === 1 ? 11 : 23;
  const sides = [0, 1].filter((s) =>
    seen(joint + s, joint + 2 + s, joint + 4 + s),
  );
  if (!sides.length) return "missing";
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
