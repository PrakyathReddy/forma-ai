// Index is the persistent workout id. Append profiles only. The slug resolves
// the matching 3D demonstration independently of the catalogue's sort order.
export type Family =
  | "squat"
  | "pushup"
  | "jack"
  | "march"
  | "lunge"
  | "raise"
  | "curl"
  | "row"
  | "pulldown"
  | "hinge"
  | "press";
export type MovementProfile = {
  slug: string;
  family: Family;
  name: string;
  group: string;
  gear: string;
  equipment: boolean;
  view: "Front" | "Side";
  tip: string;
};
const original: MovementProfile[] = [
  {
    slug: "bodyweight-squat",
    family: "squat",
    gear: "Bodyweight",
    equipment: false,
    name: "Bodyweight squats",
    group: "Lower body",
    view: "Side",
    tip: "Sit your hips back, keeping your feet planted. Rise smoothly to standing.",
  },
  {
    slug: "push-up",
    family: "pushup",
    gear: "Bodyweight",
    equipment: false,
    name: "Push-ups",
    group: "Upper body",
    view: "Side",
    tip: "Keep your shoulders, hips and ankles in line. Bend your elbows, then press up.",
  },
  {
    slug: "jumping-jack",
    family: "jack",
    gear: "Bodyweight",
    equipment: false,
    name: "Jumping jacks",
    group: "Cardio",
    view: "Front",
    tip: "Start with feet together. Open your legs and raise both arms, then return.",
  },
  {
    slug: "high-knees",
    family: "march",
    gear: "Bodyweight",
    equipment: false,
    name: "High knees",
    group: "Cardio",
    view: "Front",
    tip: "March in place, lifting one knee at a time. Each lift counts as one rep.",
  },
  {
    slug: "bodyweight-alternating-reverse-lunges",
    family: "lunge",
    gear: "Bodyweight",
    equipment: false,
    name: "Reverse lunges",
    group: "Lower body",
    view: "Side",
    tip: "Step back and bend both knees. Stand, then switch legs. Count each side.",
  },
  {
    slug: "dumbbell-lateral-raise",
    family: "raise",
    gear: "Bodyweight",
    equipment: false,
    name: "Lateral arm raises",
    group: "Upper body",
    view: "Front",
    tip: "Raise both arms out to shoulder height, then lower them gently.",
  },
  {
    slug: "dumbbell-curl",
    family: "curl",
    gear: "Bodyweight",
    equipment: false,
    name: "Standing biceps curls",
    group: "Upper body",
    view: "Side",
    tip: "Stand sideways with your near arm and hip in view. Keep your elbow by your side, curl your hand toward your shoulder, then lower it slowly. No weights needed.",
  },
  {
    slug: "landmine-t-bar-rows",
    family: "row",
    gear: "Barbell",
    equipment: true,
    name: "T-bar rows",
    group: "Upper body",
    view: "Side",
    tip: "Use a T-bar with a side view of your torso and near arm. Start in a hip hinge with arms down. Draw the handle toward your ribs, then lower it steadily.",
  },
  {
    slug: "lat-pulldown",
    family: "pulldown",
    gear: "Cable",
    equipment: true,
    name: "Lat pulldowns",
    group: "Upper body",
    view: "Side",
    tip: "Sit at a pulldown machine with your near arm, hip and knee visible. Start with arms overhead, pull the bar toward your upper chest, then return slowly.",
  },
];

type StrengthFamily = Exclude<Family, "jack" | "march" | "lunge">;
const tips: Record<StrengthFamily, string> = {
  squat:
    "Stand side-on with your shoulder, hip, knee and ankle visible. Lower at your own pace and return to standing.",
  pushup:
    "Place the camera slightly forward of a side view. Show your near arm and feet. Start with arms extended, lower and press back up.",
  curl: "Face sideways. Keep your near elbow and hip visible. Bend both elbows, then lower with control.",
  row: "Show your near arm, hip and knee from the side. Hinge at the hips, start with arms down and draw the weight toward your ribs. Return steadily.",
  pulldown:
    "Place the camera slightly behind a side view. Show your near elbow, wrist, hip and knee. Start overhead, pull down and return steadily.",
  raise:
    "Face the camera with both arms visible. Raise both arms out to the sides, then lower.",
  hinge:
    "Stand sideways with shoulders, hips, knees and ankles visible. Start upright. Move your hips back, then return to standing.",
  press:
    "Face the camera. Start with both hands beside your shoulders and your elbows bent. Press up together and return. Keep both wrists in frame.",
};
const specificTips: Record<string, string> = {
  "neutral-grip-lat-pulldown":
    "Set the camera slightly behind you to the side. Check that the near elbow stays visible from overhead through the pull, along with your wrist, hip and knee.",
  "standing-neutral-grip-dumbbell-overhead-press":
    "Face the camera squarely. Keep both wrists and elbows visible from shoulder level to overhead. Leave space above your hands.",
};
const variants: [StrengthFamily, string, string, string][] = [
  ["squat", "barbell-squat", "Barbell Squat", "Barbell"],
  ["squat", "pause-squat", "Pause Squat", "Barbell"],
  ["squat", "front-squat", "Front Squat", "Barbell"],
  ["squat", "dumbbell-squat", "Dumbbell Squat", "Dumbbell"],
  ["squat", "dumbbell-sumo-squat", "Dumbbell Sumo Squat", "Dumbbell"],
  ["squat", "dumbbell-front-squat", "Dumbbell Front Squat", "Dumbbell"],
  [
    "squat",
    "dumbbell-front-squat-tempo",
    "Dumbbell Front Squat (Tempo)",
    "Dumbbell",
  ],
  ["squat", "dumbbell-goblet-squat", "Dumbbell Goblet Squat", "Dumbbell"],
  ["squat", "kettlebell-goblet-squat", "Kettlebell Goblet Squat", "Kettlebell"],
  ["squat", "band-squat", "Band Squat", "Band"],
  ["pushup", "wide-push-up", "Wide Push-Up", "Bodyweight"],
  ["pushup", "diamond-push-ups", "Diamond Push Ups", "Bodyweight"],
  [
    "pushup",
    "dumbbell-close-grip-push-up",
    "Dumbbell Close Grip Push-Up",
    "Dumbbell",
  ],
  ["curl", "barbell-curl", "Barbell Curl", "Barbell"],
  ["curl", "close-grip-barbell-curl", "Close-Grip Barbell Curl", "Barbell"],
  ["curl", "wide-grip-barbell-curl", "Wide-Grip Barbell Curl", "Barbell"],
  ["curl", "reverse-grip-barbell-curl", "Reverse Grip Barbell Curl", "Barbell"],
  ["curl", "dumbbell-hammer-curl", "Dumbbell Hammer Curl", "Dumbbell"],
  ["curl", "kettlebell-curl", "Kettlebell Curl", "Kettlebell"],
  ["curl", "band-curl", "Band Curl", "Band"],
  ["curl", "cable-bar-curl", "Cable Bar Curl", "Cable"],
  ["curl", "cable-rope-hammer-curl", "Cable Rope Hammer Curl", "Cable"],
  ["row", "barbell-bent-over-row", "Barbell Bent Over Row", "Barbell"],
  [
    "row",
    "barbell-bent-over-row-overhand",
    "Barbell Bent Over Row - Overhand",
    "Barbell",
  ],
  ["row", "underhand-barbell-row", "Underhand Barbell Row", "Barbell"],
  ["row", "dumbbell-row-bilateral", "Dumbbell Row Bilateral", "Dumbbell"],
  ["pulldown", "wide-grip-lat-pulldown", "Wide-Grip Lat Pulldown", "Cable"],
  ["pulldown", "narrow-pulldown", "Narrow Pulldown", "Cable"],
  [
    "pulldown",
    "neutral-grip-lat-pulldown",
    "Neutral-Grip Lat Pulldown",
    "Cable",
  ],
  ["pulldown", "band-seated-pulldown", "Band Seated Pulldown", "Band"],
  ["raise", "band-lateral-raise", "Band Lateral Raise", "Band"],
  [
    "hinge",
    "barbell-romanian-deadlift",
    "Barbell Romanian Deadlift",
    "Barbell",
  ],
  [
    "hinge",
    "barbell-stiff-leg-deadlifts",
    "Barbell Stiff Leg Deadlifts",
    "Barbell",
  ],
  [
    "hinge",
    "dumbbell-stiff-leg-deadlift",
    "Dumbbell Stiff Leg Deadlift",
    "Dumbbell",
  ],
  [
    "hinge",
    "kettlebell-romanian-deadlift",
    "Kettlebell Romanian Deadlift",
    "Kettlebell",
  ],
  ["hinge", "good-mornings", "Good Mornings", "Barbell"],
  ["hinge", "dumbbell-good-morning", "Dumbbell Good Morning", "Dumbbell"],
  ["hinge", "band-good-morning", "Band Good Morning", "Band"],
  ["hinge", "band-romanian-deadlift", "Band Romanian Deadlift", "Band"],
  ["press", "barbell-overhead-press", "Barbell Overhead Press", "Barbell"],
  [
    "press",
    "standing-dumbbell-overhead-press",
    "Standing Dumbbell Overhead Press",
    "Dumbbell",
  ],
  [
    "press",
    "standing-neutral-grip-dumbbell-overhead-press",
    "Standing Neutral Grip Dumbbell Overhead Press",
    "Dumbbell",
  ],
  [
    "press",
    "two-arm-kettlebell-military-press",
    "Two Arm Kettlebell Military Press",
    "Kettlebell",
  ],
  ["press", "band-overhead-press", "Band Overhead Press", "Band"],
];
export const profiles: MovementProfile[] = [
  ...original,
  ...variants.map(([family, slug, name, gear]): MovementProfile => ({
    slug,
    name,
    family,
    gear,
    equipment: gear !== "Bodyweight",
    group:
      family === "squat" || family === "hinge" ? "Lower body" : "Upper body",
    view: family === "press" || family === "raise" ? "Front" : "Side",
    tip: specificTips[slug] ?? tips[family],
  })),
];
export const familyOf = (id: number) => profiles[id]?.family;
export const scored = (id: number) =>
  !!profiles[id] && !["jack", "march", "lunge"].includes(profiles[id].family);
export const lowerFirst = (id: number) =>
  ["squat", "pushup", "hinge"].includes(familyOf(id));
export const ascendingAngle = (id: number) =>
  familyOf(id) === "raise" || familyOf(id) === "press";
export const angleLabel = (id: number) =>
  (
    ({ squat: "Knee", hinge: "Hip", raise: "Shoulder" }) as Record<
      string,
      string
    >
  )[familyOf(id)] ?? "Elbow";
export const markerLabel = (id: number) =>
  familyOf(id) === "squat" ? "Hip" : lowerFirst(id) ? "Shoulder" : "Wrist";
// first identifies the locked side, not necessarily the measured joint.
export const links = (id: number, first: number): [number, number, number] => {
  switch (familyOf(id)) {
    case "raise":
      return [first + 12, first, first + 2];
    case "hinge":
      return [first, first + 12, first + 14];
    default:
      return [first, first + 2, first + 4];
  }
};

export const phaseNames = (id: number) => ({
  ready: "Ready",
  lift: familyOf(id) === "pulldown" ? "Pull" : "Lift",
  hold: "Hold",
  lower: familyOf(id) === "pulldown" ? "Return" : "Lower",
});
