// Only the explicit, read-only example year uses these synthetic measurements.
// No attempt to fill in actual older sessions.
import { exampleRoutines } from "./progress.ts";
import type { Log } from "./memory.ts";
import { measuresForm } from "./formMetrics.ts";
import type { SetLog } from "./training.ts";
export function exampleDetails(logs: Log[]): Log[] {
  return logs.map((l, k) => {
    const ids =
      exampleRoutines.find(([title]) => title === l.title)?.[1] ??
      Object.keys(l.exerciseReps ?? {}).map(Number);
    const training: SetLog[] = [];
    for (let i = 0; i < l.sets; i++) {
      const id = ids[i % ids.length];
      const reps =
        l.exerciseReps![id] /
        (Math.floor(l.sets / ids.length) +
          Number(i % ids.length < l.sets % ids.length));
      const camera = l.camera ? reps : 0;
      const v = (k * 7 + i) % 11;
      training.push({
        id,
        reps,
        target: reps,
        camera,
        kg: id >= 5 ? [4, 6, 18, 24][id - 5] : 0,
        effort: 5 + (v % 4),
        ...(camera && measuresForm(id)
          ? {
              form: {
                side: "left",
                n: reps,
                score: 94 - v,
                range: 104 - v,
                spread: 4 + v,
                liftMs: 900 + v * 30,
                holdMs: 50 + v * 15,
                lowerMs: 1270 + v * 50,
                cues: v % 2,
                resolved: Number(v % 2 === 1 && v < 6),
              },
            }
          : {}),
      });
    }
    return { ...l, training };
  });
}
