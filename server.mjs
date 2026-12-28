import express from "express";
import { SarvamAIClient } from "sarvamai";
import { createAuth, localSessions } from "./auth.mjs";
import { localWorkoutStore } from "./sync-store.mjs";
import { addApi } from "./api.mjs";

const app = express();
const client = process.env.SARVAM_API_KEY?.trim()
  ? new SarvamAIClient({
      apiSubscriptionKey: process.env.SARVAM_API_KEY.trim(),
    })
  : null;
const port = Number(process.env.PORT || 5180);
const production = process.argv.includes("--production");
app.use((req, res, next) => {
  res.set("Permissions-Policy", "camera=(self), microphone=(self)");
  if (!["127.0.0.1", "localhost", "[::1]"].includes(req.hostname))
    return res.sendStatus(403);
  next();
});
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.set({
    "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
  });
  next();
});
// Auth works offline from the coach and consumes no Sarvam credits.
app.use(
  "/api/auth",
  createAuth({
    clientId: process.env.GOOGLE_CLIENT_ID?.trim(),
    origin: ["http://127.0.0.1:" + port, "http://localhost:" + port],
    secure: false,
    store: localSessions(),
    workouts: process.env.GOOGLE_CLIENT_ID?.trim()
      ? localWorkoutStore()
      : undefined,
  }),
);
let budget = 60;
setInterval(() => (budget = 60), 60000).unref();
app.use("/api", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (
    req.method !== "POST" ||
    req.get("x-forma") !== "1" ||
    (req.get("origin") && req.get("origin") !== "http://" + req.get("host"))
  )
    return res.sendStatus(403);
  if (!client)
    return res.status(503).json({
      error: "Coach offline. Add SARVAM_API_KEY to .env and restart Forma.",
    });
  if (--budget < 0)
    return res
      .status(429)
      .json({ error: "Take a short break and try again in a minute." });
  next();
});

addApi(app, client, process.env.SARVAM_API_KEY?.trim());
if (production) app.use(express.static("dist"));
else {
  const { createServer } = await import("vite");
  const vite = await createServer({
    server: { middlewareMode: true, hmr: false },
    appType: "spa",
  });
  app.use(vite.middlewares);
}
app.listen(port, "127.0.0.1", () =>
  console.log("Forma AI · http://localhost:" + port),
);
