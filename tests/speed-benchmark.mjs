// Deterministic stress test. Input angles and timestamps only, no footage.
import { jointSpeed } from "../src/jointSpeed.ts";
import assert from "node:assert/strict";
let seed = 20261229;
function noise() {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return (2 * seed) / 4294967296 - 1;
}
const stats = [];
for (const fps of [15, 24, 30, 60]) {
  const before = [],
    after = [];
  let eligible = 0;
  for (const slope of [-180, -90, 45, 120])
    for (let run = 0; run < 25; run++) {
      const meter = jointSpeed();
      let previous;
      for (let i = 0; i <= Math.floor(0.7 * fps); i++) {
        const t = (i * 1000) / fps + noise() * 3;
        const angle =
          (slope < 0 ? 155 : 20) + (slope * t) / 1000 + noise() * 1.5;
        const estimate = meter.read(angle, t);
        if (t >= 245) {
          eligible++;
          if (estimate !== undefined) {
            const naive =
              (1000 * Math.abs(angle - previous.angle)) / (t - previous.t);
            before.push(Math.abs(naive - Math.abs(slope)));
            after.push(Math.abs(estimate - Math.abs(slope)));
          }
        }
        previous = { angle, t };
      }
    }
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  assert.ok(after.length >= eligible * 0.95);
  assert.ok(mean(after) < mean(before));
  stats.push({
    fps,
    eligible,
    shown: after.length,
    adjacentMAE: +mean(before).toFixed(2),
    robustMAE: +mean(after).toFixed(2),
  });
}
console.table(stats);
