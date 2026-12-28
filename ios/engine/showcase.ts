import { validPlan } from "../../src/domain.ts";
import { voiceCommand } from "../../src/voiceIntent.ts";
import { proposeVoiceFinish, voiceFits } from "../../src/voicePlan.ts";
import { exercise, type Workout } from "../../src/workout.ts";

// Preview and confirmation both reconstruct the *same* offer at the moment
// the time limit was heard. The spoken exchange spends part of that budget.
export function showcaseFinish(
  goal: number,
  completed: number,
  seconds: number,
  elapsedMs: number,
  reply: string,
) {
  const plan = { title: "Push-ups", rounds: 1, items: [{ id: 1, reps: goal }] };
  if (
    !validPlan(plan) ||
    !Number.isInteger(completed) ||
    completed < 0 ||
    completed >= goal ||
    !Number.isFinite(elapsedMs) ||
    elapsedMs < 0 ||
    typeof reply !== "string" ||
    (reply !== "" && voiceCommand(reply) !== "accept")
  )
    return null;

  // In-memory simulation only. No browser storage or generated account ID.
  const work: Workout = {
    id: "showcase",
    plan,
    limits: { seconds, quiet: false, standing: false, avoid: [] },
    backup: false,
    adapted: false,
    index: 0,
    count: completed,
    banked: 0,
    priorSets: 0,
    camera: 0,
    seconds: 0,
    rest: 0,
  };
  const offer = proposeVoiceFinish(
    work,
    work.limits,
    seconds * 1000,
    0,
    0,
    undefined,
  );
  if (!offer || !voiceFits(offer, elapsedMs, undefined)) return null;
  const remaining = exercise(offer).reps;
  return {
    target: offer.banked + remaining,
    banked: offer.banked,
    remaining,
    accepted: reply !== "",
  };
}
