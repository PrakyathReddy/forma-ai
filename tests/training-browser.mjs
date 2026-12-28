import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { setupCamera } from "./liftCamera.mjs";
import { reviewText } from "../src/weekly.ts";
import { prompt } from "./voicePrivacy.mjs";

const buttons = (page) => (name) =>
  page.getByRole("button", { name, exact: true });
export async function checkMovementHistory(browser, app) {
  const page = await browser.newPage({
    viewport: { width: 375, height: 820 },
    reducedMotion: "reduce",
  });
  const button = buttons(page);
  const click = (name) => button(name).click();
  const errors = [];
  page.setDefaultTimeout(5000);
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    await setupCamera(page, app, errors);
    await page.addInitScript(() => {
      localStorage["forma.voice"] = "false";
      localStorage["forma.plan"] = JSON.stringify({
        title: "Curl study",
        rounds: 1,
        items: [{ id: 6, reps: 3 }],
      });
    });
    await page.goto(app);
    await click("Settings");
    const option = page.getByRole("switch", { name: "Save movement history" });
    await expect(option).toHaveAttribute("aria-checked", "false");
    await option.click();
    await click("Start manually");
    await click("Use camera to count");
    await page.locator('.camera[data-alignment="ready"]').waitFor();
    await page.clock.pauseAt(new Date("2026-12-27T05:00:30Z"));
    await click("Begin set");
    const curl = async () => {
      await page.clock.runFor(800);
      await page.evaluate(() => (window.curlStart = performance.now()));
      await page.clock.runFor(4260);
    };
    await curl();
    await expect(page.locator(".tally b")).toHaveText("1");
    await click("Pause");
    assert.ok(
      await page.evaluate(() => Boolean(localStorage["forma.movementDraft"])),
    );
    await page.clock.resume();
    await page.reload();
    await click("Enable camera on resume");
    await click("Resume");
    await page.locator('.camera[data-alignment="ready"]').waitFor();
    await page.clock.pauseAt(new Date("2026-12-27T05:01:00Z"));
    await curl();
    await curl();
    await page.getByRole("heading", { name: "Workout complete" }).waitFor();
    const state = await page.evaluate(() => ({ ...localStorage }));
    const [log] = JSON.parse(state["forma.activity"]);
    assert.equal(log.training[0].camera, 3);
    assert.doesNotMatch(
      JSON.stringify(log),
      /replay|frames|points|form|score|liftMs/,
    );
    assert.equal(state["forma.movementDraft"], undefined);
    const [summary] = JSON.parse(state["forma.movementHistory"]);
    assert.equal(summary.summaries[0].form.n, 3);
    assert.equal(summary.summaries[0].form.visibility, 95);
    assert.doesNotMatch(
      JSON.stringify(summary),
      /replay|frames|points|\"cm\"|trace/,
    );
    await click("Back to studio");
    await click("Activity");
    await click("Form history");
    await expect(page.locator(".bio-detail")).toContainText("3 / 3 reps");
    await click("Range");
    await expect(page.locator(".bio-value strong")).toContainText("°");
    await click("Rep time");
    page.once("dialog", (dialog) => dialog.accept());
    await option.click();
    await expect(option).toHaveAttribute("aria-checked", "false");
    assert.equal(
      await page.evaluate(() => localStorage.getItem("forma.movementHistory")),
      null,
    );
    assert.ok(
      await page.evaluate(() =>
        Boolean(localStorage.getItem("forma.activity")),
      ),
    );
    assert.deepEqual(errors, []);
    console.log(
      "Opted-in simulated camera averages survive a paused-set reload, stay separate and erase independently",
    );
  } finally {
    await page.close();
  }
}

export async function checkTargets(browser, app) {
  const page = await browser.newPage({
    viewport: { width: 362, height: 835 },
    reducedMotion: "reduce",
  });
  const button = buttons(page),
    click = (name) => button(name).click();
  page.setDefaultTimeout(5000);
  const errors = [],
    calls = [];
  let failed = true;
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    await page.route("**/api/**", (route) => {
      const path = new URL(route.request().url()).pathname,
        body = route.request().postDataJSON();
      calls.push({ path, body });
      if (path === "/api/coach") {
        if (failed) {
          failed = false;
          return route.fulfill({ status: 503, json: {} });
        }
        return route.fulfill({
          json: {
            kind: "weekly",
            lang: "en-IN",
            primary: 2,
            supporting: 0,
            reply: reviewText(body, 2, 0),
          },
        });
      }
      if (path === "/api/speak")
        return route.fulfill({ body: prompt, contentType: "audio/wav" });
      return route.abort();
    });
    await page.addInitScript(() => {
      if (localStorage["forma.plan"]) return;
      localStorage["forma.voice"] = "false";
      localStorage["forma.plan"] = JSON.stringify({
        title: "Private session",
        rounds: 1,
        items: [{ id: 6, reps: 12, kg: 20 }],
      });
      localStorage["forma.activity"] = JSON.stringify([
        {
          date: Date.now() - 172800000,
          title: "Private session",
          sessionId: "one",
          sets: 1,
          seconds: 42,
          reps: 12,
          complete: true,
          camera: 0,
          exerciseReps: { 6: 12 },
          training: [
            { id: 6, target: 12, reps: 12, camera: 0, kg: 20, effort: 6 },
          ],
        },
      ]);
    });
    await page.goto(app);
    await click("Settings");
    await click("Start manually");
    await click("Begin set");
    await click("Log all 12 reps");
    await click("Log weight & effort");
    const weight = page.getByLabel("Set 1 Standing biceps curls kg");
    await expect(weight).toHaveValue("");
    await weight.fill("-5");
    await expect(button("Save set details")).toBeDisabled();
    await weight.fill("20");
    await page
      .getByLabel("Set 1 Standing biceps curls effort")
      .selectOption("7");
    await click("Save set details");
    await expect(page.getByText("Set details saved")).toBeVisible();
    await click("Back to studio");
    await click("Activity");
    await click("Insights");
    await expect(page.locator(".next-decision")).toContainText(
      "10 reps · 20.5 kg",
    );
    assert.deepEqual(calls, []);
    await click("Review with Sarvam");
    await expect(page.locator(".weekly-answer")).toContainText("24 reps");
    await click("Try Sarvam again");
    await click("Play weekly review");
    await expect.poll(() => calls.length).toBe(3);
    assert.doesNotMatch(
      JSON.stringify(calls),
      /Private|effort":|sessionId|training":|kg|form":/,
    );
    assert.equal(
      await page.evaluate(
        () => JSON.parse(localStorage["forma.plan"]).items[0].kg,
      ),
      20,
    );
    await click("Apply new targets");
    await expect(page.locator(".exercise").first()).toContainText("20.5 kg");
    await page.reload();
    await click("Settings");
    await click("Start manually");
    await expect(page.locator(".set-load")).toContainText("20.5 kg");
    await page.locator(".brand").click();
    await click("Activity");
    await click("Insights");
    await click("Log weight & effort");
    await expect(weight).toHaveValue("20");
    await weight.fill("19");
    await click("Save set details");
    assert.equal(
      await page.evaluate(
        () => JSON.parse(localStorage["forma.activity"])[0].training[0].kg,
      ),
      19,
    );
    assert.deepEqual(errors, []);
    console.log(
      "Explicit weight and effort logging, weekly request privacy, offline fallback, playback, load proposal and approval passed",
    );
  } finally {
    await page.close();
  }
}
if (import.meta.main) {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    for (const fn of [checkTargets, checkMovementHistory])
      await fn(browser, process.env.FORMA_URL || "http://127.0.0.1:5180");
  } finally {
    await browser.close();
  }
}
