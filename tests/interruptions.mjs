import assert from "node:assert/strict";

export async function checkInterruptions(browser, app, viewport) {
  const page = await browser.newPage({ viewport });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const see = (text) => page.getByText(text, { exact: true }).first().waitFor();
  const state = (key) =>
    page.evaluate((k) => JSON.parse(localStorage.getItem("forma." + k)), key);
  const send = async (text) => {
    await page.getByLabel("Change my workout").fill(text);
    await click("Send adjustment");
  };
  const errors = [],
    skipped = [];
  let uploads = 0,
    spoken = 0;
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(6000);
  await page.route("**/api/**", (route) => {
    const r = route.request();
    if (r.url().endsWith("/adjust")) {
      const { text, prior, currentId } = r.postDataJSON();
      if (text === "skip this") {
        skipped.push(currentId);
        return route.fulfill({
          json: {
            kind: "adjust",
            reply: "Check your changes.",
            timed: false,
            limits: { ...prior, avoid: [...prior.avoid, currentId] },
          },
        });
      }
      const kind =
        text === "stop" ? "stop" : text === "rest" ? "rest" : "adjust";
      return route.fulfill({
        json: {
          kind,
          reply: kind === "stop" ? "Stop here." : "Check your changes.",
          timed: kind === "adjust",
          limits:
            kind === "adjust"
              ? { ...prior, seconds: 90, quiet: true, avoid: [2] }
              : prior,
        },
      });
    }
    if (r.url().endsWith("/listen")) {
      uploads++;
      return route.fulfill({ json: { text: "skip this" } });
    }
    if (r.url().endsWith("/speak")) spoken++;
    return route.fulfill({
      status: 503,
      json: { error: "Audio unavailable." },
    });
  });
  try {
    await page.clock.setFixedTime(new Date("2026-12-26T10:00:00Z"));
    await page.goto(app);
    await click("Settings");
    await click("Start manually");
    await click("Toggle voice cues");
    await click("Begin set");
    await click("1 rep");
    await click("Adjust workout");
    await click("Speak to Forma");
    await see("Listening… tap to send");
    await click("Settings");
    await click("Close");
    await click("Resume");
    assert.equal(uploads, 0);
    await click("Adjust workout");
    // A recorder can stop itself before the device's ended event arrives.
    // Neither signal alone authorizes sending a partial clip.
    await page.evaluate(() => {
      const start = MediaRecorder.prototype.start;
      MediaRecorder.prototype.start = function (...args) {
        window.recorder = this;
        return start.apply(this, args);
      };
    });
    for (const event of ["ended", "stop"]) {
      await click("Speak to Forma");
      await see("Listening… tap to send");
      await page.evaluate((event) => {
        const rec = window.recorder;
        if (event === "stop") rec.stop();
        else rec.stream.getAudioTracks()[0].dispatchEvent(new Event("ended"));
      }, event);
      await see("Microphone disconnected. Try again or type below.");
      assert.equal(
        await page.evaluate(() => window.recorder.stream.active),
        false,
      );
      assert.equal(uploads, 0);
    }
    await send("skip this");
    const firstMove = page.locator(".review-change .row span").first();
    await firstMove.filter({ hasText: /^Push-ups$/ }).waitFor();
    await click("Speak to Forma");
    await see("Listening… tap to send");
    await click("Stop recording");
    await firstMove.filter({ hasText: /^Reverse lunges$/ }).waitFor();
    assert.deepEqual(skipped, [0, 1]);
    assert.equal(uploads, 1);
    assert.equal((await state("inProgress")).adapted, false);
    await click("Back to paused workout");
    await click("Adjust workout");
    await send("90 seconds, quiet please");
    await see("Use this finish");
    assert.equal((await state("inProgress")).adapted, false);
    await page.clock.setFixedTime(new Date("2026-12-26T10:01:00Z"));
    await click("Recalculate for time left");
    await click("Use this finish");
    const w = await state("inProgress");
    assert.equal(w.banked, 1);
    assert.equal(w.plan.items.length, 1);
    assert.ok(w.plan.items[0].reps <= 7);
    assert.equal(w.deadline, new Date("2026-12-26T10:01:30Z").getTime());
    await click("1 rep");
    await page.reload();
    await click("Resume");
    await page.clock.setFixedTime(new Date("2026-12-26T10:01:31Z"));
    await click("Finish here");
    await click("End workout");
    await click("Go back");
    await click("Finish here");
    await click("End");
    await see("Workout ended");
    const [l] = await state("activity");
    assert.equal(l.complete, false);
    assert.equal(l.reps, 2);
    assert.equal(l.banked, 1);
    assert.equal(spoken, 0);
    assert.equal(await state("inProgress"), null);
    await click("Back to studio");
    await click("Settings");
    await click("Start manually");
    await click("Toggle voice cues");
    await click("Begin set");
    await click("1 rep");
    await page.reload();
    await click("Resume");
    await click("Adjust workout");
    await send("rest");
    await see("Stay paused for as long as you need.");
    assert.equal(spoken, 0);
    await click("Toggle voice cues");
    await send("stop");
    await see("Voice unavailable. Read the reply below.");
    await see("Stop here.");
    await click("Finish here");
    await click("End");
    await click("Back to studio");
    assert.deepEqual(
      (await state("activity")).map((l) => l.reps),
      [1, 2],
    );
    assert.equal(spoken, 1);
    assert.deepEqual(errors, []);
    console.log(
      viewport.width,
      "mic cancellation and disconnect, reviewed exercise swaps, timeout, rest and stop passed",
    );
  } finally {
    await page.close();
  }
}
