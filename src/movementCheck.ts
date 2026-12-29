import { maxFrameGapMs } from "./tracker.ts";

// Five squeezes leave room for two baseline reps and two slower ones.
// Compare against the longer baseline to be conservative on a quick start.
export function handSlowing(times: number[]) {
  if (times.length < 4) return false;
  const [a, b] = times;
  const recent = times.slice(-2);
  if (
    ![a, b, ...recent].every(
      (t) => Number.isFinite(t) && t >= 150 && t <= 10000,
    )
  )
    return false;
  const base = Math.max(a, b);
  return recent.every((t) => t - base >= Math.max(400, base * 0.4));
}

export type CheckReason = "slower" | "idle";
// Advance only on fresh, visible frames at the start position. A sleeping
// tab, a lost hand or a held weight is never evidence of a rest.
export function movementCheck(initialCount = 0) {
  let last = -Infinity,
    since = 0,
    previous = initialCount,
    asked = -Infinity;
  let armed = false,
    slowing = false,
    slowOffered = false;
  return (
    t: number,
    neutral: boolean,
    count: number,
    slow: boolean,
    canAsk: boolean,
  ): CheckReason | undefined => {
    const newRep = count !== previous;
    if (newRep) {
      previous = count;
      armed = count > 0;
      if (!slow) slowOffered = false;
      slowing = slow && !slowOffered;
    }
    const gap = t - last;
    last = t;
    if (newRep || !neutral || gap <= 0 || gap > maxFrameGapMs || !canAsk)
      since = t;
    if (!neutral || !count || !armed || !canAsk || t - asked < 22000) return;
    const reason = slowing ? "slower" : "idle";
    if (t - since < (slowing ? 150 : 7000)) return;
    armed = false;
    slowOffered = slow;
    asked = t;
    return reason;
  };
}
