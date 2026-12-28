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
export const moves = [
  {
    name: "Bodyweight squats",
    group: "Lower body",
    view: "Side",
    tip: "Sit your hips back, keeping your feet planted. Rise smoothly to standing.",
  },
  {
    name: "Push-ups",
    group: "Upper body",
    view: "Side",
    tip: "Keep your shoulders, hips and ankles in line. Bend your elbows, then press up.",
  },
  {
    name: "Jumping jacks",
    group: "Cardio",
    view: "Front",
    tip: "Start with feet together. Open your legs and raise both arms, then return.",
  },
  {
    name: "High knees",
    group: "Cardio",
    view: "Front",
    tip: "March in place, lifting one knee at a time. Each lift counts as one rep.",
  },
  {
    name: "Reverse lunges",
    group: "Lower body",
    view: "Side",
    tip: "Step back and bend both knees. Stand, then switch legs. Count each side.",
  },
  {
    name: "Lateral arm raises",
    group: "Upper body",
    view: "Front",
    tip: "Raise both arms out to shoulder height, then lower them gently.",
  },
  {
    name: "Standing biceps curls",
    group: "Upper body",
    view: "Side",
    tip: "Stand sideways with your near arm and hip in view. Keep your elbow by your side, curl your hand toward your shoulder, then lower it slowly. No weights needed.",
  },
  {
    name: "T-bar rows",
    group: "Upper body",
    view: "Side",
    tip: "Use a T-bar with a side view of your torso and near arm. Start in a hip hinge with arms down. Draw the handle toward your ribs, then lower it steadily.",
  },
  {
    name: "Lat pulldowns",
    group: "Upper body",
    view: "Side",
    tip: "Sit at a pulldown machine with your near arm, hip and knee visible. Start with arms overhead, pull the bar toward your upper chest, then return slowly.",
  },
];
export const curlId = 6;
export const rowId = 7;
export const pulldownId = 8;
export const tracksElbow = (id: number) =>
  id === 1 || id === curlId || id === rowId || id === pulldownId;
export const needsEquipment = (id: number) => id === rowId || id === pulldownId;
export const standingMove = (id: number) => id !== 1 && id !== pulldownId;
// This ID is deliberately outside the exercise catalog. Practice never
// appears in generated plans, the editor, saved plans or a recovered session.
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
    items.length <= moves.length &&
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
