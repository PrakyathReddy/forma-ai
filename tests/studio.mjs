import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import { moves, maxPlanItems } from "../src/domain.ts";
import { studies } from "../src/study3d.ts";
import { angleLabel, scored } from "../src/movementProfiles.ts";

export async function checkStudio(browser, app) {
  const page = await browser.newPage({
    viewport: { width: 375, height: 762 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(4000);
  const requests = [],
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // Browsing the studio, changing guidance and starting manually must
  // never request hardware, even when a browser has granted permission.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        async getUserMedia() {
          sessionStorage.setItem("mediaRequested", "true");
          throw new Error("Unexpected device request");
        },
      },
    });
  });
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
    const hero = page.locator(".hero");
    const launch = hero.getByRole("button", {
      name: "Start hands-free workout",
      exact: true,
    });
    const consent = hero.locator("#studio-consent");
    await expect(hero.getByRole("button")).toHaveCount(1);
    await expect(launch).toBeVisible();
    await expect(consent).toBeVisible();
    await expect(launch).toHaveAccessibleDescription(/device/i);
    await expect(launch).toHaveAccessibleDescription(/Sarvam/i);
    await expect(launch).toHaveAccessibleDescription(/8\s*(?:s|sec|seconds)\b/i);
    await expect(button("Start manually")).toHaveCount(0);
    await button("Voice guidance").click();
    await expect(hero.getByRole("button")).toHaveCount(1);
    await expect(launch).toBeVisible();
    await expect(consent).toBeVisible();
    await expect(launch).toHaveAccessibleDescription(/mic|silent/i);
    await expect(consent).not.toContainText(/8 seconds/i);
    await button("Voice guidance").click();
    await expect(launch).toHaveAccessibleDescription(/Sarvam/i);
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
      await expect(hero.getByRole("button")).toHaveCount(1);
      await expect(launch).toBeVisible();
      await expect(consent).toBeVisible();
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
    const search = page.getByLabel("Search camera exercises");
    await button("Form scoring").click();
    await expect(page.locator(".library .photo")).toHaveCount(
      moves.filter((_, id) => scored(id)).length,
    );
    await search.fill("kettlebell hinge");
    await expect(page.locator(".movement-cover")).toHaveCount(1);
    await expect(button("Kettlebell Romanian Deadlift")).toBeVisible();
    await button("Clear").click();
    for (const move of moves.slice(0, studies.length)) {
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
    // Sample each new family, including the longest title, under reduced motion.
    const family = new Map();
    for (const [id, m] of moves.entries())
      if (id >= studies.length) family.set(m.family, id);
    const longest = moves.reduce((a, b) =>
      a.name.length > b.name.length ? a : b,
    );
    family.set("longest", moves.indexOf(longest));
    for (const id of new Set(family.values())) {
      const move = moves[id];
      await button(move.name).click();
      const dialog = page.locator("dialog[open]");
      await expect(dialog.getByRole("heading")).toHaveText(move.name);
      await expect(dialog.locator(".profile-info")).toContainText(
        move.view + " camera view · " + angleLabel(id) + " motion",
      );
      await expect(dialog.locator(".profile-info")).toContainText(
        "Beta tracking",
      );
      await button("Play 3D guide").waitFor();
      await expect(button("Open camera preview")).toBeVisible();
      await fits();
      await button("Close").click();
    }
    await button(longest.name).click();
    await button("Add to workout").click();
    await button("Edit plan").click();
    await page.getByLabel("Search workout exercises").fill(longest.name);
    const weight = page.getByLabel(longest.name + " target kg");
    await weight.fill("10");
    await fits();
    await button("Save workout").click();
    await expect(page.locator(".routine")).toContainText("10 kg");
    await button("Edit plan").click();
    for (const move of moves.slice(studies.length, studies.length + 4)) {
      await page
        .getByRole("checkbox", { name: move.name, exact: true })
        .check();
    }
    await expect(
      button("Selected · " + maxPlanItems + "/" + maxPlanItems),
    ).toBeVisible();
    await expect(
      page.getByRole("checkbox", { name: "High knees" }),
    ).toBeDisabled();
    await button("Reset").click();
    await button("Save workout").click();
    await button("Live form coach").click();
    const picker = page.getByLabel("Exercise to track");
    await expect(picker.locator("option")).toHaveCount(50);
    await button("Compare two example reps").click();
    await picker.selectOption(String(moves.indexOf(longest)));
    await button("Play 3D guide").waitFor();
    await expect(button("Compare two example reps")).toHaveCount(0);
    await fits();
    await button("Close").click();
    await page.route("**/library/catalog.bin", (r) => r.abort(), { times: 1 });
    await page.goto(app + "/?view=camera&exercise=" + longest.slug);
    await expect(page.locator("dialog[open]")).toContainText(longest.tip);
    await button("Try again").click();
    await button("Play 3D guide").waitFor();
    await expect(page.locator("dialog[open] h2")).toHaveText(longest.name);
    await button("Close").click();
    await page.locator("header .brand").click();
    await button("Settings").click();
    await button("Start manually").click();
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
    await page.getByLabel("Change my workout").fill("90 seconds");
    await page.getByRole("button", { name: "Send adjustment" }).click();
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
      process.platform === "darwin" &&
      browser.browserType().name() === "webkit";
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
    assert.equal(
      await page.evaluate(() => sessionStorage.getItem("mediaRequested")),
      null,
    );
    assert.deepEqual(requests, []);
    assert.deepEqual(errors, []);
    console.log(
      "Responsive studio, exercise filters, interactive guides, local previews and mobile workout exit passed",
    );
  } finally {
    await page.close();
  }
}
