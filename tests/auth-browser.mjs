// Run after VITE_GOOGLE_SIGN_IN=1 npm run build. Only the Google button and
// signing authority are fake. Exercise the built UI, HTTP router and cookies.
import assert from "node:assert/strict";
import { once } from "node:events";
import { chromium, expect } from "@playwright/test";
import express from "express";
import { localWorkoutStore } from "../sync-store.mjs";
import { checkSync } from "./sync-browser.mjs";
import { generateKeyPair, SignJWT } from "jose";
import { createAuth, localSessions } from "../auth.mjs";

const app = express();
const workouts = localWorkoutStore(":memory:");
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://localhost:" + server.address().port;
const clientId = "123-browser-test.apps.googleusercontent.com";
const { privateKey, publicKey } = await generateKeyPair("RS256");
app.use(
  "/api/auth",
  createAuth({
    clientId,
    origin,
    secure: false,
    keys: publicKey,
    store: localSessions(),
    workouts,
  }),
);
app.use(express.static("dist"));
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || "chrome",
});
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 820 },
  });
  let subject = "member1",
    attempts = 0;
  async function simulateGoogle(context) {
    await context.exposeFunction("issueForTest", (nonce) =>
      new SignJWT({
        nonce,
        email: subject + "@example.invalid",
        email_verified: true,
        name: "Test Account",
      })
        .setProtectedHeader({ alg: "RS256" })
        .setIssuer("https://accounts.google.com")
        .setAudience(clientId)
        .setSubject(subject)
        .setIssuedAt()
        .setExpirationTime("5m")
        .sign(privateKey),
    );
    await context.route("https://accounts.google.com/gsi/client", (r) => {
      attempts++;
      if (attempts === 1) return r.abort();
      return r.fulfill({
        contentType: "text/javascript",
        body: `
      window.google={accounts:{id:{
        initialize(options){this.options=options},
        renderButton(el,settings){
          const {nonce, callback} = this.options;
          const b = document.createElement("button");
          b.innerText="Use test identity";
          b.onclick=async()=>{settings.click_listener();callback({credential:await window.issueForTest(nonce)})};
          el.append(b);
        }
      }}};
    `,
      });
    });
  }
  await simulateGoogle(context);
  const tab = await context.newPage(),
    other = await context.newPage();
  const errors = [];
  for (const page of [tab, other]) {
    page.on("pageerror", (e) => errors.push(e.name));
    page.setDefaultTimeout(5000);
    await page.goto(origin);
  }
  const button = (page, name) =>
    page.getByRole("button", { name, exact: true });
  const click = (name) => button(tab, name).click();
  const language = tab.getByLabel("Coaching language");
  const logged = async (yes) => {
    for (const page of [tab, other])
      await expect(
        button(page, yes ? "Your account" : "Sign in"),
      ).toBeVisible();
  };
  await logged(false);
  assert.equal(attempts, 0);
  await language.selectOption("te-IN");
  await click("Sign in");
  await click("Try again");
  await click("Use test identity");
  await logged(true);
  await expect(language).toHaveValue("en-IN");
  await language.selectOption("hi-IN");
  await tab.reload();
  await logged(true);
  await expect(language).toHaveValue("hi-IN");
  const session = (await context.cookies(origin + "/api/auth/session")).find(
    (c) => c.name === "forma-local-session",
  );
  assert.ok(session?.httpOnly && session.sameSite === "Strict");
  assert.ok(
    await tab.evaluate(
      () =>
        !document.cookie.includes("session") &&
        !/example\.invalid|credential|eyJhbG/.test(
          JSON.stringify(localStorage),
        ),
    ),
  );
  // Make a real paused workout for account one. No coaching API calls.
  await click("Voice guidance");
  await click("Settings");
  await click("Start manually");
  await click("Begin set");
  await click("1 rep");
  await tab.locator("header .brand").click();
  await expect(button(tab, "Resume workout")).toBeVisible();
  assert.ok(
    await tab.evaluate(
      () =>
        !localStorage.getItem("forma.inProgress") &&
        Object.keys(localStorage).some(
          (k) => k.startsWith("forma.user.") && k.endsWith(".inProgress"),
        ),
    ),
  );
  await click("Your account");
  await expect(tab.getByText("member1@example.invalid")).toBeVisible();
  await click("Sign out");
  await logged(false);
  await expect(language).toHaveValue("te-IN");
  await expect(button(tab, "Resume workout")).toHaveCount(0);
  assert.equal(
    (await context.cookies()).some((c) => c.name === "forma-local-session"),
    false,
  );
  subject = "member2";
  await click("Sign in");
  await click("Use test identity");
  await logged(true);
  await expect(language).toHaveValue("en-IN");
  await expect(button(tab, "Resume workout")).toHaveCount(0);
  await click("Your account");
  await expect(tab.getByText("member2@example.invalid")).toBeVisible();
  await click("Sign out");
  await logged(false);
  subject = "member1";
  await click("Sign in");
  await click("Use test identity");
  for (const page of [tab, other]) {
    await expect(button(page, "Resume")).toBeVisible();
    await expect(page.locator(".tally b")).toHaveText("1");
    await page.locator("header .brand").click();
  }
  await logged(true);
  await expect(language).toHaveValue("hi-IN");
  await context.clearCookies();
  await tab.reload();
  await logged(false);
  await expect(language).toHaveValue("te-IN");
  assert.deepEqual(errors, []);
  console.log(
    "Browser sign-in, retry, reload, cross-tab logout, guest/account isolation and cookie loss passed",
  );
  await context.close();
  await checkSync(browser, origin, simulateGoogle);
} finally {
  await browser.close();
  workouts.close();
  server.close();
}
