import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import { moves } from "../src/domain.ts";

export async function checkProgress(browser, app) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 820 },
    reducedMotion: "reduce",
    timezoneId: "Asia/Kolkata",
  });
  page.setDefaultTimeout(6000);
  const issues = [],
    requests = [];
  page.on("pageerror", (e) => issues.push(e.message));
  await page.route("**/api/**", (route) => {
    requests.push(route.request().url());
    return route.abort();
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const click = (name) => button(name).click();
  const storage = () =>
    page.evaluate(() => localStorage.getItem("forma.activity"));
  const cells = page.locator(".calendar-cell");
  const focusDay = page.getByRole("slider", { name: "Training day" });
  const summary = page.locator(".progress-summary");
  const day = page.locator(".pick-line");
  async function layout(width) {
    await page.setViewportSize({ width, height: 800 });
    const overflow = await page.evaluate(() =>
      [
        document.documentElement,
        ...document.querySelectorAll(
          ".progress-panel, .dates-row, .progress-summary, .movement-bars, .calendar-heading",
        ),
      ]
        .filter((el) => el.scrollWidth > el.clientWidth + 1)
        .map((el) => el.className || el.tagName),
    );
    assert.deepEqual(overflow, [], String(width));
  }
  try {
    await page.goto(app + "/?demo=progress");
    await page.getByText("Sample data", { exact: true }).waitFor();
    await expect(cells).toHaveCount(365);
    await expect(button("1 year")).toHaveAttribute("aria-pressed", "true");
    for (const width of [320, 390, 600, 851, 1120, 1440]) await layout(width);
    await focusDay.press("Home");
    const first = await day.innerText();
    await focusDay.press("ArrowRight");
    assert.notEqual(await day.innerText(), first);
    await click("Previous training day");
    assert.equal(await day.innerText(), first);
    await focusDay.press("End");
    await expect(button("Next training day")).toBeDisabled();
    const area = await focusDay.boundingBox();
    const old = await day.innerText();
    await page.mouse.move(area.x + 10, area.y + 30);
    await expect(day).not.toHaveText(old);
    await page.mouse.move(0, 0);
    await click("Time");
    await click("90 days");
    await expect(button("Time")).toHaveAttribute("aria-pressed", "true");
    await expect(cells).toHaveCount(90);
    await cells.nth(30).click();
    await cells.nth(30).press("ArrowRight");
    await expect(cells.nth(37)).toBeFocused();
    await expect(focusDay).toHaveAttribute("aria-valuenow", "38");
    await click("4 weeks");
    await click("Sets");
    await expect(cells).toHaveCount(28);
    await cells.nth(7).click();
    await cells.nth(7).press("ArrowUp");
    await expect(cells.first()).toBeFocused();
    await expect(focusDay).toHaveAttribute("aria-valuenow", "1");
    await click("Previous period");
    await expect(button("Next period")).toBeEnabled();
    await click("Today");
    await expect(button("Next period")).toBeDisabled();
    await click("1 year");
    const push = page
      .locator(".movement-bars button")
      .filter({ hasText: moves[1].name });
    await push.click();
    await expect(page.locator(".muscle-studio p")).toHaveText(/chest.*triceps/);
    const bars = page.locator(".lift-bars button");
    assert.ok([12, 13].includes(await bars.count()));
    await bars.first().click();
    await expect(bars.first()).toHaveAttribute("aria-pressed", "true");
    await layout(320);
    await click("Show all");
    await expect(bars).toHaveCount(0);
    await click("Show more sessions");
    await expect(page.locator(".activity-entries details")).toHaveCount(16);
    await click("Exit example");
    await button("Go to studio").waitFor();
    assert.equal(await storage(), null);

    // A pre-upgrade session has no breakdown. Two more same-day logs and
    // one older period exercise real grouping, reporting and pagination.
    await page.evaluate(() => {
      const stamp = Date.now() - 10;
      const l = {
        date: stamp,
        title: "Old routine",
        reps: 17,
        sets: 1,
        complete: true,
        seconds: 80,
      };
      const known = {
        ...l,
        date: stamp - 1,
        title: "Morning",
        reps: 9,
        camera: 5,
        exerciseReps: { 1: 9 },
      };
      const records = [
        l,
        known,
        { ...known, title: "Evening", date: stamp - 2 },
        { ...l, date: stamp - 35 * 86400000 },
      ];
      localStorage.setItem("forma.activity", JSON.stringify(records));
    });
    const saved = await storage();
    await page.reload();
    await click("View activity");
    await expect(summary).toContainText("35 reps across 1 day");
    await expect(page.locator(".progress-note")).toContainText(
      "17 reps have no exercise detail",
    );
    await expect(page.locator(".movement-bars b")).toHaveText("18");
    await expect(day).toContainText("3 sessions");
    await page.locator(".activity-entries summary").nth(1).click();
    await expect(page.locator("details[open]")).toContainText(
      "5 camera · 4 manual",
    );
    await layout(320);
    await click("Previous period");
    await expect(summary).toContainText("17 reps across 1 day");
    await expect(page.locator(".movement-bars button")).toHaveCount(0);
    await click("Explore example year");
    await click("Exit example");
    await expect(summary).toContainText("35 reps across 1 day");
    assert.equal(await storage(), saved);
    await click("Exercises");
    await click("3D guide for Bodyweight squats");
    await expect(button("3D form")).toHaveAttribute("aria-pressed", "true");
    await click("Close");
    assert.deepEqual(issues, []);
    assert.deepEqual(requests, []);
    console.log(
      "Activity timeline, calendar, exercise trends, sample isolation and older logs passed",
    );
  } finally {
    await page.close();
  }
}
