import { calibratedTracker, type CameraReading } from "./calibration.ts";
import type { Point } from "./tracker.ts";

// The last frame before “go” might be the only neutral we get. Retain a
// warmed counter only while a neutral hold is still being observed. No
// video, rep or form score can carry over from a preview or voice turn.
export function startPosition(id: number) {
  let warm: ReturnType<typeof calibratedTracker> | undefined;
  let confirmedAt = -Infinity;
  function clear() {
    warm = undefined;
    confirmedAt = -Infinity;
  }
  function observe(
    frame: CameraReading,
    points: Point[],
    t: number,
    w: number,
    h: number,
  ) {
    if (frame.status !== "steady" && frame.status !== "ready") return clear();
    if (frame.status === "steady" && confirmedAt !== -Infinity) clear();
    warm ??= calibratedTracker(id);
    const live = warm(points, t, w, h);
    if (
      frame.status === "ready" &&
      live.status === "ready" &&
      live.counterReady &&
      !live.rep &&
      live.joint === frame.joint
    )
      confirmedAt = t;
    else confirmedAt = -Infinity;
  }
  function take(t: number) {
    const tracker =
      t > confirmedAt && t - confirmedAt <= 180 ? warm : undefined;
    clear();
    return tracker;
  }
  return { observe, clear, take };
}
