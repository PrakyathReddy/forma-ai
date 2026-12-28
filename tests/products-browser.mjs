import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
const app = process.env.FORMA_URL ?? "http://127.0.0.1:5180";
assert.match(app, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
const root = process.env.FORMA_SHOTS;
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const width of [375, 1280]) {
    const page = await browser.newPage({
      viewport: { width, height: 812 },
      reducedMotion: "reduce",
    });
    const issues = [];
    const plan = {
      title: "Strength",
      rounds: 1,
      items: [
        { id: 0, reps: 8 },
        { id: 2, reps: 7 },
        { id: 1, reps: 4 },
        { id: 6, reps: 6, kg: 10 },
      ],
    };
    await page.addInitScript((p) => {
      localStorage["forma.plan"] = JSON.stringify(p);
    }, plan);
    page.setDefaultTimeout(6500);
    page.on("pageerror", (e) => issues.push(e.message));
    let prep = 0,
      status = 0;
    await page.route("**/api/**", async (route) => {
      const req = route.request(),
        path = new URL(req.url()).pathname;
      if (path === "/api/prepare") {
        assert.deepEqual(req.postDataJSON(), {
          ids: [0, 2, 1, 6],
          priority: "view",
          loaded: [6],
        });
        return route.fulfill({
          json: { order: ++prep === 1 ? [0, 6, 1, 1] : [0, 1, 6, 2] },
        });
      }
      if (path === "/api/voice-agent") {
        assert.deepEqual(req.postDataJSON(), { action: "status" });
        status++;
        return route.fulfill({ json: { ready: false } });
      }
      if (path.startsWith("/api/auth/")) return route.continue();
      issues.push(path);
      return route.abort();
    });
    const shot = async (name) => {
      if (root)
        await page.screenshot({
          path: root + "/" + width + "-" + name + ".png",
        });
      assert.ok(
        await page.evaluate(() =>
          [
            document.documentElement,
            ...document.querySelectorAll("dialog[open]"),
          ].every((el) => el.scrollWidth <= el.clientWidth + 1),
        ),
      );
    };
    const button = (name) => page.getByRole("button", { name, exact: true });
    await page.goto(app);
    await button("Prepare setup").waitFor();
    await shot("start");
    await button("Prepare setup").click();
    await button("Prepare with Cowork").click();
    await expect(page.getByRole("alert")).toContainText("Couldn’t verify");
    await button("Prepare with Cowork").click();
    await button("Use this order").waitFor();
    await expect(page.getByText(/Have ready/)).toContainText("External weight");
    await shot("prep");
    const getPlan = () =>
      page.evaluate(() => JSON.parse(localStorage["forma.plan"]));
    assert.deepEqual(await getPlan(), plan);
    await button("Use this order").click();
    await expect
      .poll(getPlan)
      .toEqual({
        ...plan,
        items: [plan.items[0], plan.items[2], plan.items[3], plan.items[1]],
      });
    await page.locator(".routine .exercise").nth(1).click();
    const audio = page.locator(".guide-audio audio");
    await button("Listen to guide").click();
    await expect
      .poll(() => audio.evaluate((el) => !el.paused && el.currentTime > 0))
      .toBe(true);
    for (const locale of ["te-IN", "hi-IN"]) {
      await page.getByLabel("Guide language").selectOption(locale);
      await expect(page.locator(".guide-audio p")).toHaveAttribute(
        "lang",
        locale,
      );
      await expect(audio).toHaveAttribute(
        "src",
        "/coaching/pushup-" + locale + ".mp3",
      );
      await button("Listen to guide").click();
      await expect
        .poll(() => audio.evaluate((el) => !el.paused && el.currentTime > 0))
        .toBe(true);
    }
    await shot("guide");
    await page.keyboard.press("Escape");
    await button("Settings").click();
    await page.getByText("Hands-free options").waitFor();
    assert.equal(status, 0);
    const live = page.getByRole("checkbox", { name: /Live conversation/ });
    await live.click();
    await expect(page.getByText(/Live agent unavailable/)).toBeVisible();
    await expect(live).not.toBeChecked();
    await shot("settings");
    await page.keyboard.press("Escape");
    assert.deepEqual(issues, []);
    console.log(
      width,
      "Cowork consent and review, multilingual audio, fallback, layout passed",
    );
    await page.close();
  }
} finally {
  await browser.close();
}
