import assert from "node:assert/strict";
import { languages } from "../src/domain.ts";

export async function checkRecovery(browser, app, viewport) {
  const page = await browser.newPage({ viewport });
  const btn = (name) => page.getByRole("button", { name, exact: true });
  const click = (name) => btn(name).click();
  const state = () =>
    page.evaluate(() => ({
      draft: JSON.parse(localStorage.getItem("forma.inProgress")),
      logs: JSON.parse(localStorage.getItem("forma.activity") || "[]"),
    }));
  const blockWrites = async (value) =>
    page.evaluate((value) => {
      window.denyHistory = value;
    }, value);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(6500);
  await page.route("**/api/**", (r) => r.abort());
  try {
    await page.addInitScript(() => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, v) {
        if (window.denyHistory && key === "forma.activity")
          throw new DOMException("Storage full", "QuotaExceededError");
        if (window.denyHistory === "all" && key === "forma.inProgress")
          throw new DOMException("Storage full", "QuotaExceededError");
        return original.call(this, key, v);
      };
    });
    await page.goto(app);
    const language = page.getByLabel("Coaching language");
    for (const [code, name] of Object.entries(languages)) {
      await language.selectOption(code);
      assert.equal(await page.locator(".language span").innerText(), name);
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        true,
        code,
      );
    }
    await language.selectOption("en-IN");
    await click("Voice guidance");
    await click("Settings");
    await click("Start manually");
    await click("Begin set");
    await click("1 rep");
    const { draft } = await state();
    await page.locator("header .brand").click();
    await click("Settings");
    await click("Start manually");
    const dialog = page.getByRole("dialog", { name: "Paused workout" });
    await dialog.getByRole("button", { name: "Resume workout" }).click();
    await click("Resume");
    await click("1 rep");
    await page.locator("header .brand").click();
    await click("Settings");
    await click("Start manually");
    await blockWrites(true);
    await click("Save partial and start new");
    await dialog.getByRole("alert").waitFor();
    assert.equal((await state()).draft.id, draft.id);
    assert.equal((await state()).draft.count, 2);
    await blockWrites(false);
    await click("Save partial and start new");
    await click("Begin set");
    await click("1 rep");
    const { draft: next, logs } = await state();
    assert.notEqual(next.id, draft.id);
    assert.deepEqual(
      logs.map((l) => [l.sessionId, l.complete, l.reps]),
      [[draft.id, false, 2]],
    );
    await blockWrites(true);
    await click("End workout");
    await click("End");
    await btn("Retry save").waitFor();
    assert.equal((await state()).draft.id, next.id);
    assert.equal((await state()).logs.length, 1);
    await blockWrites(false);
    await click("Retry save");
    await page.getByText("Saved to Activity on this device.").waitFor();
    const done = await state();
    assert.equal(done.draft, null);
    assert.deepEqual(
      done.logs.map((l) => l.reps),
      [1, 2],
    );
    await page.reload();
    await btn("Start hands-free workout").waitFor();
    assert.equal((await state()).logs.length, 2);
    await page.evaluate(() =>
      localStorage.setItem(
        "forma.plan",
        JSON.stringify({
          title: "Quick",
          rounds: 1,
          items: [{ id: 0, reps: 3 }],
        }),
      ),
    );
    await page.reload();
    await click("Settings");
    await click("Start manually");
    await click("Begin set");
    await blockWrites(true);
    await click("Log all 3 reps");
    await btn("Retry save").waitFor();
    const { draft: pending } = await state();
    assert.equal(pending.index, 1);
    assert.ok(pending.pendingAt > 0);
    await click("Back to studio");
    await click("Review unsaved workout");
    await btn("Retry save").waitFor();
    await page.reload();
    await click("Retry save");
    await page.getByText("Saved to Activity on this device.").waitFor();
    const after = await state();
    assert.equal(after.draft, null);
    assert.equal(after.logs.length, 3);
    assert.equal(after.logs[0].date, pending.pendingAt);
    assert.equal(after.logs[0].reps, 3);
    assert.equal(after.logs[0].complete, true);
    await click("Back to studio");
    await click("Settings");
    await click("Start manually");
    await click("Begin set");
    await blockWrites("all");
    await click("1 rep");
    await click("1 rep");
    await click("1 rep");
    await page.getByText(/Keep this tab open/).waitFor();
    await page.locator("header .brand").click();
    await click("Settings");
    await click("Start manually");
    await blockWrites(false);
    await click("Retry save");
    await page.getByText("Saved to Activity on this device.").waitFor();
    assert.deepEqual(
      (await state()).logs.map((l) => l.reps),
      [3, 3, 1, 2],
    );
    assert.deepEqual(errors, []);
    console.log(
      viewport.width,
      "language picker, resume, replacement, storage failure and retry passed",
    );
  } finally {
    await page.close();
  }
}
