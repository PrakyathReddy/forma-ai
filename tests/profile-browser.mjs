// An isolated guest session running the real camera UI, all tracking and local
// history. Only pose inference is synthetic. No permission or network needed.
import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { setupCamera } from "./liftCamera.mjs";
import { vision } from "./movement.mjs";
import { cycleFor } from "./profile-poses.mjs";
import { moves } from "../src/domain.ts";
import {
  angleLabel,
  phaseNames,
  lowerFirst,
  scored,
} from "../src/movementProfiles.ts";

export async function checkProfileBrowser(browser, app, all = false) {
  const measurements = new Map([
    [0, "Extra tilt on rise"],
    [1, "Body-line shift"],
    [6, "Upper-arm shift"],
    [40, "Knee bend change"],
    [48, "Elbow angle gap"],
  ]);
  const samples = new Map();
  for (const [id, move] of moves.entries()) {
    if (id >= 9 && !samples.has(move.family)) samples.set(move.family, id);
  }
  // Exercise the longest name at the smallest viewport.
  samples.set(
    "press",
    moves.findIndex(
      (m) => m.slug === "standing-neutral-grip-dumbbell-overhead-press",
    ),
  );
  assert.equal(samples.size, 8);
  const ids = all
    ? moves.flatMap((_, id) => (scored(id) ? [id] : []))
    : [...samples.values()];
  assert.equal(ids.length, all ? 50 : 8);
  for (const id of ids) {
    const family = moves[id].family;
    const page = await browser.newPage({
      viewport: { width: family === "press" ? 320 : 375, height: 820 },
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    const errors = [];
    const button = (name) => page.getByRole("button", { name, exact: true });
    const click = async (name) => button(name).click();
    page.setDefaultTimeout(9000);
    page.on("pageerror", (e) => errors.push(e.message));
    const layout = async () =>
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        family + " overflow",
      );
    try {
      await setupCamera(page, app, errors);
      await page.route(
        /\/(?:@mediapipe_tasks-vision|vision_bundle-[\w-]+)\.js$/,
        (route) =>
          route.fulfill({
            contentType: "text/javascript",
            body:
              vision +
              `
      PoseLandmarker.prototype.detectForVideo = (v,now)=>{
        const idx=Math.max(0,Math.min(71,Math.floor((now-(window.startAt??Infinity))/50)));
        return {landmarks:[window.cycle[idx]]}
      }`,
          }),
      );
      await page.addInitScript(
        ({ cycle, id }) => {
          window.cycle = cycle.map((ps) =>
            ps.map((p) => ({ ...p, x: p.x / 640, y: p.y / 480 })),
          );
          localStorage["forma.plan"] = JSON.stringify({
            title: "Movement test",
            items: [{ id, reps: 5 }],
            rounds: 1,
          });
          localStorage["forma.voice"] = "false";
          localStorage["forma.keepForm"] = "true";
        },
        { cycle: cycleFor(id), id },
      );
      await page.goto(app);
      await click("Settings");
      await click("Start manually");
      await click("Use camera to count");
      await page.locator('.camera[data-alignment="ready"]').waitFor();
      await page.clock.pauseAt(new Date("2026-12-27T05:00:30Z"));
      await click("Begin set");
      await page.clock.runFor(800);
      for (let i = 1; i <= 5; i++) {
        await page.evaluate(() => (window.startAt = performance.now()));
        await page.clock.runFor(3680);
        if (i < 5) await expect(page.locator(".tally b")).toHaveText(String(i));
        if (i === 4) {
          const live = page.locator(".live-form");
          await expect(live).toContainText(angleLabel(id));
          await expect(live).toContainText("Rep match");
          if (measurements.has(id))
            await expect(live.locator(".match-evidence")).toContainText(
              measurements.get(id),
            );
          await expect(live.locator("meter")).toHaveCount(3);
          await layout();
          if (process.env.FORMA_CAPTURE === family)
            await live.screenshot({ path: "/tmp/forma-beta-live.png" });
        }
      }
      const report = page.locator(".form-report");
      await expect(report).toContainText("5 of 5 scored");
      if (measurements.has(id))
        await expect(report).toContainText(measurements.get(id));
      await expect(report).toContainText("Rep match");
      await expect(report.locator(".replay-review")).toBeVisible();
      await layout();
      const local = await page.evaluate(() => ({ ...localStorage }));
      const log = JSON.parse(local["forma.activity"])[0];
      assert.equal(log.training[0].id, id);
      assert.equal(log.training[0].camera, 5);
      assert.equal(
        JSON.parse(local["forma.movementHistory"])[0].summaries[0].form.n,
        5,
      );
      assert.doesNotMatch(
        JSON.stringify(local),
        /"(points|frames|replay|match|reference|observation|biomechanics|confirmedAt|settledAt)"/,
      );
      await click("Back to studio");
      await click("Activity");
      await click("Form history");
      await expect(page.locator(".bio-detail")).toContainText("5 / 5 reps");
      const names = phaseNames(id);
      const labels = await page.locator(".phase-values span").allTextContents();
      assert.ok(
        labels[0].startsWith(lowerFirst(id) ? names.lower : names.lift),
      );
      await layout();
      assert.deepEqual(errors, []);
      console.log(
        moves[id].name +
          " · 5 simulated reps, match, replay, local history and layout passed",
      );
    } finally {
      await page.close();
    }
  }
}

if (import.meta.main) {
  const browser = await chromium.launch({ channel: "chrome" });
  const app = process.env.FORMA_URL || "http://127.0.0.1:5180";
  try {
    assert.ok(["127.0.0.1", "localhost"].includes(new URL(app).hostname));
    await checkProfileBrowser(browser, app, process.argv.includes("--all"));
  } finally {
    await browser.close();
  }
}
