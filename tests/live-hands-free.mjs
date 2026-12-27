// Optional paid test. Uses synthetic microphone clips and synthetic landmarks.
import { chromium } from "@playwright/test";
import { checkHandsFree } from "./handsFree.mjs";

const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || "chrome",
});
try {
  await checkHandsFree(
    browser,
    process.env.FORMA_URL || "http://127.0.0.1:5180",
    { width: 1280, height: 800 },
    true,
  );
} finally {
  await browser.close();
}
