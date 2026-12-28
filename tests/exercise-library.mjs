import assert from "node:assert/strict";
import { expect } from "@playwright/test";

export async function checkExerciseLibrary(browser, app) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 810 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(9000);
  const errors = [],
    calls = [];
  const text = "బెంచ్ ప్రెస్. మోచేతులను గమనించండి.";
  const button = (name) => page.getByRole("button", { name, exact: true });
  const input = page.getByLabel("Search exercises");
  const model = page.getByRole("slider", { name: "Rotate 3D model" });
  const cycle = page.getByLabel("3D movement cycle");
  page.on("pageerror", (e) => errors.push(e.message));
  let unavailable = true;
  await page.route("**/api/**", async (route) => {
    const r = route.request(),
      path = new URL(r.url()).pathname;
    calls.push([path, r.postDataJSON()]);
    if (path === "/api/preview" && !unavailable)
      return route.fulfill({ json: { text } });
    return route.fulfill({ status: 503, json: { error: "Offline" } });
  });
  try {
    await page.route("**/library/catalog.bin", (r) => r.abort(), { times: 1 });
    await page.goto(app);
    await button("Exercises").click();
    await button("3D library").click();
    await button("Try again").click();
    await button("Play 3D guide").waitFor();
    await expect(page.getByText("681 of 681 exercises")).toBeVisible();
    await button("Camera ready").click();
    await expect(page.getByText("53 of 681 exercises")).toBeVisible();
    await page.getByLabel("Muscles", { exact: true }).selectOption("Biceps");
    await page
      .getByLabel("Equipment", { exact: true })
      .selectOption("Dumbbell");
    await expect(page.locator(".atlas-detail h2")).toHaveText("Dumbbell Curl");
    await input.fill("barbell bench press");
    await expect(
      page.getByText("No exercises match.", { exact: false }),
    ).toBeVisible();
    await button("Reset filters").click();
    await input.fill("barbell bench press");
    await expect(page.locator(".atlas-detail h2")).toHaveText(
      "Barbell Bench Press",
    );
    await expect(page.getByText("Study only", { exact: true })).toBeVisible();
    assert.equal(await button("Add to plan").count(), 0);
    await button("Play 3D guide").waitFor();
    const start = await cycle.inputValue();
    await page.waitForTimeout(100);
    assert.equal(await cycle.inputValue(), start);
    await model.press("ArrowRight");
    assert.equal(await model.getAttribute("aria-valuenow"), "15");
    await button("Reset 3D view").click();
    assert.equal(await model.getAttribute("aria-valuenow"), "0");
    await button("Chest").click();
    await expect(button("Chest")).toHaveAttribute("aria-pressed", "true");
    await button("Common mistake").click();
    await expect(
      page.getByText("Elbows flare out.", { exact: true }),
    ).toBeVisible();
    await button("Half speed").click();
    await expect(button("Half speed")).toHaveAttribute("aria-pressed", "true");
    await button("Play 3D guide").click();
    await page.waitForFunction(
      (v) => document.querySelector(".atlas .study-play input")?.value !== v,
      start,
    );
    await button("Pause 3D guide").click();
    await page.getByLabel("Coaching language").selectOption("te-IN");
    assert.deepEqual(calls, []);
    const speech = () => page.locator(".atlas-audio").click();
    await speech();
    await expect(page.locator(".atlas-detail-head p")).toContainText(
      "Translation unavailable.",
    );
    await expect(page.locator(".atlas-detail-head p")).toContainText(
      "Elbows flare out.",
    );
    assert.deepEqual(calls, [
      [
        "/api/preview",
        {
          kind: "illustration",
          name: "Barbell Bench Press",
          mistake: "Elbows flare out",
          lang: "te-IN",
        },
      ],
    ]);
    unavailable = false;
    await speech();
    await expect(page.locator(".atlas-detail-head p")).toContainText(
      "Audio unavailable.",
    );
    await expect(
      page.locator(".atlas-detail-head [lang=te-IN]").last(),
    ).toHaveText(text);
    assert.deepEqual(calls.slice(-1), [
      ["/api/speak", { lang: "te-IN", text }],
    ]);
    await input.fill("high knees");
    await button("Play 3D guide").waitFor();
    await expect(page.locator(".atlas-detail h2")).toHaveText("High knees");
    assert.equal(await page.locator(".atlas-detail-head p").count(), 0);
    for (const [width, name] of [
      [320, "Lateral raise"],
      [390, "machine leg press"],
      [786, "overhead"],
      [1024, "dumbbell curl"],
    ]) {
      await page.setViewportSize({ width, height: 780 });
      await input.fill(name);
      await button("Play 3D guide").waitFor();
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        true,
      );
    }
    await button("Camera guide").click();
    await page.locator("dialog[open]").waitFor();
    await page.keyboard.press("Escape");
    await button("Camera workouts").click();
    await expect(input).toHaveCount(0);
    assert.deepEqual(errors, []);
    console.log(
      "3D library · 681 entries, filters, motion, comparison, consent, translation fallback and responsive layout passed",
    );
  } finally {
    await page.close();
  }
}
