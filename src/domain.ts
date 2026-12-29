import { profiles, familyOf } from "./movementProfiles.ts";
export const languages = {
  "en-IN": "English",
  "te-IN": "తెలుగు",
  "hi-IN": "हिन्दी",
  "ta-IN": "தமிழ்",
  "kn-IN": "ಕನ್ನಡ",
  "bn-IN": "বাংলা",
  "mr-IN": "मराठी",
  "gu-IN": "ગુજરાતી",
  "ml-IN": "മലയാളം",
  "pa-IN": "ਪੰਜਾਬੀ",
  "od-IN": "ଓଡ଼ିଆ",
};
export type Lang = keyof typeof languages;
// HTML uses the BCP 47 language tag. Sarvam requests keep the API code.
export const htmlLang = (code: string) => (code === "od-IN" ? "or-IN" : code);
export const moves = profiles;
export const maxPlanItems = 9;
export const curlId = 6;
export const rowId = 7;
export const pulldownId = 8;
export const tracksElbow = (id: number) =>
  ["pushup", "curl", "row", "pulldown", "press"].includes(familyOf(id));
export const needsEquipment = (id: number) => !!moves[id]?.equipment;
export const standingMove = (id: number) =>
  !!moves[id] && !["pushup", "pulldown"].includes(familyOf(id));
// This ID is deliberately outside the exercise catalog. Practice never
// appears in generated plans, the editor, saved plans or a recovered session.
export const handTestReps = 5;
export const handTestId = moves.length;
export const handTestName = "Open and close your hand";
// Weight is an optional plan target. Actual load is always entered separately.
export const validKg = (x: number) =>
  Number.isFinite(x) && x >= 0 && x <= 1000 && Number(x.toFixed(2)) === x;
export type SetItem = { id: number; reps: number; kg?: number };
export type Plan = { title: string; rounds: number; items: SetItem[] };
export const initial: Plan = {
  title: "Full body strength",
  rounds: 2,
  items: [
    { id: 0, reps: 12 },
    { id: 1, reps: 8 },
    { id: 4, reps: 10 },
    { id: 2, reps: 20 },
  ],
};
export function validPlan(p: unknown): p is Plan {
  if (!p || typeof p !== "object") return false;
  const { title, rounds, items } = p as Plan;
  return (
    typeof title === "string" &&
    title.trim().length > 0 &&
    title.length <= 40 &&
    Number.isInteger(rounds) &&
    rounds >= 1 &&
    rounds <= 4 &&
    Array.isArray(items) &&
    items.length > 0 &&
    items.length <= maxPlanItems &&
    items.every(
      (x) =>
        x &&
        Number.isInteger(x.id) &&
        !!moves[x.id] &&
        Number.isInteger(x.reps) &&
        x.reps > 0 &&
        x.reps <= 30 &&
        (x.kg === undefined || (x.id >= 5 && validKg(x.kg) && x.kg > 0)),
    ) &&
    new Set(items.map((x) => x.id)).size === items.length
  );
}
export function minutes(plan: Plan) {
  return Math.max(
    1,
    Math.round(
      (plan.items.reduce((s, x) => s + x.reps * 4 + 30, 0) * plan.rounds - 30) /
        60,
    ),
  );
}
// Keep a coach's time estimate grounded in the same pacing as the player.
export function fitTime(plan: Plan, target: number) {
  if (!Number.isInteger(target) || target < 1 || target > 60) return plan;
  let best = plan,
    cost = Infinity;
  for (let rounds = 1; rounds <= 4; rounds++) {
    const desired = ((60 * target + 30) / rounds - plan.items.length * 30) / 4;
    const scale = desired / plan.items.reduce((s, x) => s + x.reps, 0);
    const p = {
      ...plan,
      rounds,
      items: plan.items.map((x) => ({
        ...x,
        reps: Math.min(x.reps, Math.max(4, Math.round(x.reps * scale))),
      })),
    };
    const delta =
      Math.abs(minutes(p) - target) * 100 +
      Math.abs(rounds - plan.rounds) * 0.25 +
      Math.abs(scale - 1);
    if (delta < cost) {
      best = p;
      cost = delta;
    }
  }
  return best;
}
