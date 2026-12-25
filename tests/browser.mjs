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
    await page.getByText("Workout studio", { exact: true }).waitFor();
    await layout();
    await click("Voice guidance");
    await page.getByRole("combobox").selectOption("te-IN");
    await click("Exercises");
    await page.getByText("Lateral arm raises", { exact: true }).click();
    await click("Add to workout");
    await click("Edit plan");
    await click("Reset");
    await click("Decrease rounds");
    await click("Decrease Bodyweight squats");
    await click("Save workout");
    await page.getByText("11 reps", { exact: true }).waitFor();
    await click("Start workout");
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
    await checkHabits(browser, app, { width, height });
  }
} finally {
  await browser.close();
}
