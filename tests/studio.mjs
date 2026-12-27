import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import { moves } from "../src/domain.ts";

export async function checkStudio(browser, app) {
  const page = await browser.newPage({
    viewport: { width: 375, height: 762 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(4000);
  const requests = [],
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/**", (r) => {
    requests.push(r.request().url());
    return r.abort();
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  async function fits() {
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    assert.equal(
      await page
        .locator("dialog[open]")
        .evaluateAll((ds) => ds.some((d) => d.scrollWidth > d.clientWidth)),
      false,
    );
  }
  try {
    await page.goto(app);
    const language = page.getByLabel("Coaching language");
    await language.selectOption("od-IN");
    assert.equal(await language.inputValue(), "od-IN");
    assert.equal(
      await page.locator(".language span").getAttribute("lang"),
      "or-IN",
    );
    await language.selectOption("en-IN");
    for (const width of [320, 375, 768, 851, 1024, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      await fits();
      const clipped = await page
        .locator(".hero, .routine, .coach, .week, .backup-bar")
        .evaluateAll((items) =>
          items
            .filter((it) => it.scrollWidth > it.clientWidth + 1)
            .map((it) => it.className),
        );
      assert.deepEqual(
        clipped,
        [],
        "studio overflow at " + width + "px: " + clipped,
      );
    }
    await button("Use suggestion · No jumping").click();
    assert.match(await page.getByLabel("Ask Forma").inputValue(), /No jumping/);
    await page.setViewportSize({ width: 320, height: 640 });
    await button("Exercises").click();
    await button("Cardio").click();
    assert.equal(await page.locator(".library .photo").count(), 2);
    await button("All").click();
    assert.equal(await page.locator(".library .photo").count(), moves.length);
    for (const move of moves) {
      await page.getByText(move.name, { exact: true }).click();
      const guide = page.getByRole("group", {
        name: move.name + " movement illustration",
      });
      await guide.waitFor();
      await button("Play movement guide").waitFor();
      const scrub = page.getByLabel("Movement cycle");
      const initial = Number(await scrub.inputValue());
      await page.waitForTimeout(110);
      assert.equal(Number(await scrub.inputValue()), initial);
      await scrub.press("ArrowRight");
      assert.equal(Number(await scrub.inputValue()), initial + 1);
      await button("Play movement guide").click();
      await page.waitForFunction(
        (n) => Number(document.querySelector(".mg-controls input").value) !== n,
        initial + 1,
      );
      await button("Pause movement guide").click();
      await fits();
      await button("Close").click();
    }
    await page.locator("header .brand").click();
    await button("Start workout").click();
    await page.getByLabel("Movement cycle").press("End");
    assert.equal(await page.locator(".tally b").innerText(), "0");
    assert.equal(
      await page.evaluate(() => localStorage.getItem("forma.inProgress")),
      null,
    );
    // The exit prompt follows the movement guide and can open below the fold.
    await page.setViewportSize({ width: 320, height: 568 });
    await button("Toggle voice cues").click();
    await button("Begin set").click();
    await button("1 rep").click();
    await button("Adjust workout").click();
    await button("90 sec").click();
    await button("Use this finish").click();
    await button("End workout").click();
    await expect(button("Go back")).toBeFocused();
    for (const target of [
      page.getByText("End now? Completed reps will be saved."),
      button("Go back"),
      button("End"),
    ])
      await expect(target).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Enter");
    await button("1 rep").waitFor();
    await button("End workout").click();
    // macOS WebKit uses Option-Tab to include buttons in keyboard navigation.
    const macWebKit =
      process.platform === "darwin" && browser.browserType().name() === "webkit";
    await page.keyboard.press(macWebKit ? "Alt+Tab" : "Tab");
    await expect(button("End")).toBeFocused();
    await page.keyboard.press("Enter");
    await page.getByText("Workout ended", { exact: true }).waitFor();
    assert.equal(
      await page.evaluate(
        () => JSON.parse(localStorage["forma.activity"])[0].reps,
      ),
      1,
    );
    assert.deepEqual(requests, []);
    assert.deepEqual(errors, []);
    console.log(
      "Responsive studio, exercise filters, six interactive guides, local previews and mobile workout exit passed",
    );
  } finally {
    await page.close();
  }
}
