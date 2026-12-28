import assert from "node:assert/strict";

// Both the Vite dev module and its production chunk expose these two exports.
// Only replace pose inference. The real Camera, angle tracker and session run.
export const vision = `
  export const FilesetResolver = { forVisionTasks() {} };
  export class GestureRecognizer {
    static createFromOptions() { return new GestureRecognizer(); }
    close() {}
    recognizeForVideo() {
      if (!window.commandGesture) return { gestures: [] };
      return {
        gestures: [[{ categoryName: window.commandGesture, score: 0.99 }]],
        handedness: [[{ categoryName: "Right" }]],
        landmarks: [Array.from({length:21}, (_,i) => ({x:0.5,y:i===4 && window.commandGesture==="Thumb_Down" ? .7 : .5}))]
      };
    }
  }
  export class PoseLandmarker {
    static POSE_CONNECTIONS = [];
    static createFromOptions() { return new PoseLandmarker(); }
    close() {}
    detectForVideo() {
      if (window.knee === null) return { landmarks: [] };
      const points = Array.from({length:33}, () => ({x:0,y:0,visibility:0}));
      const angle = window.knee * Math.PI / 180;
      points[23] = {x:.5-.2*Math.sin(angle),y:.5+.2*Math.cos(angle),visibility:1};
      points[25] = {x:.5,y:.5,visibility:1};
      points[27] = {x:.5,y:.7,visibility:1};
      // The same synthetic angle drives the elbow in the push-up scenario.
      points[11]=points[23]; points[13]=points[25]; points[15]=points[27];
      return { landmarks: [points] };
    }
  }
`;

export async function checkMovement(browser, app, viewport) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const button = (name) => page.getByRole("button", { name, exact: true });
  const click = (name) => button(name).click();
  const count = () => page.locator(".tally b").innerText();
  page.setDefaultTimeout(5000);
  try {
    await page.route("**/api/**", (route) => {
      errors.push("Unexpected API request");
      return route.abort();
    });
    await page.route(
      /\/(?:@mediapipe_tasks-vision|vision_bundle-[\w-]+)\.js(?:\?.*)?$/,
      (route) =>
        route.fulfill({ contentType: "text/javascript", body: vision }),
    );
    await page.addInitScript(() => {
      window.knee = 175;
      // The virtual clock advances faster than real-time canvas streaming.
      Object.defineProperty(
        HTMLVideoElement.prototype,
        "requestVideoFrameCallback",
        {
          value: undefined,
        },
      );
      Object.defineProperty(HTMLVideoElement.prototype, "currentTime", {
        get() {
          return performance.now() / 1000;
        },
      });
      navigator.mediaDevices.getUserMedia = async ({ video, audio }) => {
        if (!video || audio) throw Error("Unexpected microphone access");
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 360;
        const context = canvas.getContext("2d");
        const stream = canvas.captureStream(20);
        setInterval(() => context.fillRect(0, 0, 1, 1), 50);
        return stream;
      };
    });
    await page.clock.install({ time: new Date("2026-12-26T10:30:00Z") });
    await page.goto(app);
    await click("Voice guidance");
    await click("Settings");
    await click("Start manually");
    await click("Use camera to count");
    await page
      .locator(".camera span")
      .filter({ hasText: /Camera ready/ })
      .waitFor();
    await page.clock.pauseAt(new Date("2026-12-26T10:30:30Z"));
    async function hold(knee, ms = 480) {
      await page.evaluate((degrees) => {
        window.knee = degrees;
      }, knee);
      await page.clock.runFor(ms);
    }
    async function squat(depth = 75) {
      await hold(175);
      await hold(135, 240);
      await hold(depth);
      await hold(135, 240);
      await hold(175);
    }
    await squat();
    assert.equal(await count(), "0");
    // A movement started in preview cannot count in the live set.
    await hold(75);
    await click("Begin set");
    await hold(175);
    assert.equal(await count(), "0");
    // Losing sight mid-rep must discard the partial motion.
    await hold(75);
    await hold(null);
    await hold(175);
    assert.equal(await count(), "0");
    for (let i = 1; i <= 4; i++) {
      await squat(i === 4 ? 110 : 75);
      assert.equal(await count(), String(i));
    }
    const storage = (key) =>
      page.evaluate((k) => JSON.parse(localStorage.getItem("forma." + k)), key);
    assert.equal((await storage("inProgress")).camera, 4);
    // 175° to 75° on the first three reps; 175° to 110° on the fourth.
    const readings = await page
      .locator(".motion-summary .readings")
      .innerText();
    assert.match(readings, /65°/);
    assert.match(readings, /100° · /);
    assert.equal(await page.locator(".player .pace").count(), 0);
    await page.reload();
    await button("Resume").waitFor();
    assert.equal(await count(), "4");
    assert.equal(await page.locator("video").count(), 0);
    await click("Resume");
    assert.equal(await count(), "4");
    assert.equal(
      await page.locator(".count-sources").innerText(),
      "4 camera · 0 manual",
    );
    await click("Adjust workout");
    await page.getByLabel("Change my workout").fill("90 seconds");
    await page.getByRole("button", { name: "Send adjustment" }).click();
    await click("Use this finish");
    const adjusted = await storage("inProgress");
    assert.equal(adjusted.banked, 4);
    assert.equal(adjusted.camera, 4);
    assert.equal(adjusted.plan.rounds, 1);
    assert.equal(adjusted.plan.items[0].id, 0);
    assert.ok(adjusted.plan.items[0].reps <= 8);
    let manual = 0;
    for (const { reps } of adjusted.plan.items) {
      if (manual) await click("Skip rest");
      await click("Log all " + reps + (reps === 1 ? " rep" : " reps"));
      manual += reps;
    }
    await page
      .getByRole("heading", { name: "Adjusted workout complete" })
      .waitFor();
    assert.equal(
      await page.locator(".count-sources").innerText(),
      "4 camera · " + manual + " manual",
    );
    const logs = await storage("activity");
    assert.equal(await storage("inProgress"), null);
    assert.equal(logs.length, 1);
    assert.equal(logs[0].camera, 4);
    assert.equal(logs[0].banked, 4);
    assert.equal(logs[0].reps, 4 + manual);
    assert.equal(logs[0].complete, true);
    await click("Remember this finish");
    await page.getByLabel("What helped you get started?").fill("Late shift");
    await click("Save backup");
    assert.deepEqual((await storage("memory")).plan, adjusted.plan);
    assert.equal(
      (await storage("activity"))[0].memoryId,
      (await storage("memory")).id,
    );
    await page.clock.fastForward(86400000);
    await page.reload();
    await button("Coach me back").waitFor();
    await page.getByText(/Completed 1×/).waitFor();
    // Follow the first set with push-ups. Only two successive range changes
    // should produce a localized cue. Losing the view must remove it.
    await page.clock.resume();
    await page.getByLabel("Coaching language").selectOption("te-IN");
    await click("Settings");
    await click("Start manually");
    await click("Begin set");
    await click("Log all 12 reps");
    await click("Skip rest");
    await click("Use camera to count");
    await page.locator(".camera span").filter({ hasText: /Elbow/ }).waitFor();
    const time = await page.evaluate(() => Date.now());
    await page.clock.pauseAt(new Date(time + 10000));
    const utterances = [];
    await page.route("**/api/speak", (route) => {
      utterances.push(route.request().postDataJSON());
      return route.fulfill({
        status: 503,
        json: { error: "Offline speech test" },
      });
    });
    await click("Toggle voice cues");
    for (const angle of [75, 75, 75, 105]) await squat(angle);
    assert.equal(await page.locator(".pace").count(), 0);
    await squat(105);
    const cue = await page.locator(".pace").innerText();
    assert.match(cue, /చివరి/);
    await button("Rest 30 sec").waitFor();
    assert.ok(utterances.some((x) => x.text === cue && x.lang === "te-IN"));
    await hold(null);
    assert.equal(await page.locator(".pace").count(), 0);
    assert.equal(await count(), "5");
    await click("End workout");
    await click("End");
    assert.deepEqual(errors, []);
    console.log(
      viewport.width,
      "synthetic camera reps, reload and adjusted finish passed",
    );
  } finally {
    await page.close();
  }
}
