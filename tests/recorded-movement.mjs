// Optional local video replay. The page receives video bytes via Playwright
// in an isolated context. No physical devices, Sarvam calls or saved frames.
import { moves } from "../src/domain.ts";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { join } from "node:path";
import { createHash } from "node:crypto";
import {
  exercises,
  compareReps,
  scoreReplay,
  validateClips,
  sampleRate,
} from "./score-movement.mjs";

const [move, file, begin, finish, expected] = process.argv.slice(2);
// A small overlapping panel of legacy clips with equipment named in their
// source notes. Never pool these second passes into the 43-clip benchmark.
const variantProfiles = {
  sq02: "kettlebell-goblet-squat",
  sq03: "dumbbell-front-squat",
  sq10: "front-squat",
  w145: "barbell-squat",
  // Original zero-rep clips include stationary planks and one-arm raises.
  c1: "wide-push-up",
  c2: "diamond-push-ups",
  c3: "dumbbell-close-grip-push-up",
  r1: "band-lateral-raise",
};
const selected = moves.find((m) => m.slug === move)?.slug;
const coaching = move === "--coaching";
if (coaching) assert.ok(file, "Use --coaching CLIPS_DIR [manifest.json].");
const variants = move === "--variants";
if (variants)
  assert.ok(
    file && !begin,
    "Use --variants CLIPS_DIR with the original benchmark files.",
  );
const calibrated =
  move === "--calibration" || coaching || variants || !!selected;
const benchmark = move === "--benchmark" || (calibrated && !selected);
const fixture = (name) =>
  new URL("./fixtures/" + name + ".json", import.meta.url);
const loadJSON = async (path) => JSON.parse(await readFile(path, "utf8"));
if (benchmark && !file) {
  const report = scoreReplay(
    await loadJSON(fixture("movement")),
    await loadJSON(fixture(calibrated ? "first-rep" : "observations")),
  );
  console.log(
    (calibrated ? "Calibrated counter" : "Original counter") +
      " · saved replay · Chrome " +
      report.browser +
      " · " +
      report.sampleRate +
      " fps · ±" +
      report.toleranceSeconds +
      " s",
  );
  console.table({
    ...report.byMove,
    exercises: report.positive,
    controls: report.controls,
    total: report.total,
  });
  console.log(
    "First labeled reps and absolute return time errors for matched reps",
  );
  console.table(report.timing);
} else {
  const app = new URL(process.env.FORMA_URL || "http://127.0.0.1:5180");
  assert.ok(
    app.protocol === "http:" &&
      ["127.0.0.1", "localhost", "[::1]"].includes(app.hostname),
    "Use a loopback development server.",
  );
  const start = Number(begin ?? 0),
    end = finish === undefined ? Infinity : Number(finish);
  assert.ok(
    (benchmark || selected || exercises.includes(move)) &&
      file &&
      (benchmark || Number.isFinite(start)) &&
      (benchmark || (start >= 0 && end > start)),
    "Usage: npm run test:video -- profile-slug|squat|pushup|jack|knee|lunge|raise local-file.mp4 [startSeconds endSeconds expectedReps] or npm run test:benchmark -- CLIPS_DIR [manifest.json]",
  );
  let clips = benchmark
    ? await loadJSON(begin ?? fixture("movement"))
    : [{ move, file }];
  if (benchmark) validateClips(clips);
  if (coaching)
    clips = clips.filter((c) => ["squat", "pushup"].includes(c.move));
  if (variants) {
    clips = clips.filter((c) => Object.hasOwn(variantProfiles, c.id));
    assert.equal(clips.length, Object.keys(variantProfiles).length);
  }
  const outputs = [];
  const hashes = new Set();
  const browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || "chrome",
  });
  try {
    for (const clip of clips) {
      const recording = await readFile(
        benchmark ? join(file, clip.file) : file,
      );
      const digest = createHash("sha256").update(recording).digest("hex");
      assert.ok(!hashes.has(digest), "Duplicate recording " + clip.id);
      hashes.add(digest);
      if (clip.sha256)
        assert.equal(digest, clip.sha256, "File changed: " + clip.id);
      const page = await browser.newPage({ serviceWorkers: "block" });
      await page.route("**/*", (route) => {
        const req = route.request(),
          u = new URL(req.url());
        if (
          u.origin !== app.origin ||
          req.method() !== "GET" ||
          u.pathname.startsWith("/api/")
        )
          return route.abort();
        if (u.pathname === "/motion-input.mp4")
          return route.fulfill({ body: recording, contentType: "video/mp4" });
        return route.continue();
      });
      await page.goto(app.href);
      assert.equal(new URL(page.url()).origin, app.origin);
      const profile = variants
        ? variantProfiles[clip.id]
        : coaching
          ? moves[exercises.indexOf(clip.move)].slug
          : selected;
      const exerciseId = profile
        ? moves.findIndex((m) => m.slug === profile)
        : exercises.indexOf(clip.move);
      assert.ok(exerciseId >= 0);
      const stats = await page.evaluate(
        async ({ exerciseId, start, end, fps, calibrated, profile }) => {
          const { motionTracker } = await import("/src/motion.ts");
          const { FilesetResolver, PoseLandmarker } =
            await import("/node_modules/@mediapipe/tasks-vision/vision_bundle.mjs");
          const video = document.createElement("video");
          video.muted = true;
          const url = URL.createObjectURL(
            await (await fetch("/motion-input.mp4")).blob(),
          );
          await new Promise((resolve, reject) => {
            video.onloadeddata = resolve;
            video.onerror = () =>
              reject(new Error("Unsupported video. Try a local H.264 MP4."));
            video.src = url;
          });
          const stop = Math.min(video.duration - 0.05, end ?? video.duration);
          if (stop <= start)
            throw new Error("No frames in requested interval.");
          const canvas = document.createElement("canvas");
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          const ctx = canvas.getContext("2d");
          const tracker = calibrated
            ? (await import("/src/calibration.ts")).calibratedTracker(
                exerciseId,
              )
            : motionTracker(exerciseId);
          const meter = profile
            ? (await import("/src/formMetrics.ts")).formMeter(exerciseId)
            : undefined;
          let formScored = 0,
            plotted = 0,
            speedFrames = 0;
          const blockedFrames = {};
          const coach = profile
            ? await import("/src/repInsights.ts")
            : undefined;
          const evidence = profile
            ? await import("/src/biomechanics.ts")
            : undefined;
          const alignment = profile
            ? await import("/src/replayAlignment.ts")
            : undefined;
          const review = profile
            ? await import("/src/cueEvidence.ts")
            : undefined;
          let cueFrames = 0,
            nextFrames = 0;
          let evidenceWindows = 0,
            phasePairs = 0;
          let trials = [];
          let withMechanics = 0,
            repeated = 0,
            improved = 0;
          const measurements = [];
          const pose = await PoseLandmarker.createFromOptions(
            await FilesetResolver.forVisionTasks("/wasm"),
            {
              baseOptions: { modelAssetPath: "/pose.task" },
              runningMode: "VIDEO",
              numPoses: 1,
            },
          );
          const times = [];
          let frames = 0,
            missing = 0,
            measured = 0;
          // Feed the timestamp from the source, independent of the playback machine.
          try {
            for (
              let frame = Math.floor(start * fps) + 1;
              frame < stop * fps;
              frame++
            ) {
              const t = frame / fps;
              await new Promise((resolve) => {
                video.onseeked = resolve;
                video.currentTime = t;
              });
              ctx.drawImage(video, 0, 0);
              const found = pose.detectForVideo(canvas, t * 1000);
              const points =
                found.landmarks[0]?.map(({ x, y, visibility }) => ({
                  x: x * canvas.width,
                  y: y * canvas.height,
                  visibility:
                    x >= 0 && x <= 1 && y >= 0 && y <= 1 ? visibility : 0,
                })) || [];
              const reading = tracker(
                points,
                t * 1000,
                canvas.width,
                canvas.height,
              );
              frames++;
              if (calibrated ? reading.status !== "ready" : !reading.available)
                missing++;
              if (profile && reading.status !== "ready") {
                blockedFrames[reading.status] =
                  (blockedFrames[reading.status] ?? 0) + 1;
              }
              const measuredFrame = meter?.frame(
                points,
                reading,
                t * 1000,
                canvas.height,
              );
              const metrics = measuredFrame?.metrics;
              if (measuredFrame?.plot) {
                plotted++;
                const rate = measuredFrame.plot.speed;
                if (rate !== undefined) {
                  if (!Number.isFinite(rate) || rate < 0)
                    throw Error("Invalid speed");
                  speedFrames++;
                }
              }
              if (reading.rep && coach) {
                trials = coach.appendTrial(trials, {
                  id: exerciseId,
                  set: 1,
                  number: times.length + 1,
                  metrics,
                });
                const state = evidence.mechanicsFeedback(
                  trials.at(-2),
                  trials.at(-1),
                )?.state;
                if (metrics?.biomechanics) withMechanics++;
                const prior = trials.at(-2);
                if (metrics && alignment.evidenceFor(exerciseId, metrics))
                  evidenceWindows++;
                if (
                  coach.compareReps(prior, trials.at(-1)) &&
                  alignment.reliableClock(prior.metrics) &&
                  alignment.reliableClock(metrics)
                ) {
                  const sample = alignment.matchedSample(
                    exerciseId,
                    metrics,
                    prior.metrics,
                    coach.firstPhase(exerciseId, metrics),
                    true,
                  );
                  if (sample) {
                    if (!prior.metrics.replay.frames.includes(sample))
                      throw new Error("Comparison must use an observed frame");
                    phasePairs++;
                  }
                }
                // Prove that each displayed snapshot came from the rep it
                // names. Never export body coordinates from the test page.
                const last = trials.at(-1);
                const report = review.cueReview(prior, last);
                if (report?.next) {
                  const pair = review.cueFrames(report);
                  if (pair?.paired) {
                    if (
                      report.status === "unavailable" ||
                      !last.metrics?.replay?.frames.includes(pair.paired)
                    )
                      throw new Error("Unexpected follow-up frame");
                    nextFrames++;
                  }
                }
                if (state === "repeated") {
                  repeated++;
                  const proof = review.cueFrames(
                    review.cueReview(undefined, last),
                  );
                  if (proof) {
                    if (!metrics.replay.frames.includes(proof.observed.frame))
                      throw new Error("Unexpected cue frame");
                    cueFrames++;
                  }
                }
                if (state === "improved") improved++;
              }
              if (metrics) {
                formScored++;
                const {
                  side,
                  liftMs,
                  holdMs,
                  lowerMs,
                  score,
                  visibility,
                  fullRange,
                  range,
                } = metrics;
                measurements.push({
                  rep: times.length + 1,
                  side,
                  liftMs,
                  holdMs,
                  lowerMs,
                  pathScore: score,
                  visibility,
                  arcDeg: fullRange ?? range,
                });
              }
              if (reading.rep) times.push(+t.toFixed(2));
              if (reading.sample) measured++;
            }
          } finally {
            pose.close();
            URL.revokeObjectURL(url);
          }
          return {
            ...(profile
              ? {
                  profile,
                  formScored,
                  plotted,
                  speedFrames,
                  withMechanics,
                  evidenceWindows,
                  phasePairs,
                  cueFrames,
                  nextFrames,
                  repeated,
                  improved,
                  blockedFrames,
                  measurements,
                }
              : {}),
            reps: times.length,
            measured,
            frames,
            missing,
            times,
            duration: +video.duration.toFixed(3),
          };
        },
        {
          exerciseId,
          profile,
          start: benchmark ? 0 : start,
          end: benchmark || !Number.isFinite(end) ? null : end,
          fps: sampleRate,
          calibrated,
        },
      );
      await page.close();
      assert.ok(stats.frames > 0);
      if (!benchmark) {
        console.log(move, JSON.stringify(stats));
        if (expected !== undefined) assert.equal(stats.reps, Number(expected));
      } else {
        assert.ok(
          Math.abs(stats.duration - (clip.end - clip.start)) < 0.15,
          clip.id + " length mismatch " + stats.duration,
        );
        const result = {
          id: clip.id,
          move: clip.move,
          returns: clip.returns,
          sha256: digest,
          ...stats,
          ...compareReps(clip.returns, stats.times),
        };
        outputs.push(result);
        console.error(
          clip.id,
          clip.move,
          stats.reps + "/" + clip.returns.length,
          "counts, missed",
          result.missed.length,
          "extra",
          result.extra.length,
          ...(profile ? [profile, "scored", stats.formScored] : []),
        );
      }
    }
    if (benchmark) {
      const report = scoreReplay(clips, {
        browser: browser.version(),
        sampleRate,
        clips: outputs,
      });
      if (coaching)
        report.coverage = outputs.map(
          ({
            id,
            move,
            reps,
            formScored,
            plotted,
            speedFrames,
            withMechanics,
            evidenceWindows,
            phasePairs,
            cueFrames,
            nextFrames,
            repeated,
            improved,
          }) => ({
            id,
            move,
            reps,
            formScored,
            plotted,
            speedFrames,
            withMechanics,
            evidenceWindows,
            phasePairs,
            cueFrames,
            nextFrames,
            repeated,
            improved,
          }),
        );
      if (variants)
        report.variants = outputs.map(({ id, profile, formScored }) => ({
          id,
          profile,
          formScored,
        }));
      console.log(JSON.stringify(report, null, 2));
    }
  } finally {
    await browser.close();
  }
}
