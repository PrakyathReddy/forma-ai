import { dayOf, validExerciseReps, type Log } from "./memory.ts";
import { curlId, rowId, pulldownId } from "./domain.ts";

export type ProgressDay = {
  day: number;
  reps: number;
  seconds: number;
  sessions: number;
  sets: number;
  complete: number;
  exerciseReps: Record<number, number>;
  logs: Log[];
};

const nonnegative = (n: number) => Number.isSafeInteger(n) && n >= 0;

// Calendar ordinals from dayOf are consecutive even on a 23- or 25-hour day.
// Each workout belongs to the local date on which it was saved.
export function progressDays(
  logs: Log[],
  today: number,
  span: number,
  now = Infinity,
): ProgressDay[] {
  if (!Number.isSafeInteger(today) || !nonnegative(span) || !span) return [];
  const first = today - span + 1;
  const days = Array.from({ length: span }, (_, i): ProgressDay => ({
    day: first + i,
    reps: 0,
    seconds: 0,
    sessions: 0,
    sets: 0,
    complete: 0,
    exerciseReps: {},
    logs: [],
  }));
  const sessions = logs.filter(
    (l) =>
      nonnegative(l?.date) &&
      l.date <= now &&
      l.date <= 8.64e15 &&
      Number.isSafeInteger(l.reps) &&
      l.reps > 0,
  );
  const seen = new Set<string>();
  for (const log of sessions.sort((a, b) => b.date - a.date)) {
    const day = days[dayOf(log.date) - first];
    if (!day) continue;
    const id = typeof log.sessionId === "string" && log.sessionId.trim();
    if (id) {
      if (seen.has(id)) continue;
      seen.add(id);
    }
    const entry = { ...log };
    if (!nonnegative(entry.seconds)) entry.seconds = 0;
    if (!nonnegative(entry.sets)) entry.sets = 0;
    if (!validExerciseReps(entry.exerciseReps, entry.reps))
      delete entry.exerciseReps;
    if (
      entry.camera !== undefined &&
      (!nonnegative(entry.camera) || entry.camera > entry.reps)
    )
      delete entry.camera;
    day.logs.push(entry);
    day.sessions++;
    day.complete += Number(entry.complete === true);
    day.reps += entry.reps;
    day.seconds += entry.seconds;
    day.sets += entry.sets;
    for (const [key, reps] of Object.entries(entry.exerciseReps ?? {})) {
      const id = Number(key);
      day.exerciseReps[id] = (day.exerciseReps[id] ?? 0) + reps;
    }
  }
  return days;
}

export const exampleRoutines: [string, number[]][] = [
  ["Full body strength", [0, 1, 4, 5]],
  ["Upper body", [1, 5, curlId]],
  ["Lower body", [0, 4, 3]],
  ["Cardio circuit", [2, 3, 0]],
  ["Pull day", [rowId, pulldownId, curlId]],
];

// Read-only demonstration. A local seed keeps repeated renders and different
// time ranges on the same fictional history, without touching the user's log.
export function sampleLogs(today: number): Log[] {
  if (!Number.isSafeInteger(today) || Math.abs(today) > 1e8) return [];
  const logs: Log[] = [];
  let seed = 20261228;
  const roll = (n: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * n);
  };
  const first = today - 364;
  const monday = first - ((((first + 3) % 7) + 7) % 7);
  for (let week = monday; week <= today; week += 7) {
    const training = new Set<number>();
    if (week + 6 >= today) training.add(today);
    const target = 3 + roll(3);
    while (training.size < target) training.add(week + roll(7));
    for (const day of training) {
      if (day < first || day > today) continue;
      const d = new Date(day * 86400000);
      const growth = (day - first) / 364;
      const sessions = day !== today && roll(12) === 0 ? 2 : 1;
      for (let i = 0; i < sessions; i++) {
        const [title, ids] = i
          ? (["Evening curls", [curlId]] as const)
          : exampleRoutines[roll(exampleRoutines.length)];
        const rounds = i ? 1 : 1 + Math.round(growth + roll(100) / 100);
        const complete = !!i || roll(8) !== 0;
        const sets = complete
          ? rounds * ids.length
          : 1 + roll(rounds * ids.length - 1);
        const exerciseReps: Record<number, number> = {};
        let reps = 0;
        for (const [index, id] of ids.slice(0, sets).entries()) {
          const cardio = id === 2 || id === 3;
          const size =
            (cardio ? 13 : 6) + Math.round(growth * 4) + roll(cardio ? 10 : 6);
          const count =
            Math.floor(sets / ids.length) + Number(index < sets % ids.length);
          exerciseReps[id] = count * size;
          reps += count * size;
        }
        const date = new Date(
          d.getUTCFullYear(),
          d.getUTCMonth(),
          d.getUTCDate(),
          day === today ? 0 : i ? 18 : 6 + roll(4),
          day === today ? 0 : roll(60),
        ).getTime();
        logs.push({
          sessionId: `sample-${day}-${i}`,
          date,
          title,
          sets,
          reps,
          complete,
          exerciseReps,
          seconds: Math.round(reps * (2.4 + roll(20) / 10)) + (sets - 1) * 30,
          camera: roll(5) ? reps : 0,
        });
      }
    }
  }
  return logs.sort((a, b) => b.date - a.date);
}
