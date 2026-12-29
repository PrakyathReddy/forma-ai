import { handGuidance } from "./handGuidance.ts";
import {
  liveAnswer,
  liveQuestion,
  isLookup,
  type Lookup,
} from "./liveQuestions.ts";
import { validLimits } from "./backup.ts";
import { handTestId, type Lang } from "./domain.ts";
import {
  answerCue,
  isCueQuestion,
  isTopic,
  type CueContext,
} from "./cueQuestion.ts";
import {
  apiPost,
  adjust,
  listen,
  speakAndWait,
  type Adjustment,
} from "./voice.ts";
import {
  handTimingQuestion,
  trainerQuestion,
  replayPhrases,
  replayRequested,
} from "./trainer.ts";
import { evidenceQuestion } from "./evidenceVoice.ts";
import { explainEvidence, type EvidenceSummary } from "./cueEvidence.ts";
import { trainerCopy } from "./trainerCopy.ts";
import { voiceCommand } from "./voiceIntent.ts";
import { proposeVoiceFinish, voiceFits } from "./voicePlan.ts";
import { prompts, type CheckInReason } from "./voicePrompts.ts";
import { captureReply } from "./voiceWindow.ts";
import { exercise, timeLeft, type Workout } from "./workout.ts";

export type CheckIn = {
  reason: CheckInReason;
  pace?: number;
  lang: Lang;
  // A movement question can finish while the rep counter is still live.
  spokenQuestion?: string;
  repAnswer?: string;
  mechanics?: CueContext;
  evidence?: EvidenceSummary;
  latestCue?: boolean;
  initialQuestion?: string;
  prepared?: { result: Adjustment; started: number };
  canReplay?: boolean;
};
export type Turn = {
  evidence?: "why" | "progress";
  replay?: number;
  phase:
    | "speaking"
    | "opening"
    | "listening"
    | "transcribing"
    | "planning"
    | "explaining";
  line: string;
  heard: string;
  opened?: number;
  offer?: Workout;
  pace?: number;
  deadline?: number;
};
export type Decision =
  | {
      kind: "pause";
      message: string;
      mute?: boolean;
      off?: boolean;
      checkBack?: boolean;
    }
  | { kind: "stop" }
  | { kind: "repeat" }
  | { kind: "continue"; next: Workout };

const missed = "No clear reply. Your workout is paused.";
const noTime =
  "There’s no time for a confirmed finish. Your reps are saved in this session.";
const noMatch = "No remaining exercise fits. Change your request or end here.";
const unchanged = "Paused. Your workout hasn’t changed.";
const pause = (message: string, mute = false): Decision => ({
  kind: "pause",
  message,
  mute,
});
const timedSignal = (signal: AbortSignal) =>
  AbortSignal.any([signal, AbortSignal.timeout(15000)]);

// During check-ins, alternate playback with a short mic window. Only recent
// general questions and answers supply context for the next voice request.
export async function runCheckIn(
  work: Workout,
  {
    reason,
    lang,
    pace,
    spokenQuestion,
    repAnswer,
    mechanics,
    evidence,
    initialQuestion,
    prepared,
    canReplay,
  }: CheckIn,
  signal: AbortSignal,
  show: (turn: Turn) => void,
): Promise<Decision> {
  const words = prompts(lang);
  const move = exercise(work).id;
  const dialogue: [string, string][] = [];
  const closing = reason === "handAgain";
  let line = words.question(reason, work);
  let action: "rest" | "begin" | "review" | "clarify" =
    reason === "pace" || reason === "range" ? "rest" : "begin";
  let limits = work.limits;
  let deadline = closing ? undefined : work.deadline;
  let breakSeconds = 0;
  let offer: Workout | undefined;
  let heard = "";
  let replay: number | undefined;
  let focus: Turn["evidence"];
  let failure = "";
  function ensureActive() {
    signal.throwIfAborted();
    if (document.hidden) throw new Error();
  }
  function outOfTime() {
    return deadline !== undefined && timeLeft(deadline, Date.now()) === 0;
  }
  function offerPace() {
    return offer && exercise(offer).id === move ? pace : undefined;
  }
  function resume(rest: number): Decision {
    if (!Number.isInteger(rest) || rest < 0 || rest > 30)
      return pause(unchanged);
    if (deadline !== undefined && timeLeft(deadline, Date.now()) <= rest)
      return pause(noTime);
    return { kind: "continue", next: { ...work, rest } };
  }
  function propose() {
    offer =
      proposeVoiceFinish(
        work,
        limits,
        deadline,
        Date.now(),
        breakSeconds,
        pace,
      ) ?? undefined;
    if (!offer) return false;
    line = words.review(offer);
    return true;
  }

  try {
    // Even repeated ambiguous replies cannot leave a mic loop running.
    for (let turn = 0; turn < 4; turn++) {
      ensureActive();
      if (outOfTime()) return pause(noTime);
      const view = {
        line,
        heard,
        offer,
        pace: offerPace(),
        deadline,
        replay,
        evidence: focus,
      };
      failure =
        "Voice playback failed. Check your sound or use the controls below.";
      // Only the exact movement question that finished playing may hand
      // over directly to listening. A request to repeat still plays it.
      let started =
        turn === 0 && initialQuestion && prepared
          ? prepared.started
          : Date.now();
      let text = turn === 0 ? initialQuestion?.trim() : undefined;
      if (!text) {
        if (turn !== 0 || action !== "rest" || spokenQuestion !== line) {
          show({ ...view, phase: "speaking" });
          await speakAndWait(line, lang, signal);
        }
        ensureActive();
        if (outOfTime()) return pause(noTime);
        failure =
          "Microphone unavailable. Check permissions or use the controls below.";
        show({ ...view, phase: "opening" });
        started = Date.now();
        const clip = await captureReply(signal, () => {
          started = Date.now();
          show({ ...view, phase: "listening", opened: started });
        });
        ensureActive();
        if (!clip) return pause(missed);
        failure = "Couldn’t hear your reply. Your workout is paused.";
        show({ ...view, phase: "transcribing" });
        try {
          text = (await listen(clip, timedSignal(signal))).trim();
        } catch {
          ensureActive();
          text = "";
        }
      }
      ensureActive();
      const command = voiceCommand(text);
      if (command === "stop") return { kind: "stop" };
      if (command === "mute")
        return pause("Voice and hands-free replies are off.", true);
      if (!text || text.length > 550 || command === "uncertain") {
        // An unclear correction invalidates the pending offer. A bare yes
        // must never confirm an action the person did not hear again.
        offer = undefined;
        action = "clarify";
        line = words.clarify;
        continue;
      }
      // A completed test can only start a fresh round by explicit consent.
      // Never send closing replies to the planner or reuse the old time limit.
      if (closing) {
        return command === "repeat" || command === "accept"
          ? { kind: "repeat" }
          : { kind: "stop" };
      }
      if (command === "repeat") {
        if (move === handTestId && action !== "review" && action !== "clarify")
          return { kind: "repeat" };
        if (replay) replay = turn + 1;
        heard = text;
        continue;
      }
      replay = undefined;
      focus = undefined;
      if (command === "decline" && action === "rest") {
        // Declining a break isn't permission to start counting again.
        line = words.manual;
        action = "begin";
        heard = text;
        continue;
      }
      if (command === "pause")
        return { kind: "pause", message: unchanged, checkBack: true };
      if (command === "decline") return pause(unchanged);
      if (outOfTime()) return pause(noTime);
      // The rep counter is authoritative even on exercises without a
      // biomechanics profile. Only form answers require an observation.
      const lookup =
        command === null
          ? turn === 0 && prepared?.result.kind === "lookup"
            ? prepared.result.query
            : liveQuestion(text)
          : undefined;
      const local = command === null ? trainerQuestion(text, lang) : undefined;
      let answer: string | undefined;
      const c = trainerCopy(lang);
      const remaining = () => c.remaining(exercise(work).reps - work.count);
      const explanation = /^(?:(?:hey )?(?:coach|forma)[, ]+)?why\b/i.test(
        text,
      );
      const question =
        command === null && (repAnswer || evidence)
          ? evidenceQuestion(text)
          : undefined;
      function resolveLookup(q: Lookup) {
        if (q === "why" || q === "progress") {
          if (evidence && evidence.status !== "unavailable") focus = q;
          return explainEvidence(q, lang, evidence);
        }
        if (q === "replay") {
          replay = canReplay ? turn + 1 : undefined;
          return replay ? replayPhrases[lang][1] : c.unseen;
        }
        return liveAnswer(q, work, lang, repAnswer, line);
      }
      if (lookup === "repeatReply") continue;
      const help =
        command === null ? handGuidance(move, text, lang) : undefined;
      if (help) answer = help;
      else if (lookup) answer = resolveLookup(lookup);
      else if (
        command === null &&
        move === handTestId &&
        handTimingQuestion(text)
      ) {
        answer = repAnswer ?? c.unseen;
      } else if (question) {
        answer = explainEvidence(question, lang, evidence);
        if (evidence && evidence.status !== "unavailable") focus = question;
      } else if (command === null && replayRequested(text)) {
        replay = canReplay ? turn + 1 : undefined;
        answer = replay ? replayPhrases[lang][1] : c.unseen;
      } else if (local && !explanation)
        answer = local === "form" ? repAnswer : remaining();
      else if (command === null && repAnswer && isCueQuestion(text)) {
        show({ ...view, heard: text, phase: "explaining" });
        // Never revive a proposal or advance the workout on a model response.
        try {
          const post = await apiPost({ text, lang });
          ensureActive();
          const response = await fetch("/api/explain", {
            ...post,
            signal: AbortSignal.any([signal, AbortSignal.timeout(4800)]),
          });
          const topic = response.ok ? (await response.json()).topic : undefined;
          if (
            topic === "why" &&
            evidence &&
            evidence.status !== "unavailable"
          ) {
            focus = "why";
            answer = explainEvidence(focus, lang, evidence);
          } else if (isTopic(topic) && topic !== "other")
            answer =
              topic === "count"
                ? remaining()
                : answerCue(topic, lang, repAnswer, mechanics);
        } catch {
          /* Exact local questions remain available when offline. */
        }
        ensureActive();
        if (outOfTime()) return pause(noTime);
        if (
          !answer &&
          evidence &&
          /^(?:(?:hey )?(?:coach|forma)[, ]+)?why (?:does that matter|is that important)[?.! ]*$/iu.test(
            text,
          )
        ) {
          answer = explainEvidence("why", lang, evidence);
          if (evidence.status !== "unavailable") focus = "why";
        }
        if (!answer && local) answer = repAnswer;
      }
      if (answer) {
        heard = text;
        // An answer doesn't grant consent. Restate the pending choice
        // (including any proposed edit) before opening a fresh window.
        if (turn === 3) {
          failure = "Voice playback failed. Your workout is paused.";
          show({
            ...view,
            replay,
            evidence: focus,
            heard,
            line: answer,
            phase: "speaking",
          });
          await speakAndWait(answer, lang, signal);
          ensureActive();
          return pause(unchanged);
        }
        const choice =
          action === "review" && offer
            ? words.review(offer)
            : action === "clarify"
              ? words.clarify
              : action === "rest"
                ? words.rest
                : c.resume;
        line = answer + " " + choice;
        continue;
      }
      if (command === "accept" && action === "review" && offer) {
        if (voiceFits(offer, Date.now(), offerPace()))
          return { kind: "continue", next: offer };
        // The answer arrived too late for that exact plan. Never silently
        // substitute a shorter plan or move the deadline after consent.
        if (!propose()) return pause(noTime);
        heard = text;
        continue;
      }
      const pending = action === "review" || action === "clarify";
      if (command === "resume") return pending ? pause(unchanged) : resume(0);
      if (command === "rest" || (command === "accept" && action === "rest"))
        return pending ? pause(unchanged) : resume(30);
      if (command === "accept" && action === "begin") return resume(0);
      if (command === "accept") return pause(missed);
      heard = text;
      if (command === null) {
        failure = "Couldn’t check the change. Your workout is paused.";
        show({ ...view, heard, phase: "planning" });
        const result =
          turn === 0 && initialQuestion && prepared
            ? prepared.result
            : await adjust(
                text,
                lang,
                offer ? exercise(offer).id : move,
                limits,
                timedSignal(signal),
                true,
                dialogue,
              );
        ensureActive();
        if (result.kind === "lookup" && result.query === "repeatReply")
          continue;
        if (
          result.kind === "answer" ||
          result.kind === "observation" ||
          (result.kind === "lookup" && isLookup(result.query))
        ) {
          const reply =
            result.kind === "lookup" && result.query
              ? resolveLookup(result.query)
              : result.kind === "answer"
                ? result.reply
                : (repAnswer ?? c.unseen);
          if (!reply || outOfTime()) return pause(unchanged);
          if (result.kind === "answer") dialogue.push([text, reply]);
          // Keep any unconfirmed change pending. Answering is never consent.
          line = offer ? reply + " " + words.review(offer) : reply;
          if (turn === 3) {
            show({ ...view, line, heard: text, phase: "speaking" });
            await speakAndWait(line, lang, signal);
            return pause(unchanged);
          }
          continue;
        }
        if (result.kind === "stop") return { kind: "stop" };
        if (!validLimits(result.limits)) return pause(missed);
        if (result.limits.quiet)
          return pause(
            "Voice is off. Use Adjust workout to review changes silently.",
            true,
          );
        if (result.kind === "rest") {
          const n = result.breakSeconds;
          return !pending && n && n > 0 ? resume(n) : pause(unchanged);
        }
        if (result.kind === "adjust") {
          if (result.timed) deadline = started + result.limits.seconds * 1000;
          limits = result.limits;
          breakSeconds = result.breakSeconds ?? breakSeconds;
          if (!propose()) return pause(outOfTime() ? noTime : noMatch);
          action = "review";
          continue;
        }
      }
      // An ambiguous correction cancels the previous offer. A subsequent
      // "yes" alone must never revive an earlier proposal.
      // Keep asking within this bounded reply window.
      action = "clarify";
      line = words.clarify;
      offer = undefined;
    }
    return pause("No change confirmed. Your workout is paused.");
  } catch (e) {
    if (signal.aborted) throw e;
    return { kind: "pause", message: failure || missed, off: true };
  }
}
