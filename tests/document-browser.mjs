import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { moves } from "../src/domain.ts";
const url = process.env.FORMA_URL || "http://127.0.0.1:5180";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(url).hostname));
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || "chrome",
});
const sample = {
  exercise: "Barbell squat",
  sets: "2",
  reps: "10",
  load: "20 kg",
  rest: "45 s",
  uncertain: [],
};
try {
  for (const width of [390, 1280]) {
    const page = await browser.newPage({
      viewport: { width, height: 812 },
      reducedMotion: "reduce",
    });
    const problems = [];
    let sent = 0,
      polled = 0;
    page.on("pageerror", (e) => problems.push(e.message));
    await page.route("**/api/document", async (route) => {
      sent++;
      assert.equal(
        route.request().headers()["content-type"],
        "application/pdf; lang=en-IN",
      );
      await route.fulfill({ status: 202, json: { ticket: "local-test" } });
    });
    await page.route("**/api/document/status", async (route) => {
      polled++;
      if (width === 390 && polled === 1)
        return route.fulfill({
          status: 502,
          json: { error: "Temporary interruption" },
        });
      assert.deepEqual(route.request().postDataJSON(), {
        ticket: "local-test",
      });
      await route.fulfill({
        json: {
          rows: [
            sample,
            {
              ...sample,
              exercise: "Push-ups",
              reps: "8",
              load: "",
              uncertain: ["reps"],
            },
            { ...sample, exercise: "Barbell Bench Press", reps: "10" },
          ],
        },
      });
    });
    await page.goto(url);
    await page
      .getByRole("button", { name: /Import plan/i })
      .first()
      .click({ timeout: 12000 });
    const dialog = page.getByRole("dialog");
    const upload = dialog.getByLabel("Workout sheet");
    const saved = () => page.evaluate(() => localStorage.getItem("forma.plan"));
    const before = await saved();
    const send = dialog.getByRole("button", { name: /Send to Sarvam/ });
    await expect(send).toBeDisabled();
    await upload.setInputFiles({
      name: "workout.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4"),
    });
    assert.equal(sent, 0);
    await send.click();
    await dialog.getByRole("button", { name: "Stop waiting" }).click();
    await expect(send).toBeEnabled();
    await send.click();
    await expect(
      dialog.getByRole("heading", { name: "Review workout" }),
    ).toBeVisible({ timeout: 17000 });
    assert.equal(polled, width === 390 ? 2 : 1);
    assert.equal(await saved(), before);
    assert.equal(
      await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth + 1),
      true,
    );
    await expect(dialog.getByText(/guide only/)).toBeVisible();
    await expect(dialog.getByLabel("Target kg 1")).toHaveValue("20");
    const save = dialog.getByRole("button", { name: "Replace workout" });
    await expect(save).toBeDisabled();
    const reps = dialog.getByLabel("Reps 2");
    await expect(reps).toHaveValue("");
    await reps.fill("8");
    await dialog
      .getByRole("checkbox", { name: /Barbell Bench Press/i })
      .uncheck();
    const checked = dialog.getByRole("checkbox", { name: /I checked/ });
    await checked.check();
    await expect(save).toBeEnabled();
    await reps.fill("9");
    await expect(save).toBeDisabled();
    await checked.check();
    await save.click();
    await expect(dialog).toBeHidden();
    await expect.poll(saved).not.toBe(before);
    assert.deepEqual(JSON.parse(await saved()), {
      title: "Imported workout",
      rounds: 2,
      items: [
        {
          id: moves.findIndex((m) => m.slug === "barbell-squat"),
          reps: 10,
          kg: 20,
        },
        { id: 1, reps: 9 },
      ],
    });
    assert.deepEqual(problems, []);
    console.log(
      width,
      "px, confirmed document review, cancellation and plan save",
    );
    await page.close();
  }
} finally {
  await browser.close();
}
