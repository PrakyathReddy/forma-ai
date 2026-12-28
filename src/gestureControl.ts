import type { GestureRecognizerResult } from "@mediapipe/tasks-vision";
import { maxFrameGapMs } from "./tracker.ts";

export type GestureControl = "talk" | "resume" | "stop";

// In a body workout both hands may be visible. Always prefer a stop, even
// if the other hand is still holding a previously accepted gesture.
function candidate(frame: GestureRecognizerResult) {
  let best: { action: GestureControl; side: string } | undefined;
  for (const [i, [gesture]] of frame.gestures.entries()) {
    const side = frame.handedness[i]?.[0]?.categoryName;
    const points = frame.landmarks[i];
    if (
      !side ||
      !gesture ||
      !(gesture.score >= 0.6 && gesture.score <= 1) ||
      points?.length !== 21 ||
      !points.every(({ x, y }) => x >= 0 && x <= 1 && y >= 0 && y <= 1)
    )
      continue;
    if (gesture.categoryName === "Thumb_Down") {
      // Extended arms in a squat can be classified as a sustained thumbs
      // down. Confirm that the tip points down past the curled fingers.
      // Allow a small projection error, independent of hand size or side.
      const ys = points.map((p) => p.y);
      const height = Math.max(...ys) - Math.min(...ys);
      const fingers = Math.max(...ys.slice(5));
      if (ys[4] > ys[2] && ys[4] >= fingers - 0.05 * height)
        return { action: "stop" as const, side };
      continue;
    }
    if (gesture.categoryName === "Victory") best = { action: "talk", side };
    if (!best && gesture.categoryName === "Thumb_Up")
      best = { action: "resume", side };
  }
  return best;
}

// Keep this latch for the camera lifetime. Opening a prompt or changing sets
// must not let the same held gesture fire again.
export function gestureControl() {
  let pending: ReturnType<typeof candidate>,
    latched: GestureControl | undefined,
    released: number | undefined,
    previous = -Infinity,
    since = 0;
  return (frame: GestureRecognizerResult, now: number) => {
    if (
      !Number.isFinite(now) ||
      now <= previous ||
      now - previous > maxFrameGapMs
    ) {
      pending = undefined;
      released = undefined;
    }
    if (!Number.isFinite(now)) return;
    previous = now;
    const next = candidate(frame);
    if (!next) {
      pending = undefined;
      released ??= now;
      if (now - released >= 200) latched = undefined;
      return;
    }
    released = undefined;
    const { action, side } = next;
    if (pending?.action !== action || pending.side !== side) since = now;
    pending = next;
    const fire =
      latched !== action && now - since >= (action === "stop" ? 550 : 800);
    if (fire) latched = action;
    return { action, fire, latched: latched === action };
  };
}
