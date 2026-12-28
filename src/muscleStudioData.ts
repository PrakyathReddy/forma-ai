// Activity uses the same illustrated targets as the local 3D movement guides.
// Map one rep to each distinct area only once, even for a two-delt exercise.
import { profiles } from "./movementProfiles.ts";
import { studies } from "./study3d.ts";
import { dayOf, validExerciseReps, type Log } from "./memory.ts";
import { measuresForm } from "./formMetrics.ts";
import { ledgerMatches, usableForm, validTraining } from "./training.ts";

export const areas = [
  { name: "Chest", turn: -16, patches: ["Chest"] },
  { name: "Back", turn: -158, patches: ["Lats", "Upper back"] },
  { name: "Shoulders", turn: -46, patches: ["Side delts", "Front delts"] },
  { name: "Biceps", turn: -28, patches: ["Biceps"] },
  { name: "Triceps", turn: -129, patches: ["Triceps"] },
  { name: "Forearms", turn: -39, patches: ["Forearms"] },
  { name: "Quads", turn: -12, patches: ["Quads"] },
  { name: "Glutes", turn: -160, patches: ["Glutes"] },
  { name: "Hip flexors", turn: -20, patches: ["Hip flexors"] },
  { name: "Calves", turn: -146, patches: ["Calves"] },
];
export const patchAreas = studies.map((study) =>
  study.muscles.map((label) =>
    areas.findIndex((area) => area.patches.includes(label)),
  ),
);
// Render only the regions the shared mesh actually depicts. In particular
// it has no hamstring patch, so hinges only light up the glutes here.
export const exerciseAreas = profiles.map((profile) => {
  const labels =
    profile.family === "press"
      ? ["Front delts", "Triceps"]
      : profile.family === "hinge"
        ? ["Glutes"]
        : studies[profiles.findIndex((p) => p.family === profile.family)]
            .muscles;
  return areas.flatMap((area, i) =>
    labels.some((label) => area.patches.includes(label)) ? [i] : [],
  );
});

// `logs` is the visible period after progressDays deduplication. Older sessions
// without an exercise breakdown still count on the main Activity timeline.
export function muscleHistory(logs: Log[], today: number) {
  const groups = areas.map(({ name, turn }) => ({
    name,
    turn,
    days: new Set<number>(),
    reps: 0,
    loadedReps: 0,
    volumeKg: 0,
    exercises: new Map<number, number>(),
    lastDay: null as number | null,
  }));
  const quality = new Map<
    string,
    {
      id: number;
      side?: string;
      kg?: number;
      n: number;
      sum: number;
      sets: number;
    }
  >();
  const mappedDays = new Set<number>();
  let unknown = 0;
  for (const log of logs) {
    const day = dayOf(log.date);
    if (!Number.isInteger(day) || day > today) continue;
    if (!validExerciseReps(log.exerciseReps, log.reps)) {
      if (Number.isSafeInteger(log.reps) && log.reps > 0) unknown += log.reps;
      continue;
    }
    for (const [key, n] of Object.entries(log.exerciseReps)) {
      const id = Number(key);
      if (!exerciseAreas[id]?.length) {
        unknown += n;
        continue;
      }
      mappedDays.add(day);

      for (const i of exerciseAreas[id]) {
        const g = groups[i];
        g.reps += n;
        g.days.add(day);
        g.exercises.set(id, (g.exercises.get(id) ?? 0) + n);
        if (g.lastDay === null || day > g.lastDay) g.lastDay = day;
      }
    }
    if (
      !validTraining(log.training, log.reps) ||
      !ledgerMatches(
        log.training.map(({ form, ...s }) => s),
        log.reps,
        log.camera,
        log.sets,
        log.exerciseReps,
      )
    )
      continue;
    for (const set of log.training) {
      if (!exerciseAreas[set.id]?.length || !log.exerciseReps[set.id]) continue;
      if (set.kg != null && set.kg > 0)
        for (const i of exerciseAreas[set.id]) {
          groups[i].volumeKg += set.kg * set.reps;
          groups[i].loadedReps += set.reps;
        }
      if (set.form && usableForm(set) && measuresForm(set.id)) {
        // Compare only the same movement, side and logged load.
        const key = [set.id, set.form.side, set.kg].join("/");
        const q = quality.get(key) ?? {
          id: set.id,
          side: set.form.side,
          kg: set.kg,
          n: 0,
          sum: 0,
          sets: 0,
        };
        quality.set(key, q);
        q.sum += set.form.n * set.form.score;
        q.n += set.form.n;
        q.sets++;
      }
    }
  }
  return {
    groups: groups.map((g) => ({
      ...g,
      gap: g.lastDay === null ? null : today - g.lastDay,
    })),
    quality: [...quality.values()]
      .map((q) => ({ ...q, score: Math.round(q.sum / q.n) }))
      .sort((a, b) => b.n - a.n),
    days: mappedDays.size,
    unknown,
  };
}

export type MuscleMode = "Volume" | "Recovery" | "Balance" | "Quality";

export function muscleValues(
  history: ReturnType<typeof muscleHistory>,
  mode: MuscleMode,
  gap: number,
  qualityIndex: number,
) {
  const max = Math.max(...history.groups.map((g) => g.reps), 1);
  const q = history.quality[qualityIndex];
  return history.groups.map((g, i) => {
    if (mode === "Quality")
      return q?.score != null && exerciseAreas[q.id].includes(i)
        ? q.score / 100
        : null;
    if (!g.reps) return mode === "Balance" && history.days ? 0 : null;
    if (mode === "Recovery") return Math.min(1, g.gap! / gap);
    if (mode === "Balance") return g.days.size / history.days;
    return g.reps / max;
  });
}

export const normalizeRotation = (v: number) =>
  ((((v + 180) % 360) + 360) % 360) - 180;
