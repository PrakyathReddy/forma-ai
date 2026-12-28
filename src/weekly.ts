import { maxPlanItems, moves, languages, type Lang } from "./domain.ts";
import type { ProgressDay } from "./progress.ts";

type Totals = {
  days: number;
  sessions: number;
  complete: number;
  reps: number;
};
export type ReviewInput = {
  kind: "weekly";
  lang: Lang;
  current: Totals;
  previous: Totals;
  exerciseReps: number[];
};

// Count sessions only once, using the same local calendar days as Activity.
// Explicitly build a new object. Even the dates and titles stay on the device.
export function weeklyInput(days: ProgressDay[], lang: Lang): ReviewInput {
  const total = (period: ProgressDay[]): Totals => ({
    days: period.filter((d) => d.sessions).length,
    sessions: period.reduce((n, d) => n + d.sessions, 0),
    complete: period.reduce((n, d) => n + d.complete, 0),
    reps: period.reduce((n, d) => n + d.reps, 0),
  });
  const recent = days.slice(-7);
  return {
    kind: "weekly",
    lang,
    current: total(recent),
    previous: total(days.slice(-14, -7)),
    exerciseReps: moves.map((_, id) =>
      recent.reduce((n, day) => n + (day.exerciseReps[id] ?? 0), 0),
    ),
  };
}

function exactKeys(x: unknown, keys: string[]) {
  return (
    !!x &&
    typeof x === "object" &&
    !Array.isArray(x) &&
    Object.keys(x).length === keys.length &&
    keys.every((k) => Object.hasOwn(x, k))
  );
}

function count(n: number, limit: number) {
  return Number.isSafeInteger(n) && n >= 0 && n <= limit;
}

function validTotals(t: Totals) {
  return (
    exactKeys(t, ["days", "sessions", "complete", "reps"]) &&
    count(t.sessions, 12_000) &&
    count(t.days, Math.min(7, t.sessions)) &&
    Boolean(t.days) === Boolean(t.sessions) &&
    count(t.complete, t.sessions) &&
    count(t.reps, t.sessions * maxPlanItems * 4 * 30) &&
    t.reps >= t.sessions
  );
}

export function validWeekly(x: unknown): x is ReviewInput {
  const input = x as ReviewInput;
  return (
    exactKeys(input, ["kind", "lang", "current", "previous", "exerciseReps"]) &&
    input.kind === "weekly" &&
    typeof input.lang === "string" &&
    Object.hasOwn(languages, input.lang) &&
    validTotals(input.current) &&
    input.current.sessions > 0 &&
    validTotals(input.previous) &&
    input.current.sessions + input.previous.sessions <= 12_000 &&
    Array.isArray(input.exerciseReps) &&
    (input.exerciseReps.length === moves.length ||
      input.exerciseReps.length === 9) &&
    Array.from(input.exerciseReps).every((n) => count(n, input.current.reps)) &&
    input.exerciseReps.reduce((n, v) => n + v, 0) <= input.current.reps
  );
}

const plural = (n: number, word: string) =>
  n + " " + word + (n === 1 ? "" : "s");

// The model prioritizes observations and chooses one related action. The app
// alone renders the counts and advice. An LLM cannot prescribe a load or plan.
export function reviewOptions({
  current: a,
  previous: b,
  exerciseReps,
}: ReviewInput) {
  const partial = a.sessions - a.complete;
  const options = [
    {
      fact:
        "You logged " +
        plural(a.reps, "rep") +
        " across " +
        plural(a.sessions, "session") +
        " in the last week.",
      action:
        "Record how hard the last set feels so you can compare it with your next session.",
    },
    {
      fact: b.days
        ? "You trained on " +
          plural(a.days, "day") +
          " this week and " +
          plural(b.days, "day") +
          " the week before."
        : "You trained on " +
          plural(a.days, "day") +
          " this week. The previous week has no logged sessions.",
      action:
        a.days >= b.days && b.days
          ? "Pick a time that worked well and reserve it for your next workout."
          : "Choose a time for your next workout and save a shorter backup in case plans change.",
    },
    partial
      ? {
          fact:
            plural(partial, "session") +
            (partial === 1 ? " was" : " were") +
            " logged as partial this week. Those reps count too.",
          action:
            "If time ran short, ask Forma for a shorter version before you start next time.",
        }
      : {
          fact:
            a.sessions === 1
              ? "You finished the workout you logged this week."
              : "You finished all " +
                a.sessions +
                " workouts you logged this week.",
          action:
            "Check your effort on the last set next time before deciding whether to raise the target.",
        },
  ];
  if (b.sessions)
    options.push({
      fact:
        "You logged " +
        plural(a.reps, "rep") +
        " this week and " +
        plural(b.reps, "rep") +
        " the week before.",
      action:
        "Compare the same exercise at the same load to see how your effort changes.",
    });
  if (exerciseReps.reduce((n, reps) => n + reps, 0) === a.reps) {
    const high = Math.max(...exerciseReps);
    const leaders = moves.filter((_, id) => exerciseReps[id] === high);
    if (leaders.length === 1)
      options.push({
        fact:
          leaders[0].name +
          " accounted for " +
          plural(high, "rep") +
          " this week.",
        action:
          "Use that movement as a reference next time and compare how your final set feels.",
      });
    const types = exerciseReps.filter(Boolean).length;
    if (types > 1)
      options.push({
        fact:
          "Your logged sessions covered " +
          plural(types, "exercise") +
          " this week.",
        action:
          "Choose a familiar movement to repeat next week so you can compare like with like.",
      });
  }
  return options;
}

// Numeric order and digit matching for the translation check are handled by
// the server. Only IDs in today's list are allowed to select the English copy.
export function reviewText(
  input: ReviewInput,
  primary: number,
  supporting: number,
) {
  const options = reviewOptions(input);
  if (
    !count(primary, options.length - 1) ||
    !count(supporting, options.length - 1) ||
    primary === supporting
  )
    return null;
  return [
    options[supporting].fact,
    options[primary].fact,
    options[primary].action,
  ].join(" ");
}
