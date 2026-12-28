// Explicitly invoked. Runs real model and managed agent requests on synthetic data.
import assert from "node:assert/strict";
const app = process.env.FORMA_URL ?? "http://127.0.0.1:5180";
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(app))
  throw Error("Use a local server.");
async function request(path, body) {
  const r = await fetch(app + "/api/" + path, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(26000),
    headers: {
      "X-Forma": "1",
      "Content-Type": "application/json",
      origin: app,
    },
    body: JSON.stringify(body),
  });
  assert.equal(r.status, 200, path + " status " + r.status);
  return r.json();
}
for (const [lang, text, topic] of [
  ["en-IN", "Why does that matter?", "why"],
  ["en-IN", "How exactly should I do that?", "how"],
  ["te-IN", "అలా ఎందుకు చేయాలి?", "why"],
]) {
  assert.deepEqual(await request("explain", { lang, text }), { topic });
  console.log("Gemma follow-up passed", lang, topic);
}
const { order } = await request("prepare", {
  ids: [0, 2, 1, 6],
  priority: "view",
});
assert.equal(order[0], 0);
assert.equal(order[3], 2);
assert.deepEqual([...order].sort(), [0, 1, 2, 6]);
console.log("Cowork reduced the number of view changes.");
