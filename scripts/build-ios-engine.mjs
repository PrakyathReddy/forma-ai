// Bundle only local, deterministic movement and language logic for JavaScriptCore.
// No API credentials, browser modules or downloaded code enter this target.
import { build } from "vite";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
await build({
  root,
  configFile: false,
  envDir: false,
  publicDir: false,
  build: {
    outDir: "ios/Generated",
    emptyOutDir: false,
    target: "es2022",
    lib: {
      entry: "ios/engine/index.ts",
      name: "FormaEngine",
      formats: ["iife"],
      fileName: () => "Engine.js",
    },
  },
});
