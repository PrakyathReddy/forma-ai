import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
const base = process.env.FORMA_URL || "http://127.0.0.1:5180";
assert.match(base, /^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/);
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const width of [360, 1280]) {
    const p = await browser.newPage({ viewport: { width, height: 820 } });
    p.setDefaultTimeout(5000);
    await p.addInitScript(() => {
      window.samples = [];
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = async function () {
        await play.call(this);
        window.samples.push(this);
      };
    });
    const btn = (name) => p.getByRole("button", { name, exact: true });
    await p.goto(base);
    await btn("Settings").click();
    await expect(p.getByRole("radio", { name: "Shubh" })).toBeChecked();
    assert.ok(
      await p.evaluate(
        () =>
          document.querySelector(".voice-picker").getBoundingClientRect()
            .right <= innerWidth,
      ),
    );
    let n = 0;
    for (const voice of ["Shubh", "Dev", "Ishita", "Roopa"]) {
      await btn("Preview " + voice).click();
      await p.waitForFunction((n) => window.samples.length === n, ++n);
      assert.ok(
        await p.evaluate(
          () =>
            window.samples.filter((el) => !el.paused).length === 1 &&
            window.samples.at(-1).playbackRate === 1.15,
        ),
      );
    }
    await btn("Stop Roopa").click();
    await p.getByRole("radio", { name: "Ishita" }).check();
    await p.reload();
    await btn("Settings").click();
    await expect(p.getByRole("radio", { name: "Ishita" })).toBeChecked();
    await p.close();
    console.log("Voice picker passed", width);
  }
} finally {
  await browser.close();
}
