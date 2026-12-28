import { initial } from "./domain.ts";
import type { Log } from "./memory.ts";
import type { SyncData } from "./syncData.ts";
import { totalReps, type Workout } from "./workout.ts";

// Compare the JSON values, ignoring property insertion order and optional
// fields omitted by the wire format. Array order is significant for plans.
function canonical(value: unknown) {
  return JSON.stringify(value, (_, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, v[k]]),
        )
      : v,
  );
}

function same(a: unknown, b: unknown) {
  return (
    a === b ||
    JSON.stringify(a) === JSON.stringify(b) ||
    canonical(a) === canonical(b)
  );
}

// Ordered ties must converge even if the same edits arrive in reverse order.
function winner<T>(a: T, b: T, change: number) {
  if (change) return change > 0 ? a : b;
  return canonical(a) > canonical(b) ? a : b;
}

function logKey(log: Log) {
  // Older logs predate session IDs. Optional details can be added later
  // without creating a second entry for the original workout.
  return log.sessionId
    ? "id:" + log.sessionId
    : "legacy:" +
        JSON.stringify([
          log.date,
          log.title,
          log.seconds,
          log.reps,
          log.sets,
          log.complete,
        ]);
}

function mergeLogs(base: Log[], local: Log[], remote: Log[]) {
  const index = (logs: Log[]) => new Map(logs.map((l) => [logKey(l), l]));
  const before = index(base),
    mine = index(local),
    theirs = index(remote);
  const logs: Log[] = [];
  for (const key of new Set([...mine.keys(), ...theirs.keys()])) {
    const a = mine.get(key),
      b = theirs.get(key),
      old = before.get(key);
    if (!a || !b) {
      // A missing row that both devices previously saw is a deletion. New
      // rows on either device survive even when the other cleared history.
      const added = a ?? b;
      if (!old && added) logs.push(added);
      continue;
    }
    // Two devices may independently finish the same session. Count it once.
    const progress =
      Number(a.complete) - Number(b.complete) ||
      a.reps - b.reps ||
      a.seconds - b.seconds;
    if (progress) logs.push(progress > 0 ? a : b);
    else if (same(a, b) || same(a, old)) logs.push(b);
    else if (same(b, old)) logs.push(a);
    else {
      const detail = Number(!!a.exerciseReps) - Number(!!b.exerciseReps);
      logs.push(winner(a, b, detail || a.date - b.date));
    }
  }
  return logs.sort((a, b) => {
    if (a.date !== b.date) return b.date - a.date;
    const x = logKey(a),
      y = logKey(b);
    return x < y ? -1 : x > y ? 1 : 0;
  });
}

function furthest(old: Workout | null, a: Workout, b: Workout) {
  // Keep an entire checkpoint. Combining counters from different versions
  // of an adapted plan could lose banked reps or count the same set twice.
  const progress = totalReps(a) - totalReps(b) || a.seconds - b.seconds;
  if (progress) return progress > 0 ? a : b;
  if (same(a, b) || same(a, old)) return b;
  if (same(b, old)) return a;
  const change =
    a.banked - b.banked ||
    Number(a.adapted) - Number(b.adapted) ||
    b.rest - a.rest;
  return winner(a, b, change);
}

export function mergeSync(
  base: SyncData | null,
  local: SyncData,
  remote: SyncData | null,
  prefer?: "local" | "remote",
): { data: SyncData; conflicts: string[] } {
  if (!remote)
    return {
      data: { ...local, activity: mergeLogs([], local.activity, []) },
      conflicts: [],
    };
  const conflicts: string[] = [];
  function field<T>(name: string, old: T, a: T, b: T): T {
    if (same(a, b) || same(a, old)) return b;
    if (same(b, old)) return a;
    if (!prefer) conflicts.push(name);
    return prefer === "remote" ? b : a;
  }

  const activity = mergeLogs(
    base?.activity ?? [],
    local.activity,
    remote.activity,
  );
  const closed = new Set(activity.map((l) => l.sessionId));
  // Clearing a previously logged workout must not reopen it on a stale tab.
  for (const row of base?.activity ?? []) closed.add(row.sessionId);
  const open = (w: Workout | null) => (w && !closed.has(w.id) ? w : null);
  const old = open(base?.inProgress ?? null);
  const a = open(local.inProgress),
    b = open(remote.inProgress);
  const data: SyncData = {
    plan: field("workout plan", base?.plan ?? initial, local.plan, remote.plan),
    memory: field(
      "saved backup",
      base?.memory ?? null,
      local.memory,
      remote.memory,
    ),
    restDay: field(
      "rest day",
      base?.restDay ?? null,
      local.restDay,
      remote.restDay,
    ),
    activity,
    inProgress:
      a && b && a.id === b.id
        ? furthest(old, a, b)
        : field("paused workout", old, a, b),
  };
  return { data, conflicts };
}
