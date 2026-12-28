import type { Limits } from "./backup.ts";
import {
  adjustedFinish,
  exercise,
  remainingItems,
  timeLeft,
  type Workout,
} from "./workout.ts";

// Only consecutive, camera-measured completions of the same exercise belong
// here. The interval includes standing time omitted by the joint tracker.
export function estimatePace(repTimes: number[]): number | undefined {
  if (repTimes.length < 4) return;
  const [a, b, c, d] = repTimes.slice(-4);
  const gaps = [b - a, c - b, d - c];
  if (!gaps.every((ms) => ms >= 300 && ms <= 15000)) return;
  return secondsPerRep(gaps.sort((x, y) => x - y)[1] / 1000);
}

function secondsPerRep(pace: number | undefined) {
  return pace !== undefined && Number.isFinite(pace)
    ? Math.max(4, Math.ceil(pace))
    : 4;
}

// The spoken proposal always describes exactly one set. Keep the measured
// pace local to this review and pass undefined if the movement changed.
export function voiceDuration(next: Workout, pace: number | undefined) {
  return next.rest + exercise(next).reps * secondsPerRep(pace);
}

export function voiceFits(
  next: Workout,
  now: number,
  pace: number | undefined,
) {
  const duration = voiceDuration(next, pace);
  return (
    duration <= next.limits.seconds &&
    (next.deadline === undefined || duration <= timeLeft(next.deadline, now))
  );
}

export function proposeVoiceFinish(
  work: Workout,
  limits: Limits,
  deadline: number | undefined,
  now: number,
  breakSeconds: number,
  pace: number | undefined,
): Workout | null {
  if (!Number.isInteger(breakSeconds) || breakSeconds < 0 || breakSeconds > 30)
    return null;
  const rest = Math.max(work.rest, breakSeconds);
  const until = deadline ?? work.deadline;
  const [target] = remainingItems(work, limits);
  if (!target) return null;
  const { id, reps: remaining } = target;
  const sameMove = id === exercise(work).id;
  const seconds = secondsPerRep(sameMove ? pace : undefined);
  // Allow for playback and a spoken response. Recheck the exact proposal at
  // confirmation. Never borrow from a requested break to squeeze in a rep.
  const available =
    until === undefined
      ? limits.seconds
      : Math.min(limits.seconds, timeLeft(until, now) - 15);
  const active = Math.min(60, available - rest);
  const reps = Math.min(remaining, Math.floor(active / seconds));
  if (!(reps > 0)) return null;
  return adjustedFinish(
    { ...work, rest },
    [{ ...target, reps }],
    limits,
    until,
  );
}
