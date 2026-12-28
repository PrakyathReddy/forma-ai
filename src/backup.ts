import {
  moves,
  standingMove,
  needsEquipment,
  validPlan,
  type SetItem,
  type Plan,
} from "./domain.ts";

export type Limits = {
  seconds: number;
  quiet: boolean;
  standing: boolean;
  avoid: number[];
};

// Keep voice exclusions and manual filters in the same persistent id space.
export const equipmentIds = moves.flatMap((_, id) =>
  needsEquipment(id) ? [id] : [],
);
export const bodyweightOnly = (limits: Limits) =>
  equipmentIds.every((id) => limits.avoid.includes(id));

// A lateral raise or a curl can still be done without the optional load.
// Never copy that target into a bodyweight-only finish.
export function applyLoadLimit(item: SetItem, limits: Limits): SetItem {
  if (item.kg !== undefined && bodyweightOnly(limits))
    return { id: item.id, reps: item.reps };
  return item;
}

// The server sees ids and reps only. Recover a previously chosen weight on
// this device, exclusively on the same movement in an adapted backup.
export function restoreBackupTargets(
  base: Plan,
  adapted: Plan,
  limits: Limits,
): Plan {
  return {
    ...adapted,
    items: adapted.items.map(({ id, reps }) => {
      const kg = base.items.find((x) => x.id === id)?.kg;
      return applyLoadLimit(
        kg === undefined ? { id, reps } : { id, reps, kg },
        limits,
      );
    }),
  };
}

export function validLimits(x: unknown): x is Limits {
  if (!x || typeof x !== "object") return false;
  const { seconds, quiet, standing, avoid } = x as Limits;
  return (
    Number.isInteger(seconds) &&
    seconds >= 15 &&
    seconds <= 900 &&
    typeof quiet === "boolean" &&
    typeof standing === "boolean" &&
    Array.isArray(avoid) &&
    avoid.length <= moves.length &&
    new Set(avoid).size === avoid.length &&
    [...avoid].every((id) => Number.isInteger(id) && !!moves[id])
  );
}

// Match the player's rest after every set except the last, including round breaks.
export function durationSeconds(plan: Plan): number {
  const perRound = plan.items.reduce((sum, x) => sum + 4 * x.reps + 30, 0);
  return perRound * plan.rounds - 30;
}

export function buildBackup(base: Plan, limits: Limits): Plan | null {
  if (!validPlan(base) || !validLimits(limits)) return null;
  const { quiet, standing, avoid, seconds } = limits;
  const allowed = (id: number) =>
    !avoid.includes(id) &&
    !(quiet && (id === 2 || id === 3)) &&
    (!standing || standingMove(id));

  const items = base.items
    .filter(({ id }) => allowed(id))
    .map((item) => applyLoadLimit(item, limits));
  if (
    items.length === base.items.length &&
    items.every((item, i) => item === base.items[i]) &&
    durationSeconds(base) <= seconds
  )
    return base;

  const plan: Plan = {
    title: quiet ? "Quiet backup" : "Short backup",
    rounds: base.rounds,
    items,
  };
  if (!items.length) {
    // Offer one set of lateral arm raises only when the original moves are ruled out.
    if (!allowed(5)) return null;
    plan.rounds = 1;
    items.push({ id: 5, reps: Math.min(8, ...base.items.map((x) => x.reps)) });
  }

  // Prefer familiar sets at the original pace. Never add rounds to fill time.
  while (plan.rounds > 1 && durationSeconds(plan) > seconds) plan.rounds--;
  if (durationSeconds(plan) <= seconds) return plan;

  // Shorten the last remaining round. Drop a set rather than fitting several
  // token reps around long rests. Keep any intentionally smaller rep counts.
  const capped = (max: number) => ({
    ...plan,
    items: items.map((item) => ({ ...item, reps: Math.min(item.reps, max) })),
  });
  while (items.length > 1 && durationSeconds(capped(6)) > seconds) items.pop();
  for (let cap = Math.max(...items.map((x) => x.reps)); cap > 0; cap--) {
    const candidate = capped(cap);
    if (durationSeconds(candidate) <= seconds) return candidate;
  }
  return null;
}
