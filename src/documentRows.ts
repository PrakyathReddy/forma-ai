import {
  maxPlanItems,
  moves,
  validKg,
  validPlan,
  type Plan,
} from "./domain.ts";
import type { Entry } from "./libraryData.ts";

export type ReadExercise = {
  exercise: string;
  sets: string;
  reps: string;
  load: string;
  rest: string;
  uncertain: string[];
};

export type DraftExercise = {
  source: ReadExercise;
  include: boolean;
  id: string;
  guideOnly: boolean;
  reps: string;
  kg: string;
};

const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[-\s]+/g, " ")
    .trim();
const repCount = (s: string) => /^([1-9]|[12][0-9]|30)$/.test(s);
const kgValue = (s: string) =>
  /^\d{1,4}(?:\.\d{1,2})?$/.test(s) && validKg(Number(s)) && Number(s) > 0;

// Resolve whole names only. A reference illustration without a camera profile
// cannot become an active exercise. Never pick the first partial match.
export function draftExercise(
  source: ReadExercise,
  library: Entry[],
): DraftExercise {
  const name = normalize(source.exercise);
  const ids = new Set<number>();
  moves.forEach((m, id) => {
    if ([m.name, m.slug].some((n) => normalize(n) === name)) ids.add(id);
  });
  const entries = library.filter((e) =>
    [e.name, e.id].some((n) => normalize(n) === name),
  );
  for (const e of entries) if (e.camera !== undefined) ids.add(e.camera);
  const guideOnly = entries.length > 0 && !ids.size;
  const id =
    ids.size === 1 &&
    !source.uncertain.includes("exercise") &&
    !entries.some((e) => e.camera === undefined)
      ? String([...ids][0])
      : "";
  const reps =
    !source.uncertain.includes("reps") && repCount(source.reps)
      ? source.reps
      : "";
  const load = /^(\d{1,4}(?:\.\d{1,2})?)\s*kg$/i.exec(source.load)?.[1];
  const kg =
    Number(id) >= 5 &&
    load &&
    kgValue(load) &&
    !source.uncertain.includes("load")
      ? load
      : "";
  return { source, include: true, id, guideOnly, reps, kg };
}

export function sharedRounds(draft: DraftExercise[]) {
  const sets = new Set(
    draft
      .filter((r) => r.include)
      .map(({ source: s }) => (s.uncertain.includes("sets") ? "" : s.sets)),
  );
  const first = [...sets][0];
  return sets.size === 1 && /^[1-4]$/.test(first) ? first : "";
}

export function checkDraft(
  rows: DraftExercise[],
  rounds: string,
  title: string,
): { error: string; plan?: Plan } {
  const active = rows.filter((r) => r.include);
  if (!title.trim() || title.length > 40) return { error: "Name the workout." };
  if (!active.length || active.length > maxPlanItems)
    return { error: "Include 1 to " + maxPlanItems + " exercises." };
  if (!/^[1-4]$/.test(rounds)) return { error: "Choose the number of rounds." };
  const plan: Plan = { title: title.trim(), rounds: Number(rounds), items: [] };
  for (const row of active) {
    if (!/^\d+$/.test(row.id) || !moves[Number(row.id)])
      return { error: "Choose a camera exercise for each included row." };
    if (!repCount(row.reps))
      return { error: "Enter 1–30 reps for each included exercise." };
    if (row.kg && (!kgValue(row.kg) || Number(row.id) < 5))
      return {
        error:
          "Check weight. Enter 0.01–1000 kg with up to two decimals, or leave it blank.",
      };
    plan.items.push({
      id: Number(row.id),
      reps: Number(row.reps),
      ...(row.kg ? { kg: Number(row.kg) } : {}),
    });
  }
  if (!validPlan(plan))
    return {
      error: "Each exercise can appear only once. Exclude duplicate rows.",
    };
  return { plan, error: "" };
}
