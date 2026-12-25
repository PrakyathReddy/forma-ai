import assert from "node:assert/strict";
import { initial } from "../src/domain.ts";
import { buildBackup } from "../src/backup.ts";
import { coachInput, coachReply } from "../coach.mjs";

// Run with an isolated browser profile. All remote-model responses in this test
// are fixtures. Route them through the same server-side validation as production.
export async function checkHabits(browser, app, viewport) {
  const page = await browser.newPage({ viewport, timezoneId: "Asia/Kolkata" });
  page.setDefaultTimeout(5000);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const see = (text) => page.getByText(text, { exact: true }).first().waitFor();
  const storage = (key) =>
    page.evaluate((k) => JSON.parse(localStorage.getItem("forma." + k)), key);
  const ask = async (text) => {
    await page.getByLabel("Ask Forma").fill(text);
    await click("Send question");
    await see("Review backup");
  };
  const errors = [],
    requests = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const limits = { seconds: 180, quiet: true, standing: true, avoid: [2] };
  let audio = 0,
    uploads = 0;
  await page.route("**/api/*", async (route) => {
    const req = route.request(),
      endpoint = req.url().split("/").pop();
    if (endpoint === "coach") {
      const input = coachInput(req.postDataJSON());
      requests.push(input);
      const followup = input.text.includes("90");
      const output = coachReply(
        input,
        JSON.stringify({
          kind: "backup",
          reply: "A few gentle moves.",
          cue:
            input.context.mode === "comeback"
              ? "Unwanted rewrite"
              : "Late shift",
          limits:
            input.context.mode === "comeback"
              ? {}
              : followup
                ? { seconds: 90 }
                : limits,
        }),
      );
      return route.fulfill({ json: output });
    }
    if (endpoint === "speak") audio++;
    if (endpoint === "listen") uploads++;
    return route.abort();
  });
  await page.clock.setFixedTime(new Date("2026-12-26T05:00:00Z"));
  await page.goto(app);
  await click("Talk to Forma");
  await see("Listening… tap to send");
  await click("Settings");
  await click("Close");
  await see("Tap to speak");
  assert.equal(uploads, 0);
  await ask("Office ran late. Everyone is asleep. Standing only.");
  assert.equal(await storage("memory"), null);
  await ask("Actually just 90 seconds.");
  assert.equal(requests.at(-1).context.mode, "backup");
  assert.deepEqual(requests.at(-1).context.backup.limits, limits);
  await click("Review backup");
  await click("Save backup");
  await see("Late shift");
  const saved = await storage("memory");
  assert.deepEqual(saved.limits, { ...limits, seconds: 90 });
  assert.deepEqual(saved.plan, buildBackup(initial, saved.limits));
  await page.reload();
  await click("Start backup");
  await click("Begin set");
  await click("1 rep");
  await click("End workout");
  await click("End");
  await page.getByText(/· 1 rep$/).waitFor();
  await click("Back to studio");
  assert.equal((await storage("activity"))[0].complete, false);
  assert.equal(await page.getByText(/Completed 1×/).count(), 0);
  await click("Start backup");
  await click("Begin set");
  await click("Log all 7 reps");
  await click("Skip rest");
  await click("Log all 7 reps");
  await see("Backup complete");
  await click("Back to studio");
  await page.getByText(/Completed 1×/).waitFor();
  assert.deepEqual(await storage("plan"), initial);
  assert.equal(await storage("voice"), true);
  await page.clock.setFixedTime(new Date("2026-12-30T05:00:00Z"));
  await page.reload();
  await see("Welcome back");
  assert.equal(requests.length, 2);
  await click("Coach me back");
  await see("Review backup");
  const context = requests.at(-1).context;
  assert.equal(context.daysAway, 4);
  assert.equal(context.wins, 1);
  assert.equal(context.last.reps, 14);
  assert.ok(!context.backup.id && !context.last.date);
  await page.getByText(/completed this routine 1 time/).waitFor();
  assert.equal(audio, 0);
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await click("Clear reply");
  await click("Rest today");
  await see("Rest day");
  await page.reload();
  await see("Rest day");
  assert.equal((await storage("activity")).length, 2);
  await page.clock.setFixedTime(new Date("2026-12-31T05:00:00Z"));
  await page.reload();
  await see("Welcome back");
  await click("Edit backup");
  await page.getByLabel("When would this help?").fill("Change of venue");
  await click("Use once");
  await click("Begin set");
  await click("Log all 7 reps");
  await click("Skip rest");
  await click("Log all 7 reps");
  await click("Remember what worked");
  await click("Replace backup");
  await see("Change of venue");
  await page.getByText(/Completed 1×/).waitFor();
  assert.notEqual((await storage("memory")).id, saved.id);
  await click("Edit backup");
  page.once("dialog", (d) => d.accept());
  await click("Forget backup");
  await see("Plan a backup");
  assert.equal(await storage("memory"), null);
  assert.ok((await storage("activity")).every((l) => !l.memoryId));
  await click("Plan a backup");
  await click("Quiet");
  await click("Standing only");
  await click("Adjust with Forma");
  await page.getByPlaceholder("Adjust your backup…").waitFor();
  await ask("Actually 90 seconds.");
  assert.equal(requests.at(-1).context.backup.limits.quiet, true);
  assert.equal(requests.at(-1).context.backup.limits.standing, true);
  assert.equal(await storage("memory"), null);
  assert.equal(uploads, 0);
  assert.equal(audio, 0);
  assert.deepEqual(errors, []);
  console.log(
    viewport.width,
    "memory, mixed constraints, partial, repeat, comeback, rest, privacy passed",
  );
  await page.close();
}
