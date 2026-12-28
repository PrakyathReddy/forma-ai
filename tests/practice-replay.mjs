// Run against the local web app. Intercept device access before any app code.
import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import { trainerCopy } from "../src/trainerCopy.ts";

const app = process.env.FORMA_URL || "http://127.0.0.1:5180";
assert.match(app, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || "chrome",
  args: ["--use-fake-device-for-media-stream"],
});
try {
  for (const width of [320, 390, 1280]) {
    const page = await browser.newPage({
      viewport: { width, height: 844 },
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    const errors = [];
    page.setDefaultTimeout(8000);
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== app || url.pathname.startsWith("/api/")) {
        errors.push("Unexpected request " + url.pathname);
        return route.abort();
      }
      return route.continue();
    });
    await page.addInitScript(() => {
      window.devices = [];
      Object.defineProperty(navigator, "mediaDevices", {
        value: {
          async getUserMedia({ video, audio }) {
            window.devices.push({ video: !!video, audio: !!audio });
            throw new DOMException("Denied", "NotAllowedError");
          },
        },
      });
    });
    const button = (name) => page.getByRole("button", { name, exact: true });
    const sample = button("Explore a sample rep");
    const snapshot = () =>
      page.evaluate(() => ({
        devices: window.devices,
        storage: { ...localStorage },
      }));
    const fit = async () =>
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        "Horizontal overflow at " + width,
      );
    await page.goto(app + "/?test=hand");
    await sample.waitFor();
    const lang = width === 320 ? "te-IN" : "en-IN";
    if (lang !== "en-IN")
      await page.locator("header select").selectOption(lang);
    if (width === 390) {
      await page.getByRole("button", { name: /^Start hands-free/ }).click();
      await page.waitForFunction(() => window.devices.length > 0);
      await sample.waitFor();
    }
    const initial = await snapshot();
    assert.deepEqual(
      initial.devices,
      width === 390 ? [{ video: true, audio: false }] : [],
    );
    await sample.click();
    const panel = page.getByRole("region", { name: "Coaching evidence" });
    await expect(page.getByText("SIMULATED PUSH-UP")).toBeVisible();
    await expect(panel).toHaveAttribute("data-outcome", "pending");
    await expect(panel.locator(".cue-moment")).toHaveCount(1);
    await expect(
      page.getByText(trainerCopy(lang).fix.pushup, { exact: true }),
    ).toBeVisible();
    await panel.getByText("Why this cue?").click();
    await expect(panel.locator(".cue-why p")).toBeVisible();
    await expect(panel.locator(".cue-why p")).toHaveAttribute("lang", lang);
    await fit();
    await button("See the next rep").click();
    await expect(panel).toHaveAttribute("data-outcome", "improved");
    await expect(panel.locator(".cue-moment strong")).toHaveText(["24°", "0°"]);
    await expect(page.locator(".practice-story [role=status]")).toContainText(
      trainerCopy(lang).better.pushup,
    );
    await expect(
      page.locator(".rep-vector .earlier-pose .cue-reference"),
    ).not.toHaveCount(0);
    await fit();
    await button("Play rep replay").click();
    await button("Pause rep replay").click();
    await button("Jump to turn").click();
    await button("Playback speed").click();
    const slider = page.getByRole("slider", { name: "Replay time" });
    const before = Number(await slider.inputValue());
    await slider.press("ArrowLeft");
    assert.ok(Number(await slider.inputValue()) < before);
    await button("Back to the cue").click();
    await expect(panel).toHaveAttribute("data-outcome", "pending");
    await button("Back to practice").click();
    await expect(sample).toBeVisible();
    assert.deepEqual(await snapshot(), initial);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(
      width,
      "simulated cue, explanation, comparison and playback passed without device or storage changes",
    );
  }
} finally {
  await browser.close();
}
