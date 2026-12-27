// Optional local video replay. The page receives video bytes via Playwright
// in an isolated context. No physical devices, Sarvam calls or saved frames.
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
const calibrated = move === "--calibration";
const benchmark = move === "--benchmark" || calibrated;
const fixture = (name) =>
  new URL("./fixtures/" + name + ".json", import.meta.url);
const loadJSON = async (path) => JSON.parse(await readFile(path, "utf8"));
if (benchmark && !file) {
  const report = scoreReplay(
    await loadJSON(fixture("movement")),
    await loadJSON(fixture(calibrated ? "calibrated" : "observations")),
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
    (benchmark || exercises.includes(move)) &&
      file &&
      (benchmark || Number.isFinite(start)) &&
      (benchmark || (start >= 0 && end > start)),
    "Usage: npm run test:video -- squat|pushup|jack|knee|lunge|raise local-file.mp4 [startSeconds endSeconds expectedReps] or npm run test:benchmark -- CLIPS_DIR [manifest.json]",
  );
  const clips = benchmark
    ? await loadJSON(begin ?? fixture("movement"))
    : [{ move, file }];
  if (benchmark) validateClips(clips);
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
      const stats = await page.evaluate(
        async ({ exerciseId, start, end, fps, calibrated }) => {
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
              if (reading.rep) times.push(+t.toFixed(2));
              if (reading.sample) measured++;
            }
          } finally {
            pose.close();
            URL.revokeObjectURL(url);
          }
          return {
            reps: times.length,
            measured,
            frames,
            missing,
            times,
            duration: +video.duration.toFixed(3),
          };
        },
        {
          exerciseId: exercises.indexOf(clip.move),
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
        );
      }
    }
    if (benchmark) {
      console.log(
        JSON.stringify(
          scoreReplay(clips, {
            browser: browser.version(),
            sampleRate,
            clips: outputs,
          }),
          null,
          2,
        ),
      );
    }
  } finally {
    await browser.close();
  }
}
