import { checkMovementHistory, checkTargets } from "./training-browser.mjs";
import { checkMuscleStudio } from "./muscleStudio.mjs";
import { checkExerciseLibrary } from "./exercise-library.mjs";
import { checkProgress } from "./progress.mjs";
import { checkStudy3D } from "./study3d.mjs";
import { checkRecovery } from "./recovery.mjs";
import { checkCalibration } from "./calibration.mjs";
import { checkStudio } from "./studio.mjs";
import { checkTrainer, checkCuePreview } from "./trainer-browser.mjs";
import { checkLiftCamera } from "./liftCamera.mjs";
import { checkInterruptions } from "./interruptions.mjs";
import { checkMovement } from "./movement.mjs";
import { checkHandPractice } from "./handPractice.mjs";
import { checkVoicePrivacy } from "./voicePrivacy.mjs";
import {
  checkAdaptiveCues,
  checkHandsFree,
  checkVoiceDecisions,
} from "./handsFree.mjs";
import { checkHabits } from "./habits.mjs";
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || "chrome",
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
const app = process.env.FORMA_URL || "http://127.0.0.1:5180";
try {
  for (const [width, height] of [
    [1280, 800],
    [390, 844],
  ]) {
    const page = await browser.newPage({ viewport: { width, height } });
    page.setDefaultTimeout(9000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (e) => {
      if (e.type() === "error") console.log("Console:", e.text().slice(0, 120));
    });
    const btn = (name) => page.getByRole("button", { name, exact: true });
    const click = async (name) => btn(name).click();
    async function layout() {
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        true,
      );
    }
    await page.goto(app);
    await page
      .getByRole("heading", {
        level: 1,
        name: "Precision personal training. Completely hands-free.",
        exact: true,
      })
      .waitFor();
    await layout();
    await click("Voice guidance");
    await page.getByRole("combobox").selectOption("te-IN");
    await click("Activity");
    await page.locator("header .brand span").click();
    await btn("Start hands-free workout").waitFor();
    await click("Exercises");
    await page.getByText("Lateral arm raises", { exact: true }).click();
    await click("Add to workout");
    await click("Edit plan");
    await click("Reset");
    await click("Decrease rounds");
    await click("Decrease Bodyweight squats");
    await click("Save workout");
    await page.getByText("11 reps", { exact: true }).waitFor();
    await click("Settings");
    await click("Start manually");
    await layout();
    await click("Use camera to count");
    const tracking = page.locator(".camera span");
    await tracking
      .filter({ hasText: /Step fully|Tracking movement|unavailable/ })
      .waitFor({ timeout: 30000 });
    console.log(width, await tracking.innerText());
    assert.doesNotMatch(await tracking.innerText(), /unavailable/);
    await click("Turn camera off");
    await click("Begin set");
    await click("1 rep");
    await page.locator("header .brand").click();
    await btn("Start hands-free workout").waitFor();
    await click("Resume workout");
    await btn("Resume").waitFor();
    assert.equal(await page.locator(".tally b").innerText(), "1");
    await click("Resume");
    await click("Pause");
    await click("Resume");
    await click("End workout");
    await click("Go back");
    for (const reps of [11, 8, 10, 20]) {
      await click("Log all " + reps + " reps");
      if (reps !== 20) await click("Skip rest");
    }
    await page.getByText("Workout complete").waitFor();
    await click("Back to studio");
    assert.equal(await btn("Resume workout").count(), 0);
    await page.reload();
    await click("Activity");
    await page.getByText("49 reps", { exact: true }).waitFor();
    await layout();
    assert.deepEqual(errors, []);
    assert.equal(
      (await page.evaluate(() => JSON.parse(localStorage["forma.activity"])))[0]
        .sets,
      4,
    );
    console.log(width, "navigation, camera, workout, activity passed");
    await page.close();
    await checkRecovery(browser, app, { width, height });
    await checkHabits(browser, app, { width, height });
    await checkMovement(browser, app, { width, height });
    await checkInterruptions(browser, app, { width, height });
    await checkHandPractice(browser, app, { width, height });
  }
  await checkCalibration(browser, app);
  await checkStudio(browser, app);
  await checkProgress(browser, app);
  await checkStudy3D(browser, app);
  await checkMuscleStudio(browser, app);
  await checkExerciseLibrary(browser, app);
  await checkTargets(browser, app);
  await checkMovementHistory(browser, app);
  await checkLiftCamera(browser, app);
  await checkCuePreview(browser, app);
  await checkTrainer(browser, app);
  await checkTrainer(browser, app, true);
  await Promise.all([
    checkVoicePrivacy(browser, app, { width: 390, height: 844 }),
    checkVoiceDecisions(browser, app),
    checkAdaptiveCues(browser, app),
    checkHandsFree(browser, app, { width: 390, height: 844 }),
  ]);
} finally {
  await browser.close();
}
