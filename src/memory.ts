import type { SetLog } from "./training.ts";
import { moves, validPlan, type Plan } from "./domain.ts";
import { buildBackup, validLimits, type Limits } from "./backup.ts";

export type Backup = { plan: Plan; cue: string; limits: Limits };
export type Memory = Backup & { id: string };
export type Log = {
  sessionId?: string;
  training?: SetLog[];
  camera?: number;
  adapted?: boolean;
  banked?: number;
  date: number;
  title: string;
  seconds: number;
  reps: number;
  // Absent for older sessions whose original exercises are unknown.
  exerciseReps?: Record<number, number>;
  sets: number;
  complete: boolean;
  backup?: boolean;
  memoryId?: string;
};

// Validate optional detail independently. A missing or stale breakdown
// should never erase a saved session or assign its reps to a new exercise.
export function validExerciseReps(
  value: unknown,
  total: number,
): value is Record<number, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  let sum = 0;
  for (const [key, reps] of Object.entries(value)) {
    const id = Number(key);
    if (
      !Number.isInteger(id) ||
      String(id) !== key ||
      !moves[id] ||
      !Number.isSafeInteger(reps) ||
      reps <= 0
    )
      return false;
    sum += reps;
  }
  return sum === total;
}

export type CoachContext = {
  mode: "studio" | "backup" | "comeback";
  backup?: Backup;
  daysAway?: number;
  last?: { complete: boolean; reps: number; backup: boolean };
  wins?: number;
};
export type CoachReply = {
  reply: string;
  plan: Plan | null;
  kind: "normal" | "backup" | "rest" | "clarify";
  limits?: Limits;
  cue?: string;
};

export function sameRoutine(a: Plan, b: Plan) {
  return (
    a.rounds === b.rounds &&
    a.items.length === b.items.length &&
    a.items.every(
      ({ id, reps }, i) =>
        b.items[i].id === id &&
        b.items[i].reps === reps &&
        a.items[i].kg === b.items[i].kg,
    )
  );
}

// Rep counts only establish a repeat for the same saved occasion.
export function sameBackup(a: Backup, b: Backup) {
  return a.cue === b.cue && sameRoutine(a.plan, b.plan);
}

export function validBackup(value: unknown): value is Backup {
  if (!value || typeof value !== "object") return false;
  const { plan, cue, limits } = value as Backup;
  return (
    typeof cue === "string" &&
    cue.length <= 100 &&
    validPlan(plan) &&
    validLimits(limits) &&
    buildBackup(plan, limits) === plan
  );
}

export function validMemory(value: unknown): value is Memory {
  return (
    validBackup(value) &&
    "id" in value &&
    typeof value.id === "string" &&
    !!value.id
  );
}

// Calendar days rather than elapsed 24-hour periods, including across DST.
export function dayOf(time: number) {
  const d = new Date(time);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;
}

export function historyFor(logs: Log[], memory: Memory | null, today: number) {
  const sessions = logs.filter(
    (l) => l?.reps > 0 && Number.isFinite(l.date) && dayOf(l.date) <= today,
  );
  const last = sessions[0];
  const daysAway = last ? today - dayOf(last.date) : undefined;
  const wins = memory
    ? sessions.filter((l) => l.complete && l.memoryId === memory.id)
    : [];
  return {
    last,
    daysAway,
    wins,
    returning: daysAway !== undefined && daysAway >= 2,
  };
}
export type History = ReturnType<typeof historyFor>;

export function contextFor(
  mode: CoachContext["mode"],
  history: History,
  memory: Memory | null,
  draft?: Backup,
): CoachContext {
  const { last, daysAway, wins } = history;
  const source = draft ?? memory;
  const context: CoachContext = { mode };
  if (source) {
    context.backup = {
      plan: source.plan,
      cue: source.cue,
      limits: source.limits,
    };
    context.wins = memory && sameBackup(memory, source) ? wins.length : 0;
  }
  if (mode === "comeback" && last) {
    context.daysAway = daysAway;
    context.last = {
      complete: last.complete,
      reps: last.reps,
      backup: !!last.backup,
    };
  }
  return context;
}
export function repText(count: number) {
  return count + (count === 1 ? " rep" : " reps");
}
export function durationText(seconds: number) {
  const full = Math.floor(seconds / 60),
    rest = seconds % 60;
  return [full && full + " min", rest && rest + " sec"]
    .filter(Boolean)
    .join(" ");
}
