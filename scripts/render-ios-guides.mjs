// Export only the five selected local exercise guides for the iPhone studio.
// Motion and mesh attribution ships in the app alongside the resulting artwork.
import { mkdir, writeFile, copyFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { createServer } from "vite";
import { moves } from "../src/domain.ts";
const server = await createServer({
  envFile: false,
  server: { host: "127.0.0.1", port: 5196, hmr: false },
  logLevel: "error",
});
const output = new URL("../ios/Forma/", import.meta.url);
let browser;
try {
  await server.listen();
  const origin = server.resolvedUrls.local[0];
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({ deviceScaleFactor: 2 });
  await page.route("**/*", (r) =>
    r.request().url().startsWith(origin) ? r.continue() : r.abort(),
  );
  await page.route(origin, (r) =>
    r.fulfill({ contentType: "text/html", body: "<!doctype html><body>" }),
  );
  await page.goto(origin);
  // The exercise-specific camera angles show the action in a still frame.
  for (const [id, phase, angle] of [
    [0, 0.41, -45],
    [1, 0.18, -54],
    [6, 0.33, -46],
    [40, 0.4, -15],
    [48, 0.28, 7],
  ]) {
    const bytes = await page.evaluate(
      async ({ id, slug, phase, angle }) => {
        const canvas = document.createElement("canvas");
        canvas.style.cssText = "width:590px;height:540px";
        document.body.append(canvas);
        const signal = new AbortController().signal;
        let scene;
        if (id < 9) {
          const { figure } = await import("/src/study3d/geometry.ts");
          const { renderer } = await import("/src/study3d/renderer.ts");
          const asset = (name) =>
            fetch("/study3d/" + name + ".bin").then((r) => r.arrayBuffer());
          scene = renderer(
            canvas,
            id,
            figure(id, await asset("body"), await asset(slug)),
          );
        } else {
          const { openScene } = await import("/src/libraryScene.ts");
          const { parseCatalogue, libraryFile } =
            await import("/src/libraryData.ts");
          const catalog = parseCatalogue(await libraryFile("catalog", signal));
          scene = await openScene(canvas, catalog, slug, signal);
        }
        scene.draw(phase, angle, false, 0);
        const png = canvas.toDataURL("image/png");
        scene.dispose();
        canvas.remove();
        return png.split(",")[1];
      },
      { id, slug: moves[id].slug, phase, angle },
    );
    const folder = new URL("Assets.xcassets/move" + id + ".imageset/", output);
    await mkdir(folder, { recursive: true });
    await writeFile(
      new URL("figure.png", folder),
      Buffer.from(bytes, "base64"),
    );
    await writeFile(
      new URL("Contents.json", folder),
      JSON.stringify(
        {
          images: [{ filename: "figure.png", idiom: "universal", scale: "1x" }],
          info: { author: "xcode", version: 1 },
        },
        null,
        2,
      ) + "\n",
    );
  }
  for (const name of ["library", "study3d"]) {
    await copyFile(
      new URL("../public/" + name + "/LICENSE.txt", import.meta.url),
      new URL(name + "-license.txt", output),
    );
  }
} finally {
  await browser?.close();
  await server.close();
}
