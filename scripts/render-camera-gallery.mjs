// Render the live camera thumbnails from the same MIT-licensed local models
// and equipment as the interactive guides. Run with Node and existing Chrome.
// Keep the grid positions in sync with Photo.tsx. No remote assets or API.
import { writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { createServer } from "vite";
import { moves } from "../src/domain.ts";
import { studies } from "../src/study3d.ts";

const variants = moves.slice(studies.length);
const columns = 7;
if (!variants.length || variants.length > columns * columns)
  throw Error("Unexpected camera gallery size");
const vite = await createServer({
  envFile: false,
  server: { host: "127.0.0.1", port: 5194, hmr: false },
  logLevel: "error",
});
let browser;
try {
  await vite.listen();
  const url = vite.resolvedUrls.local[0];
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  await page.route("**/*", (r) =>
    r.request().url().startsWith(url) ? r.continue() : r.abort(),
  );
  // Avoid loading the app or sign-in on the drawing page.
  await page.route(url, (r) =>
    r.fulfill({ contentType: "text/html", body: "<!doctype html><body>" }),
  );
  await page.goto(url);
  const result = await page.evaluate(
    async ({ ids, columns }) => {
      const { openScene } = await import("/src/libraryScene.ts");
      const { libraryFile, parseCatalogue } =
        await import("/src/libraryData.ts");
      const signal = new AbortController().signal;
      const book = parseCatalogue(await libraryFile("catalog", signal));
      const size = 400;
      const sheet = document.createElement("canvas");
      sheet.width = sheet.height = size * columns;
      const c = sheet.getContext("2d");
      c.fillStyle = "#111713";
      c.fillRect(0, 0, sheet.width, sheet.height);
      for (const [index, id] of ids.entries()) {
        const canvas = document.createElement("canvas");
        canvas.style.cssText = "width:400px;height:310px";
        document.body.append(canvas);
        const model = await openScene(canvas, book, id, signal);
        model.draw(0.37, 0, false, 0);
        c.save();
        c.translate(
          (index % columns) * size,
          Math.floor(index / columns) * size,
        );
        const wash = c.createRadialGradient(200, 155, 0, 200, 155, 280);
        wash.addColorStop(0, "#35433a");
        wash.addColorStop(1, "#111713");
        c.fillStyle = wash;
        c.fillRect(0, 0, size, size);
        c.drawImage(canvas, 0, 12);
        c.restore();
        canvas.remove();
        model.dispose();
      }
      return sheet.toDataURL("image/jpeg", 0.88).split(",")[1];
    },
    { ids: variants.map((x) => x.slug), columns },
  );
  await writeFile(
    new URL("../public/camera-gallery.jpg", import.meta.url),
    Buffer.from(result, "base64"),
  );
  console.log(
    "Rendered",
    variants.length,
    "camera guides. See public/library/LICENSE.txt for model credits.",
  );
} finally {
  await browser?.close();
  await vite.close();
}
