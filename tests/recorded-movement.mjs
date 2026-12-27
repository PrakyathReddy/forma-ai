// Optional local video replay. The page receives video bytes via Playwright
// in an isolated context. No physical devices, Sarvam calls or saved frames.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

const app = new URL(process.env.FORMA_URL || "http://127.0.0.1:5180");
const [move, file, begin = "0", finish, expected] = process.argv.slice(2);
const start = Number(begin),
  end = finish === undefined ? Infinity : Number(finish);
assert.ok(
  app.protocol === "http:" &&
    ["127.0.0.1", "localhost", "[::1]"].includes(app.hostname),
  "Use a loopback development server.",
);
assert.ok(
  ["squat", "pushup"].includes(move) &&
    file &&
    Number.isFinite(start) &&
    start >= 0 &&
    end > start,
  "Usage: npm run test:video -- squat|pushup local-file.mp4 [startSeconds endSeconds expectedReps]",
);
const recording = await readFile(file);
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || "chrome",
});
try {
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
  const stats = await page.evaluate(
    async ({ move, start, end }) => {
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
      if (stop <= start) throw new Error("No frames in requested interval.");
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d");
      const tracker = motionTracker(move === "squat" ? 0 : 1);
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
          let frame = Math.floor(start * 15) + 1;
          frame < stop * 15;
          frame++
        ) {
          const t = frame / 15;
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
              visibility: x >= 0 && x <= 1 && y >= 0 && y <= 1 ? visibility : 0,
            })) || [];
          const reading = tracker(points, t * 1000);
          frames++;
          if (!reading.available) missing++;
          if (reading.rep) times.push(+t.toFixed(2));
          if (reading.sample) measured++;
        }
      } finally {
        pose.close();
        URL.revokeObjectURL(url);
      }
      return { reps: times.length, measured, frames, missing, times };
    },
    { move, start, end: Number.isFinite(end) ? end : null },
  );
  console.log(move, JSON.stringify(stats));
  assert.ok(stats.frames > 0);
  if (expected !== undefined) assert.equal(stats.reps, Number(expected));
} finally {
  await browser.close();
}
