import type { GestureRecognizerResult } from "@mediapipe/tasks-vision";
import { maxFrameGapMs, type Point } from "./tracker.ts";

export type GestureControl = "talk" | "resume" | "stop";

// The hand model samples more slowly than the body model. A single
// tentative gesture at the top of a lift must not erase the return.
// Hold only the completed event, never part of a rep. Require two fresh
// clear hand checks before releasing it, well before a held stop can fire.
export function gestureReturn<T>() {
  let pending: { value: T; at: number; clearAt?: number } | undefined;
  function clear() {
    pending = undefined;
  }
  function read(
    value: T | undefined,
    tentative: boolean,
    t: number,
    handTime: number,
  ) {
    if (pending && (!(t > pending.at) || t - pending.at > 450)) clear();
    if (value !== undefined) {
      clear();
      if (!tentative) return value;
      pending = { value, at: t };
    }
    if (!pending) return;
    if (tentative) pending.clearAt = undefined;
    else if (handTime > pending.at) {
      pending.clearAt ??= handTime;
      if (handTime > pending.clearAt) {
        const rep = pending.value;
        clear();
        return rep;
      }
    }
  }
  return { read, clear };
}

type BodyView = { landmarks: Point[]; aspect: number };

// A weight near the shoulders can look like a hand. Only veto a
// contradiction when both wrists are reliably localized in the same
// source frame. A hidden wrist or the hand-only test must still allow stop.
function conflictsWithWrists(points: Point[], body?: BodyView) {
  if (!body || !(body.aspect > 0)) return false;
  const ys = points.map((p) => p.y);
  const span = Math.max(...ys) - Math.min(...ys);
  const threshold = Math.max(0.03, 0.75 * span);
  return [15, 16].every((i) => {
    const p = body.landmarks[i];
    return (
      p &&
      (p.visibility ?? 0) >= 0.9 &&
      (p.visibility ?? 0) <= 1 &&
      p.x >= 0 &&
      p.x <= 1 &&
      p.y >= 0 &&
      p.y <= 1 &&
      Math.hypot((p.x - points[0].x) * body.aspect, p.y - points[0].y) >
        threshold
    );
  });
}

// In a body workout both hands may be visible. Always prefer a stop, even
// if the other hand is still holding a previously accepted gesture.
function candidate(frame: GestureRecognizerResult, body?: BodyView) {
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
      if (
        ys[4] > ys[2] &&
        ys[4] >= fingers - 0.05 * height &&
        !conflictsWithWrists(points, body)
      )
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
  return (frame: GestureRecognizerResult, now: number, body?: BodyView) => {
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
    const next = candidate(frame, body);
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
