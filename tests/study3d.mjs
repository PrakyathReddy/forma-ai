import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import { moves } from "../src/domain.ts";
import { studies } from "../src/study3d.ts";

export async function checkStudy3D(browser, app) {
  const page = await browser.newPage({
    viewport: { width: 320, height: 710 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(6000);
  const requests = [],
    errors = [];
  page.on("request", (r) => {
    if (
      new URL(r.url()).pathname.startsWith("/study3d/") ||
      r.url().includes("/api/")
    )
      requests.push(new URL(r.url()).pathname);
  });
  page.on("pageerror", (e) => errors.push(e.message));
  const button = (name) => page.getByRole("button", { name, exact: true });
  try {
    await page.goto(app);
    await button("Exercises").click();
    const first = page.getByText(moves[0].name, { exact: true });
    await first.click();
    await button("3D form").waitFor();
    assert.deepEqual(requests, []);
    await button("3D form").click();
    const cycle = page.getByLabel("3D movement cycle");
    await button("Play 3D guide").waitFor();
    const initial = Number(await cycle.inputValue());
    await page.waitForTimeout(140);
    assert.equal(Number(await cycle.inputValue()), initial);
    await cycle.press("ArrowRight");
    assert.equal(Number(await cycle.inputValue()), initial + 1);
    const model = page.getByRole("slider", { name: "Rotate 3D model" });
    const starting = await model.getAttribute("aria-valuenow");
    await model.press("ArrowRight");
    assert.notEqual(await model.getAttribute("aria-valuenow"), starting);
    await button("Reset 3D view").click();
    assert.equal(await model.getAttribute("aria-valuenow"), starting);
    const area = await model.boundingBox();
    await page.mouse.move(area.x + area.width * 0.45, area.y + area.height / 2);
    await page.mouse.down();
    await page.mouse.move(area.x + area.width * 0.7, area.y + area.height / 2);
    await page.mouse.up();
    assert.notEqual(await model.getAttribute("aria-valuenow"), starting);
    await button("Glutes").click();
    await expect(button("Glutes")).toHaveAttribute("aria-pressed", "true");
    const angle = await model.getAttribute("aria-valuenow");
    await button("Common mistake").click();
    await page.getByText(studies[0].contrast).waitFor();
    assert.equal(await model.getAttribute("aria-valuenow"), angle);
    assert.equal(Number(await cycle.inputValue()), initial + 1);
    await button("Reference").click();
    await button("Half speed").click();
    await expect(button("Half speed")).toHaveAttribute("aria-pressed", "true");
    await button("Play 3D guide").click();
    await page.waitForFunction(
      (n) => Number(document.querySelector(".study-play input")?.value) > n,
      initial + 1,
    );
    await button("Pause 3D guide").click();
    assert.ok(
      await page
        .locator("dialog")
        .evaluate((d) => d.scrollWidth <= d.clientWidth),
    );
    await button("Joint angles").click();
    await page.getByLabel("Movement cycle", { exact: true }).waitFor();
    await button("Close").click();
    assert.deepEqual(requests.sort(), [
      "/study3d/body.bin",
      "/study3d/bodyweight-squat.bin",
    ]);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.route("**/study3d/push-up.bin", (r) => r.abort(), { times: 1 });
    await button("3D guide for " + moves[1].name).click();
    await button("Try again").click();
    await button("Play 3D guide").waitFor();
    await button("Close").click();
    assert.deepEqual(errors, []);
    assert.ok(!requests.some((path) => path.startsWith("/api/")));
    assert.equal(
      await page.evaluate(() => localStorage.getItem("forma.activity")),
      null,
    );
    console.log(
      "3D viewing, muscle isolation, synchronized mistake, reduced motion, rotation and retry passed",
    );
  } finally {
    await page.close();
  }
}
