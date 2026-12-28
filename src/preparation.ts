import { moves, validPlan, type Plan } from "./domain.ts";

// Optional external resistance (for example, curls) can be planned even
// when a movement is also demonstrated without weights.
export function equipmentFor(id: number, loaded: boolean) {
  return loaded && moves[id].gear === "Bodyweight"
    ? "External weight"
    : moves[id].gear;
}
export type SetupPriority = "view" | "gear";
export function changes(plan: Plan, key: SetupPriority) {
  const sequence = plan.items.map(({ id, kg }) =>
    key === "gear" ? equipmentFor(id, !!kg) : moves[id].view,
  );
  return (
    sequence.filter((v, i) => i > 0 && sequence[i - 1] !== v).length *
      plan.rounds +
    (sequence[0] !== sequence.at(-1) ? plan.rounds - 1 : 0)
  );
}
export function reorder(
  plan: Plan,
  order: unknown,
  key: SetupPriority,
): Plan | undefined {
  if (
    !validPlan(plan) ||
    !Array.isArray(order) ||
    order.length !== plan.items.length ||
    order[0] !== plan.items[0].id ||
    new Set(order).size !== order.length
  )
    return;
  const known = new Map(plan.items.map((item) => [item.id, item]));
  if (!order.every((id) => known.has(id))) return;
  const next = { ...plan, items: order.map((id) => known.get(id)!) };
  if (changes(next, key) > changes(plan, key)) return;
  return next;
}
