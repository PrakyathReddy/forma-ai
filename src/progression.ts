import { type Plan, type SetItem } from "./domain.ts";
import { dayOf, type Log } from "./memory.ts";
import { usableForm, validTraining, type SetLog } from "./training.ts";

export type Change = {
  id: number;
  from: number;
  to: number;
  reason: string;
  kg: number;
  nextKg: number;
};
export type Decision = { id: number; reason: string; change?: Change };
export function loadLabel(kg: number) {
  return kg ? kg + " kg" : "bodyweight";
}

// A conservative planning rule, not a measure of recovery or safe maximum
// load. Require repeatable performance on two separate recent training days.
// Unknown effort or a change in conditions never authorizes a higher target.
function evaluate(item: SetItem, rounds: number, history: Log[]): Decision {
  const { id, reps } = item;
  const hold = (reason: string) => ({ id, reason });
  if (id === 2 || id === 3) return hold("Cardio pace stays self-selected.");
  const sessions = history
    .filter(
      (l) =>
        l.exerciseReps?.[id] ||
        (validTraining(l.training, l.reps) &&
          l.training.some((s) => s.id === id)),
    )
    .slice(0, 2);
  if (
    sessions.length < 2 ||
    dayOf(sessions[0].date) === dayOf(sessions[1].date)
  )
    return hold("Repeat on two separate days in the last four weeks.");
  const groups: SetLog[][] = [];
  for (const log of sessions) {
    if (!log.complete || log.adapted || log.backup)
      return hold("Keep the target after a shortened or adjusted workout.");
    if (!validTraining(log.training, log.reps))
      return hold("Two workouts with set details are needed.");
    const sets = log.training.filter((s) => s.id === id);
    if (
      sets.length !== rounds ||
      sets.some((s) => s.target !== reps || s.reps !== reps)
    )
      return hold(
        "Repeat the current reps and rounds twice before increasing.",
      );
    groups.push(sets);
  }
  const rows = groups.flat(),
    kg = rows[0].kg;
  if (
    kg === undefined ||
    rows.some((s) => s.kg === undefined || s.effort === undefined)
  )
    return hold("Log kg and effort for each set. Use 0 kg for bodyweight.");
  if (id < 5 && kg > 0)
    return hold("This movement supports bodyweight targets only.");
  if (
    rows.some((s) => s.kg !== kg) ||
    (item.kg !== undefined && item.kg !== kg)
  )
    return hold("Compare sets at the same weight first.");
  if (rows.some((s) => s.effort! > 7))
    return hold(
      "Effort exceeded 7/10. Keep the target or reduce it if needed.",
    );
  const hasCamera = rows.some((s) => s.camera > 0);
  let evidence = "Based on logged effort only.";
  if (hasCamera) {
    // New variants have replay coverage, but no independent field validation.
    // Do not turn a beta score or a missed rep into a higher load or rep target.
    if (id >= 9)
      return hold(
        "Camera scoring is in beta for this exercise. Review the set before changing targets.",
      );
    if (rows.some((s) => !usableForm(s)))
      return hold(
        "Camera coverage is insufficient for a consistent comparison.",
      );
    const sides = new Set(rows.map((s) => s.form!.side));
    if (sides.size > 1 || sides.has(undefined))
      return hold("Use the same camera side for each set.");
    for (const [i, s] of groups[0].entries()) {
      const a = s.form!,
        b = groups[1][i].form!;
      if (
        a.score < 80 ||
        b.score < 80 ||
        a.score < b.score - 5 ||
        a.range < 0.9 * b.range ||
        a.spread > Math.max(10, a.range * 0.2)
      )
        return hold(
          "Control or range varied. Repeat at the same load and review your movement.",
        );
    }
    evidence = "Camera control and range were steady.";
  }
  // Never silently round up to a machine increment. If the smallest
  // 0.25 kg step exceeds 2.5%, add one rep instead.
  const bump = id >= 5 && reps >= 12 && kg > 0 ? Math.floor(kg / 10) * 0.25 : 0;
  const nextKg = kg + bump <= 1000 ? Number((kg + bump).toFixed(2)) : kg;
  if (reps === 30 && nextKg === kg)
    return hold("At the rep limit. Review your exercise and load.");
  const to = nextKg !== kg ? reps - 2 : reps + 1;
  const reason =
    "Both workouts completed at " +
    loadLabel(kg) +
    " with effort ≤7/10. " +
    evidence +
    (nextKg !== kg ? " Use this step only if your equipment supports it." : "");
  return { id, reason, change: { id, from: reps, to, kg, nextKg, reason } };
}
export function progression(plan: Plan, logs: Log[], today: number) {
  const history = logs
    .filter(
      (l) =>
        dayOf(l.date) > today - 28 &&
        dayOf(l.date) <= today &&
        l.date <= Date.now(),
    )
    .sort((a, b) => b.date - a.date);
  const decisions = plan.items.map((item) =>
    evaluate(item, plan.rounds, history),
  );
  const changes = decisions.flatMap((d) => (d.change ? [d.change] : []));
  const next: Plan = {
    ...plan,
    items: plan.items.map((item, i) => {
      const c = decisions[i].change;
      return c
        ? {
            ...item,
            reps: c.to,
            ...(item.id >= 5 && c.nextKg > 0 ? { kg: c.nextKg } : {}),
          }
        : item;
    }),
  };
  return { next, changes, decisions };
}
