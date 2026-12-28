// JavaScriptCore receives top-left normalized points and monotonic capture
// times in ms. All geometric work, including angles, uses image pixels.
import { mechanicsKey } from "../../src/biomechanics.ts";
import { calibratedTracker } from "../../src/calibration.ts";
import { checkInView } from "../../src/checkInView.ts";
import {
  cueFrames,
  explainEvidence,
  reviewFor,
  withPathCue,
} from "../../src/cueEvidence.ts";
import { languages, type Lang } from "../../src/domain.ts";
import { evidenceQuestion } from "../../src/evidenceVoice.ts";
import {
  formMeter,
  type Trial,
  type RepMetrics,
} from "../../src/formMetrics.ts";
import { framingSpeech } from "../../src/framingCopy.ts";
import {
  cueExampleFrame,
  exampleFrames,
  exampleIntervalMs,
} from "../../src/repExample.ts";
import { appendTrial } from "../../src/repInsights.ts";
import type { ReplayFrame } from "../../src/repReplay.ts";
import type { Point } from "../../src/tracker.ts";
import {
  guidance,
  repAnswer,
  replayRequested,
  trainerComparison,
  trainerQuestion,
} from "../../src/trainer.ts";
import { trainerCopy } from "../../src/trainerCopy.ts";
import { voiceCommand } from "../../src/voiceIntent.ts";
import { prompts } from "../../src/voicePrompts.ts";
import { guideHeight, guideWidth, guidePoints, normalized } from "./guides.ts";
export { pose } from "./guides.ts";
export { showcaseFinish } from "./showcase.ts";

let lang: Lang = "en-IN";
export function command(text: string) {
  return (
    voiceCommand(text) ??
    evidenceQuestion(text) ??
    trainerQuestion(text, lang) ??
    (replayRequested(text) ? "replay" : "unknown")
  );
}

export function prompt(kind: string, n: number) {
  const copy = trainerCopy(lang);
  switch (kind) {
    case "remaining":
      return copy.remaining(n);
    case "resume":
      return copy.resume;
    case "unseen":
      return copy.unseen;
    case "begin":
      return prompts(lang).begin;
    case "complete":
      return prompts(lang).complete(n);
    default:
      return "";
  }
}

const missing = () => ({ x: 0, y: 0, visibility: 0 });

function pixels(input: Point[], w: number, h: number): Point[] {
  if (!Array.isArray(input) || input.length !== 33) return [];
  return Array.from(input, (point) => {
    if (
      !point ||
      !Number.isFinite(point.x) ||
      !Number.isFinite(point.y) ||
      point.x < 0 ||
      point.x > 1 ||
      point.y < 0 ||
      point.y > 1 ||
      typeof point.visibility !== "number" ||
      !(point.visibility > 0 && point.visibility <= 1)
    )
      return missing();
    return { x: point.x * w, y: point.y * h, visibility: point.visibility };
  });
}

// Only retain a landmark if it was visible in the actual retained frame.
// Replay contains coordinates, not detector confidence values.
function evidence(frame: ReplayFrame, width: number, height: number) {
  return normalized(
    Array.from({ length: 33 }, (_, i) => {
      const p = frame.points[i];
      return p ? { ...p, visibility: 1 } : missing();
    }),
    width,
    height,
  );
}

function session(id: number) {
  // Count as soon as a stable start is clear on iPhone. Keep the same
  // framing, three-frame minimum and independent full-cycle checks.
  let setup = calibratedTracker(id, false, 200);
  let track = calibratedTracker(id);
  const meter = formMeter(id);
  let live = false;
  let count = 0;
  let recent: Trial[] = [];
  // Track the view from the moment the cue was earned, including any
  // frames before the user starts the question. The guard is one-shot.
  let continuity:
    | {
        cue: Trial;
        segment: symbol;
        verify: NonNullable<ReturnType<typeof checkInView>>;
        checking: boolean;
        observed: boolean;
      }
    | undefined;

  function pause() {
    continuity = undefined;
    setup = calibratedTracker(id, false, 200);
    track = calibratedTracker(id);
    meter.reset();
    live = false;
    recent = [];
  }

  function beginQuestion() {
    const prior = continuity;
    pause();
    if (prior) {
      prior.checking = true;
      continuity = prior;
    }
  }

  function duringQuestion(points: Point[], ms: number, w: number, h: number) {
    if (continuity?.checking && continuity.verify(points, ms, w, h))
      continuity.observed = true;
    else continuity = undefined;
  }

  function complete(
    metrics: RepMetrics | undefined,
    ms: number,
    w: number,
    h: number,
  ) {
    const previous = recent.at(-1);
    const next = appendTrial(recent, {
      id,
      number: ++count,
      set: 1,
      metrics,
    }).at(-1)!;
    const comparison = trainerComparison(previous, next);
    const current = withPathCue(next, comparison);
    const verify =
      metrics && (current.confirmedAt !== undefined || current.pathCue)
        ? checkInView(id, metrics, ms, w, h)
        : undefined;
    continuity =
      verify && metrics?.segment
        ? {
            cue: current,
            segment: metrics.segment,
            verify,
            checking: false,
            observed: false,
          }
        : undefined;
    // Only the immediate predecessor and one earlier trial are required
    // for the comparison and reference logic. Swift owns completed results.
    recent = [...recent.slice(-1), current];
    const advice = guidance(current, comparison, lang);
    const review = reviewFor(previous, current);
    const mechanics = comparison?.mechanics;
    // A repeated observation belongs to this rep. On improvement, show
    // only the matched phase of this rep, never the previous rep's frame.
    const own =
      mechanics?.state === "repeated" ? reviewFor(undefined, current) : review;
    const frames = own && "key" in own ? cueFrames(own) : undefined;
    const moment =
      mechanics?.state === "repeated" ? frames?.observed.frame : frames?.paired;
    return {
      number: count,
      ...(metrics &&
        (metrics.visibility ?? 0) >= 80 && {
          score: metrics.score,
          lift: metrics.liftMs / 1000,
          lower: metrics.lowerMs / 1000,
          hold: metrics.holdMs / 1000,
        }),
      ...(advice.kind !== "wait" && { cue: advice.line }),
      why: review
        ? explainEvidence("why", lang, review)
        : repAnswer(lang, current, comparison),
      progress: explainEvidence("progress", lang, review),
      ...(mechanics && {
        label: mechanics.label,
        before: mechanics.previousDegrees,
        after: mechanics.degrees,
        change: mechanics.state,
        ...(moment && { evidence: evidence(moment, w, h) }),
      }),
    };
  }

  function read(points: Point[], ms: number, w: number, h: number) {
    if (continuity && !continuity.verify(points, ms, w, h))
      continuity = undefined;
    const reading = track(points, ms, w, h);
    // Acquire the same steady setup used by the web coach. Warm the live
    // tracker concurrently so a person can move as soon as "ready" appears.
    const status = live ? reading.status : setup(points, ms, w, h).status;
    const ready = status === "ready" && reading.status === "ready";
    const counted = live && ready && reading.rep;
    if (live && !ready) pause();
    live = ready;
    const result = ready ? meter.frame(points, reading, ms, h) : undefined;
    if (continuity?.checking && ready) {
      // Reacquire a fresh neutral. Only the last cue can cross the
      // question. The counter, meter and reference use the new segment.
      if (
        continuity.observed &&
        reading.counterReady &&
        result?.plot?.phase === "ready"
      ) {
        meter.afterQuestion(continuity.segment);
        recent = [continuity.cue];
      }
      continuity = undefined;
    }
    const rep = counted ? complete(result?.metrics, ms, w, h) : undefined;
    const issue = status === "ready" ? reading.status : status;
    const hint =
      issue === "steady"
        ? "Hold still for a moment."
        : framingSpeech("en-IN", id, issue);
    return {
      count,
      ready,
      hint,
      spokenHint: framingSpeech(lang, id, issue === "steady" ? "start" : issue),
      ...(result?.plot && {
        phase: result.plot.phase,
        angle: result.plot.degrees,
      }),
      ...(rep && { rep }),
    };
  }
  return { pause, read, beginQuestion, duringQuestion };
}

let current = session(0);
let selected = 0;
let illustratedMove: number | "showcase" | undefined;
export function reset(id: number, language: string) {
  if (!Number.isInteger(id) || !mechanicsKey(id))
    throw new RangeError("Unsupported exercise");
  selected = id;
  illustratedMove = undefined;
  lang = Object.hasOwn(languages, language) ? (language as Lang) : "en-IN";
  current = session(id);
}

export function pause() {
  current.pause();
}

export function beginQuestion() {
  current.beginQuestion();
}

export function duringQuestion(
  points: Point[],
  ms: number,
  w: number,
  h: number,
) {
  current.duringQuestion(pixels(points, w, h), ms, w, h);
}

export function frame(points: Point[], ms: number, w: number, h: number) {
  return capture(points, ms, w, h);
}

function capture(
  points: Point[],
  ms: number,
  w: number,
  h: number,
  source?: "showcase",
) {
  // Never carry illustrated reps or pending comparisons into the camera.
  if (illustratedMove !== source) reset(selected, lang);
  illustratedMove = source;
  return current.read(pixels(points, w, h), ms, w, h);
}

function illustratedFrame(id: number, index: number, points: Point[]) {
  if (index === 0 || illustratedMove !== id) {
    current = session(id);
    illustratedMove = id;
  }
  return {
    ...current.read(points, index * exampleIntervalMs, guideWidth, guideHeight),
    points: normalized(points, guideWidth, guideHeight),
  };
}

export function demo(index: number) {
  return illustratedFrame(1, index, cueExampleFrame(index));
}

const cycleFrames = 93;
const heldPose = normalized(
  cueExampleFrame(2 * cycleFrames - 1),
  guideWidth,
  guideHeight,
);

// The capture clock advances while the athlete holds still to speak. Feed
// the same normalized landmarks, timing checks and neutral reset as the camera.
function showcaseTime(tick: number) {
  const ms = tick * exampleIntervalMs;
  if (
    selected !== 1 ||
    !Number.isInteger(tick) ||
    tick < 0 ||
    !Number.isSafeInteger(ms)
  )
    throw new RangeError("Invalid push-up showcase sample");
  return ms;
}

export function showcaseFrame(index: number, tick: number) {
  const ms = showcaseTime(tick);
  const points = normalized(cueExampleFrame(index), guideWidth, guideHeight);
  if (index === 0 && illustratedMove === "showcase") reset(selected, lang);
  return {
    ...capture(points, ms, guideWidth, guideHeight, "showcase"),
    points,
  };
}

export function showcaseHold(tick: number) {
  if (illustratedMove !== "showcase")
    throw new RangeError("No showcase in progress");
  duringQuestion(heldPose, showcaseTime(tick), guideWidth, guideHeight);
}

// Playback supplies only synthetic landmarks and a capture clock. The same
// tracker as the camera must observe an entire cycle to emit each rep.
export function simulation(index: number) {
  if (!Number.isInteger(index) || index < 0 || index >= 30 * cycleFrames)
    throw new RangeError("Unknown simulation frame");
  const step = index % cycleFrames;
  if (selected === 1) {
    // Continue the original three-rep cue story with the corrected cycle.
    const sample =
      index < exampleFrames ? index : exampleFrames - cycleFrames + step;
    return illustratedFrame(selected, index, cueExampleFrame(sample));
  }
  // Match the push-up cadence, with a steady start and a full return.
  const phase = Math.max(0, Math.min(1, (step - 14) / 68));
  return illustratedFrame(selected, index, guidePoints(selected, phase));
}
