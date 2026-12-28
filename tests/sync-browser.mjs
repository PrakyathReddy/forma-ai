// Two isolated cookie jars, storage areas and UI instances, one real local
// session service and SQLite database. Imported from auth-browser.mjs.
import assert from "node:assert/strict";
import { expect } from "@playwright/test";

export async function checkSync(browser, origin, simulateGoogle) {
  const errors = [];
  async function device(width) {
    const context = await browser.newContext({
      viewport: { width, height: 820 },
    });
    await simulateGoogle(context);
    const page = await context.newPage();
    page.setDefaultTimeout(6500);
    let requests = 0;
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => {
      if (r.url().endsWith("/api/auth/sync")) requests++;
    });
    const button = (name) => page.getByRole("button", { name, exact: true });
    const click = (name) => button(name).click();
    const account = () => click("Your account");
    const close = () => page.keyboard.press("Escape");
    const synced = () =>
      expect(page.locator("#account-storage")).toContainText("Synced at");
    const sync = async () => {
      await account();
      await click("Sync now");
      await synced();
      await close();
    };
    const enable = async () => {
      await account();
      await click("Turn on sync");
      await synced();
      await close();
    };
    const saved = (field) =>
      page.evaluate((s) => {
        const k = Object.keys(localStorage).find(
          (k) => k.startsWith("forma.user.") && k.endsWith("." + s),
        );
        return k ? JSON.parse(localStorage[k]) : null;
      }, field);
    await page.goto(origin);
    await click("Sign in");
    await click("Use test identity");
    await button("Your account").waitFor();
    await click("Voice guidance");
    assert.equal(requests, 0);
    return {
      context,
      page,
      click,
      button,
      account,
      close,
      sync,
      enable,
      saved,
      synced,
      requests: () => requests,
    };
  }
  const a = await device(1280),
    b = await device(375);
  try {
    await a.click("Edit plan");
    await a.click("Decrease rounds");
    await a.click("Decrease Bodyweight squats");
    await a.click("Save workout");
    await a.click("Plan a backup");
    await a.page.getByLabel("When would this help?").fill("Before lunch");
    await a.click("Save backup");
    await a.click("Settings");
    await a.click("Start manually");
    await a.click("Begin set");
    await a.click("1 rep");
    await a.click("1 rep");
    await a.page.locator("header .brand").click();
    await a.button("Resume workout").waitFor();
    assert.equal(a.requests(), 0);
    await a.enable();
    assert.equal(b.requests(), 0);
    // Simulate a quota failure halfway through an inbound multi-field write.
    await b.page.evaluate(() => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (k.endsWith(".memory"))
          throw new DOMException("Storage full", "QuotaExceededError");
        return set.call(this, k, v);
      };
      window.restoreStorage = () => {
        Storage.prototype.setItem = set;
      };
    });
    await b.account();
    await b.click("Turn on sync");
    await expect(b.page.locator("#account-storage")).toContainText(
      "Browser storage full",
    );
    assert.equal((await b.saved("plan")).items[0].reps, 12);
    assert.equal(await b.saved("memory"), null);
    await b.page.evaluate(() => window.restoreStorage());
    await b.click("Sync now");
    await b.synced();
    await b.close();
    console.log(
      "Mid-download quota error, restored previous plan and retry passed",
    );
    await b.page.getByText("Before lunch", { exact: true }).waitFor();
    await b.page.getByText("11 reps", { exact: true }).first().waitFor();
    await b.click("Resume workout");
    await expect(b.page.locator(".tally b")).toHaveText("2");
    await b.click("Resume");
    await b.click("1 rep");
    await b.click("End workout");
    await b.click("End");
    await b.click("Log weight & effort");
    await b.page.getByLabel("Set 1 Bodyweight squats kg").fill("0");
    await b.page.getByLabel("Set 1 Bodyweight squats effort").selectOption("6");
    await b.click("Save set details");
    await b.page.getByText("Set details saved").waitFor();
    await b.click("Back to studio");
    await b.sync();
    await a.sync();
    await expect(a.button("Resume workout")).toHaveCount(0);
    const history = await a.saved("activity");
    assert.equal(history.length, 1);
    assert.equal(history[0].reps, 3);
    assert.deepEqual(history[0].exerciseReps, { 0: 3 });
    assert.equal(history[0].training[0].kg, 0);
    assert.equal(history[0].training[0].effort, 6);
    assert.equal(history[0].training[0].reps, 3);
    assert.equal(history[0].training[0].form, undefined);
    assert.equal(await a.saved("inProgress"), null);
    await a.page.reload();
    await a.click("Activity");
    await a.page.getByText("3 reps", { exact: true }).first().waitFor();
    await a.click("Studio");
    console.log(
      "Two independent devices · signed-in opt-in, plan, backup, paused reps, handoff, set effort, zero kg, Activity and reload passed",
    );

    // Both devices change the plan while disconnected. Each independently
    // records a workout. Only the colliding plan should require a decision.
    await a.context.setOffline(true);
    await b.context.setOffline(true);
    for (const [device, n] of [
      [a, 1],
      [b, 2],
    ]) {
      await device.click("Edit plan");
      for (let i = 0; i < n; i++)
        await device.click("Decrease Bodyweight squats");
      await device.click("Save workout");
      await device.click("Settings");
      await device.click("Start manually");
      await device.click("Begin set");
      await device.click("1 rep");
      await device.click("End workout");
      await device.click("End");
      await device.click("Back to studio");
    }
    await a.context.setOffline(false);
    await a.sync();
    assert.equal((await a.saved("sync")).data.plan.items[0].reps, 10);
    assert.equal((await b.saved("plan")).items[0].reps, 9);
    await b.context.setOffline(false);
    await b.account();
    await b.button("Keep this device’s version").waitFor();
    await b.click("Keep this device’s version");
    await b.synced();
    await b.close();
    assert.equal((await b.saved("sync")).data.plan.items[0].reps, 9);
    await a.sync();
    assert.equal((await a.saved("sync")).data.plan.items[0].reps, 9);
    assert.equal((await a.saved("plan")).items[0].reps, 9);
    const rows = await a.saved("activity");
    assert.equal(rows.length, 3);
    assert.equal(new Set(rows.map((row) => row.sessionId)).size, 3);
    assert.deepEqual(rows, await b.saved("activity"));
    console.log(
      "Offline additions, plan conflict, explicit resolution, history union and deduplication passed",
    );

    // A pause should sync even while its workout screen remains mounted.
    await a.click("Settings");
    await a.click("Start manually");
    await a.click("Begin set");
    await a.click("1 rep");
    await a.click("Pause");
    await expect
      .poll(async () => (await a.saved("sync"))?.data?.inProgress?.count)
      .toBe(1);
    await b.page.reload();
    await b.click("Resume workout");
    await expect(b.page.locator(".tally b")).toHaveText("1");
    await b.click("Resume");
    await b.click("1 rep");
    await b.click("End workout");
    await b.click("End");
    await b.click("Back to studio");
    await b.sync();
    await a.page.locator("header .brand").click();
    await a.sync();
    await expect(a.button("Resume workout")).toHaveCount(0);
    assert.equal((await a.saved("activity")).length, 4);
    assert.equal((await a.saved("activity"))[0].reps, 2);
    console.log(
      "Automatic pause checkpoint and second device resume without a manual upload passed",
    );

    await a.click("Rest today");
    await a.sync();
    await b.sync();
    await b.click("Undo rest day");
    await b.sync();
    await a.sync();
    await a.button("Start hands-free workout").waitFor();
    assert.equal(await a.saved("restDay"), null);
    await a.click("Settings");
    a.page.once("dialog", (d) => d.accept());
    await a.click("Clear activity");
    await a.click("Close");
    await a.sync();
    await b.sync();
    assert.deepEqual(await b.saved("activity"), []);
    await b.context.setOffline(true);
    await a.account();
    a.page.once("dialog", (d) => d.accept());
    await a.click("Delete synced copy");
    await expect(a.page.locator("#account-storage")).toContainText(
      "Server copy deleted",
    );
    await a.close();
    await b.context.setOffline(false);
    await b.account();
    await expect(b.page.locator("#account-storage")).toContainText(
      "Server copy deleted",
    );
    assert.equal(await b.saved("sync"), null);
    assert.equal((await b.saved("plan")).items[0].reps, 9);
    assert.deepEqual(errors, []);
    console.log(
      "Activity deletion, offline device deletion barrier, local copy preservation passed",
    );
  } finally {
    await a.context.close();
    await b.context.close();
  }
}
