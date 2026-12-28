import { ledgerMatches, type SetLog } from "./training.ts";
import {
  applyLoadLimit,
  buildBackup,
  durationSeconds,
  validLimits,
  type Limits,
} from "./backup.ts";
import {
  maxPlanItems,
  moves,
  standingMove,
  validPlan,
  type Plan,
} from "./domain.ts";
import { validExerciseReps, type Backup, type Log } from "./memory.ts";

// Only the approved plan and progress go to storage. Camera samples, audio,
// transcripts, pending suggestions and device permissions stay out of it.
export type Workout = {
  id: string;
  training?: SetLog[];
  plan: Plan;
  limits: Limits;
  memoryId?: string;
  backup: boolean;
  adapted: boolean;
  deadline?: number;
  // Only present when the user finished but the Activity write failed.
  pendingAt?: number;
  index: number;
  count: number;
  banked: number;
  bankedByExercise?: Record<number, number>;
  priorSets: number;
  camera: number;
  seconds: number;
  rest: number;
};

export function startWorkout(
  plan: Plan,
  choice?: Backup,
  memoryId?: string,
): Workout {
  return {
    id: crypto.randomUUID(),
    plan: choice?.plan ?? plan,
    backup: !!choice,
    memoryId,
    limits: choice?.limits ?? {
      seconds: 900,
      quiet: false,
      standing: false,
      avoid: [],
    },
    index: 0,
    count: 0,
    banked: 0,
    priorSets: 0,
    camera: 0,
    seconds: 0,
    rest: 0,
    adapted: false,
  };
}
export function exercise(w: Workout) {
  return w.plan.items[w.index % w.plan.items.length];
}
const repSum = (items: Plan["items"]) => items.reduce((n, x) => n + x.reps, 0);
export function totalReps(w: Workout) {
  const { items } = w.plan;
  return (
    w.banked +
    Math.floor(w.index / items.length) * repSum(items) +
    repSum(items.slice(0, w.index % items.length)) +
    w.count
  );
}

// Derive current work from the same set cursor used for the session total.
// Only a plan change needs a snapshot, so reloads and manual set completion
// cannot increment a second running counter.
function exerciseTotals(w: Workout): Log["exerciseReps"] {
  if (w.banked && !validExerciseReps(w.bankedByExercise, w.banked)) return;
  const totals: Record<number, number> = w.banked
    ? { ...w.bankedByExercise }
    : {};
  const { items } = w.plan;
  for (let i = 0; i < w.index; i++) {
    const { id, reps } = items[i % items.length];
    totals[id] = (totals[id] ?? 0) + reps;
  }
  if (w.count) {
    const { id } = exercise(w);
    totals[id] = (totals[id] ?? 0) + w.count;
  }
  return totals;
}
export function finished(w: Workout) {
  return w.index === w.plan.rounds * w.plan.items.length;
}
const whole = (n: number) => Number.isSafeInteger(n) && n >= 0;
export function recover(value: unknown, logs: Log[]): Workout | null {
  if (!value || typeof value !== "object") return null;
  const w = value as Workout;
  if (
    typeof w.id !== "string" ||
    !w.id ||
    logs.some((l) => l?.sessionId === w.id) ||
    !validPlan(w.plan) ||
    !validLimits(w.limits) ||
    typeof w.backup !== "boolean" ||
    typeof w.adapted !== "boolean" ||
    (w.memoryId !== undefined &&
      (typeof w.memoryId !== "string" || !w.backup || w.adapted)) ||
    (w.deadline !== undefined && (!w.adapted || !whole(w.deadline))) ||
    ![
      w.index,
      w.count,
      w.banked,
      w.camera,
      w.seconds,
      w.rest,
      w.priorSets,
    ].every(whole) ||
    w.index > w.plan.items.length * w.plan.rounds ||
    (w.pendingAt !== undefined &&
      (!whole(w.pendingAt) || w.pendingAt > 8.64e15 || !totalReps(w))) ||
    (finished(w) &&
      (w.pendingAt === undefined || w.count !== 0 || w.rest !== 0)) ||
    w.count >= exercise(w).reps ||
    w.rest > 30 ||
    w.priorSets + w.index > maxPlanItems * 4 ||
    totalReps(w) > maxPlanItems * 4 * 30 ||
    (!w.adapted && (w.banked || w.priorSets)) ||
    w.camera > totalReps(w)
  )
    return null;
  if (
    w.bankedByExercise !== undefined &&
    !validExerciseReps(w.bankedByExercise, w.banked)
  )
    return { ...w, bankedByExercise: undefined };
  if (w.training !== undefined) {
    const last = Array.isArray(w.training) ? w.training.at(-1) : undefined;
    if (
      !ledgerMatches(
        w.training,
        totalReps(w),
        w.camera,
        w.priorSets + w.index,
        exerciseTotals(w),
      ) ||
      (w.count &&
        (!last ||
          last.reps !== w.count ||
          last.id !== exercise(w).id ||
          last.target !== exercise(w).reps))
    )
      return { ...w, training: undefined };
  }
  return w;
}

export function record(
  w: Workout,
  source: "manual" | "camera" | "all",
): Workout {
  if (w.rest || finished(w)) return w;
  const target = exercise(w).reps;
  const count = source === "all" ? target : w.count + 1;
  const camera = w.camera + Number(source === "camera");
  // A plan change banks the partial row; its replacement starts a new
  // one. Never reconstruct missing sets for a legacy checkpoint.
  if (w.training || !totalReps(w)) {
    const training = [...(w.training ?? [])];
    const prior = w.count ? training.pop() : undefined;
    training.push({
      id: exercise(w).id,
      target,
      reps: count,
      camera: (prior?.camera ?? 0) + Number(source === "camera"),
    });
    w = { ...w, training };
  }
  if (count < target) return { ...w, count, camera };
  const next = { ...w, count: 0, index: w.index + 1, camera };
  return { ...next, rest: finished(next) ? 0 : 30 };
}

export function logWorkout(w: Workout, now: number): Log {
  return {
    sessionId: w.id,
    ...(w.training && { training: w.training }),
    date: now,
    title: w.plan.title,
    seconds: w.seconds,
    reps: totalReps(w),
    exerciseReps: exerciseTotals(w),
    camera: w.camera,
    sets: w.priorSets + w.index,
    complete: finished(w),
    adapted: w.adapted,
    banked: w.banked,
    backup: w.backup,
    memoryId: w.memoryId,
  };
}

// Display the partial second in which a rep still counts. Planning uses only
// whole available seconds, so it can never promise time that does not exist.
export function countdown(deadline: number, now: number) {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

export function timeLeft(deadline: number, now: number) {
  return Math.max(0, Math.floor((deadline - now) / 1000));
}

// Both spoken and manual changes can use only the unfinished part of this round.
export function remainingItems(w: Workout, limits: Limits) {
  if (!validLimits(limits) || finished(w)) return [];
  return w.plan.items
    .slice(w.index % w.plan.items.length)
    .map((item, i) => ({
      ...applyLoadLimit(item, limits),
      reps: item.reps - (i === 0 ? w.count : 0),
    }))
    .filter(
      ({ id }) =>
        !limits.avoid.includes(id) &&
        (!limits.standing || standingMove(id)) &&
        !(limits.quiet && (id === 2 || id === 3)),
    );
}
export function adjustedFinish(
  w: Workout,
  items: Plan["items"],
  limits: Limits,
  deadline?: number,
): Workout {
  return {
    ...w,
    plan: { title: "Adjusted finish", rounds: 1, items },
    limits,
    deadline,
    memoryId: undefined,
    banked: totalReps(w),
    bankedByExercise: exerciseTotals(w),
    priorSets: w.priorSets + w.index,
    index: 0,
    count: 0,
    adapted: true,
  };
}
export function proposeFinish(
  w: Workout,
  limits: Limits,
  deadline: number | undefined,
  now: number,
): Workout | null {
  const items = remainingItems(w, limits);
  if (!items.length) return null;
  const available =
    deadline === undefined
      ? limits.seconds
      : Math.min(limits.seconds, timeLeft(deadline, now));
  // Leave a little room for review. Recheck against the actual clock on approval.
  const budget = available - w.rest;
  if (budget < 4) return null;
  const base = { title: "Adjusted finish", rounds: 1, items };
  const plan =
    budget < 15
      ? {
          ...base,
          items: [
            {
              ...items[0],
              reps: Math.min(items[0].reps, Math.floor(budget / 4)),
            },
          ],
        }
      : buildBackup(base, { ...limits, seconds: Math.max(15, budget - 5) });
  if (!plan || durationSeconds(plan) + w.rest > available) return null;
  return adjustedFinish(w, plan.items, limits, deadline);
}

export function fits(w: Workout, now: number) {
  return (
    w.deadline === undefined ||
    durationSeconds(w.plan) + w.rest <= timeLeft(w.deadline, now)
  );
}
