import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";

export async function checkMuscleStudio(browser, app) {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 920 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(8000);
  const errors = [],
    calls = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/**", (route) => {
    calls.push(route.request().url());
    return route.abort();
  });
  const button = (name) =>
    page.getByRole("button", { name, exact: typeof name === "string" });
  const panel = page.locator(".muscle-explorer");
  const heading = panel.locator("h3");
  const slider = panel.getByRole("slider");
  try {
    await page.goto(app + "/?demo=progress");
    await page.route("**/study3d/body.bin", (route) => route.abort(), {
      times: 1,
    });
    await button("3D muscles").click();
    await expect(button("Retry 3D")).toBeVisible();
    await panel.getByRole("button", { name: /Quads/ }).click();
    await expect(heading).toContainText("Quads");
    await button("Retry 3D").click();
    await button("Reset muscle map rotation").click();
    await expect(slider).toHaveAttribute("aria-valuenow", "0");
    await slider.press("ArrowRight");
    await expect(slider).toHaveAttribute("aria-valuenow", "15");
    await slider.press("Home");
    await expect(slider).toHaveAttribute("aria-valuenow", "-180");
    await button("Reset muscle map rotation").click();
    const box = await slider.boundingBox();
    // In neutral front view, the right half of the chest is visible on the
    // left of the screen. Project a point at chest height onto the canvas.
    await slider.click({
      position: {
        x: box.width * 0.5 - (0.1 * box.height) / 2,
        y: box.height * (0.5 - (1.41 - 0.945) / 2),
      },
    });
    await expect(heading).toContainText("Chest");
    await button("Recovery").click();
    await panel.getByRole("combobox").selectOption("5");
    await panel.getByRole("button", { name: /Glutes/ }).click();
    await expect(heading).toContainText("Glutes");
    await expect(slider).toHaveAttribute("aria-valuenow", "-160");
    await expect(panel.locator(".ms-legend")).toContainText("5 days+");
    for (const view of ["Volume", "Recovery", "Balance", "Quality"]) {
      await button(view).click();
      for (const width of [320, 390, 730, 880, 1280]) {
        await page.setViewportSize({ width, height: 810 });
        const overflow = await panel.evaluate((el) =>
          [
            el,
            ...el.querySelectorAll(
              ".ms-tabs,.ms-list button,.ms-figure,.ms-body,.ms-info",
            ),
          ]
            .filter((item) => item.scrollWidth > item.clientWidth + 1)
            .map((item) => item.className),
        );
        assert.deepEqual(overflow, [], view + " at " + width);
      }
    }
    await panel.getByRole("button", { name: /Lat pulldowns/ }).click();
    await expect(heading).toContainText("Lat pulldowns");
    await expect(heading).toContainText("/ 100");
    await button("Exit example").click();
    await button("Quality").click();
    await expect(heading).toHaveText("No qualifying sets");
    assert.equal(
      await page.evaluate(() => localStorage.getItem("forma.activity")),
      null,
    );
    assert.deepEqual(errors, []);
    assert.deepEqual(calls, []);
    console.log(
      "3D muscle map, fallback, retry, region tap, keyboard rotation, four views and mobile layout passed",
    );
  } finally {
    await page.close();
  }
}

if (import.meta.main) {
  const browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || "chrome",
  });
  try {
    await checkMuscleStudio(
      browser,
      process.env.FORMA_URL || "http://127.0.0.1:5180",
    );
  } finally {
    await browser.close();
  }
}
