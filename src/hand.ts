import { maxFrameGapMs, stableMs } from "./tracker.ts";

type Gesture = { categoryName: string; score: number };
type Step = "open" | "close" | "reopen";
type HandFrame = { rep: boolean; step: Step; durationMs?: number };

// A step names the next pose to hold. Reopening also arms the next cycle.
export function handTracker() {
  let step: Step = "open";
  let hand: string | undefined, since: number | undefined;
  let previous = -Infinity,
    lastClear = -Infinity,
    lastPalm = 0;

  return (
    gesture: Gesture | undefined,
    side: string | undefined,
    now: number,
  ): HandFrame => {
    // A missing hand cancels the cycle. Brief unclassified transitions can
    // retain a completed step, but never contribute to a stable hold.
    const usable = gesture && (side === "Left" || side === "Right");
    if (
      !usable ||
      !Number.isFinite(now) ||
      hand !== side ||
      now <= previous ||
      now - lastClear > maxFrameGapMs
    ) {
      step = "open";
      since = undefined;
      lastClear = -Infinity;
      if (!usable || !Number.isFinite(now)) return { rep: false, step };
    }
    previous = now;
    hand = side;
    // Clear open palms can score near 0.60. Require a stable sequence
    // across frames rather than a single high-scoring detection.
    const pose =
      gesture.score >= 0.55 && gesture.score <= 1 ? gesture.categoryName : "";
    const palm = pose === "Open_Palm",
      fist = pose === "Closed_Fist";
    if (palm || fist) lastClear = now;
    if (step === "close" && palm) lastPalm = now;

    if (step === "close" ? fist : palm) since ??= now;
    else since = undefined;
    if (since === undefined || now - since < stableMs)
      return { rep: false, step };

    // Exclude both the idle hold before closing and the reopen debounce.
    const start = since;
    since = undefined;
    if (step === "close") {
      step = "reopen";
      return { rep: false, step };
    }
    const rep = step === "reopen";
    const durationMs = Math.round(start - lastPalm);
    lastPalm = now;
    step = "close";
    return rep ? { rep, step, durationMs } : { rep, step };
  };
}

// Check framing in the original camera image, independent of display zoom.
// Only suggest moving closer before arming the first open palm. A closing
// fist naturally gets smaller and must not invalidate an active cycle.
export function handFraming(points: { x: number; y: number }[] = []) {
  if (points.length !== 21) return "Show one whole hand";
  if (
    points.some(
      ({ x, y }) =>
        !Number.isFinite(x) ||
        !Number.isFinite(y) ||
        x < 0 ||
        x > 1 ||
        y < 0 ||
        y > 1,
    )
  )
    return "Move your hand toward the center";
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y);
  if (
    Math.max(
      Math.max(...xs) - Math.min(...xs),
      Math.max(...ys) - Math.min(...ys),
    ) < 0.12
  )
    return "Bring your palm closer";
}
