// Optional live-speed check. Feed existing labeled recordings to a local
// guest workout instead of a physical camera. The actual browser model,
// camera setup, rep counter, scoring and display run in real time.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { compareReps, exercises, validateClips } from "./score-movement.mjs";

const [folder, ...selected] = process.argv.slice(2);
assert.ok(
  folder,
  "Usage: node tests/live-camera-replay.mjs CLIPS_DIR [sq01 pu01 ...]",
);
const app = new URL(process.env.FORMA_URL || "http://127.0.0.1:5180");
assert.ok(
  app.protocol === "http:" &&
    ["127.0.0.1", "localhost", "[::1]"].includes(app.hostname),
);
const labels = JSON.parse(
  await readFile(new URL("./fixtures/movement.json", import.meta.url)),
);
validateClips(labels);
const ids = selected.length ? selected : ["sq01", "pu01", "pu03", "c2"];
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const id of ids) {
    const clip = labels.find((c) => c.id === id);
    assert.ok(clip, "Unknown clip " + id);
    const bytes = await readFile(join(folder, clip.file));
    assert.equal(createHash("sha256").update(bytes).digest("hex"), clip.sha256);
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      serviceWorkers: "block",
      reducedMotion: "reduce",
    });
    const errors = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await page.route("**/*", (route) => {
      const request = route.request(),
        url = new URL(request.url());
      if (
        url.origin !== app.origin ||
        request.method() !== "GET" ||
        url.pathname.startsWith("/api/")
      ) {
        errors.push(
          "Unexpected network request to " +
            (url.origin === app.origin ? url.pathname : url.hostname),
        );
        return route.abort();
      }
      if (url.pathname === "/test-source.mp4")
        return route.fulfill({ contentType: "video/mp4", body: bytes });
      return route.continue();
    });
    await page.addInitScript((move) => {
      localStorage["forma.voice"] = "false";
      localStorage["forma.plan"] = JSON.stringify({
        title: "Live camera test",
        items: [{ id: move, reps: 30 }],
        rounds: 1,
      });
      navigator.mediaDevices.getUserMedia = async ({ video, audio }) => {
        if (!video || audio) throw Error("Expected a silent camera");
        const source = document.createElement("video");
        source.muted = true;
        source.playsInline = true;
        await new Promise((resolve, reject) => {
          source.onloadeddata = resolve;
          source.onerror = () => reject(Error("Cannot load video"));
          source.src = "/test-source.mp4";
        });
        const canvas = document.createElement("canvas");
        canvas.width = source.videoWidth;
        canvas.height = source.videoHeight;
        const ctx = canvas.getContext("2d");
        const stream = canvas.captureStream(30);
        const blank = setInterval(
          () => ctx.fillRect(0, 0, canvas.width, canvas.height),
          50,
        );
        window.runClip = async () => {
          clearInterval(blank);
          const times = [],
            unscored = [];
          const interruptions = [];
          let readyAt = null,
            previous = null,
            draws = 0,
            maxFrameGapMs = 0,
            lastFrame = 0;
          const observe = () => {
            const count = Number(
              document.querySelector(".tally b")?.textContent,
            );
            const alignment =
              document.querySelector(".camera")?.dataset.alignment;
            if (readyAt === null && alignment === "ready")
              readyAt = +source.currentTime.toFixed(3);
            if (
              previous === "ready" &&
              alignment !== "ready" &&
              alignment !== "steady"
            ) {
              interruptions.push({
                at: +source.currentTime.toFixed(3),
                alignment: alignment ?? "lost",
                message: document.querySelector(".camera span")?.textContent,
              });
            }
            previous = alignment;
            if (count > times.length) {
              times.push(+source.currentTime.toFixed(3));
              if (
                !document.querySelector(".live-form .form-score") ||
                document
                  .querySelector(".meter-caption")
                  ?.textContent.includes("Unscored")
              )
                unscored.push(count);
            }
          };
          const observer = new MutationObserver(observe);
          observer.observe(document.body, {
            subtree: true,
            childList: true,
            characterData: true,
            attributes: true,
            attributeFilter: ["data-alignment"],
          });
          const draw = (_, { mediaTime }) => {
            // This describes the input to the test camera, not pose inference FPS.
            if (draws++)
              maxFrameGapMs = Math.max(
                maxFrameGapMs,
                Math.round(1000 * (mediaTime - lastFrame)),
              );
            lastFrame = mediaTime;
            ctx.drawImage(source, 0, 0);
            if (!source.ended) source.requestVideoFrameCallback(draw);
          };
          source.requestVideoFrameCallback(draw);
          const ended = new Promise((resolve) => (source.onended = resolve));
          await source.play();
          await ended;
          // Drain the last captured frame. Never loop or hold a pose to
          // complete a rep. The timestamp is the playhead at UI update.
          await new Promise((resolve) => setTimeout(resolve, 300));
          observer.disconnect();
          return {
            readyAt,
            times,
            unscored,
            interruptions,
            draws,
            maxFrameGapMs,
          };
        };
        return stream;
      };
    }, exercises.indexOf(clip.move));
    await page.goto(app.href);
    await page
      .getByRole("button", { name: "Start hands-free workout", exact: true })
      .click();
    await page
      .locator('.camera[data-alignment="empty"]')
      .waitFor({ timeout: 30000 });
    const observed = await page.evaluate(() =>
      Promise.race([
        window.runClip(),
        new Promise((_, reject) =>
          setTimeout(() => reject(Error("Video timeout")), 45000),
        ),
      ]),
    );
    await page.close();
    assert.deepEqual(errors, []);
    assert.ok(observed.draws > 0, "Source camera never received video frames");
    const { matched, missed, extra } = compareReps(
      clip.returns,
      observed.times,
    );
    console.log(
      JSON.stringify({
        id,
        expected: clip.returns.length,
        matched,
        missed,
        extra,
        ...observed,
      }),
    );
  }
} finally {
  await browser.close();
}
