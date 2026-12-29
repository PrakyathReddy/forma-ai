import assert from "node:assert/strict";
import test from "node:test";
import { cueReview, cueFrames, explainEvidence } from "../src/cueEvidence.ts";
import {
  reviewAt,
  reviewFor,
  withPathCue,
  pathDetails,
  summaryFor,
} from "../src/cueEvidence.ts";
import { measurementNotes } from "../src/measurementNotes.ts";
import { cueExample, repExample } from "../src/repExample.ts";
import {
  confirmedChange,
  possibleChange,
  trainerComparison,
} from "../src/trainer.ts";
import { trainerCopy } from "../src/trainerCopy.ts";
import { comparable, appendTrial } from "../src/repInsights.ts";
import { evidencePrompts } from "../src/evidenceVoice.ts";
import { languages } from "../src/domain.ts";

test("why and progress stay with the cue, including a next rep with no peak", () => {
  const [first, cue, next] = cueExample();
  assert.equal(cueReview(undefined, first), undefined);
  const pending = cueReview(first, cue);
  assert.equal(pending.status, "pending");
  assert.equal(cueFrames(pending).paired, undefined);
  const review = cueReview(cue, next);
  assert.equal(review.status, "improved");
  assert.equal(review.cue, cue);
  assert.equal(review.next, next);
  assert.equal(next.metrics.biomechanics.window, undefined);
  const frames = cueFrames(review);
  assert.ok(cue.metrics.replay.frames.includes(frames.observed.frame));
  assert.ok(next.metrics.replay.frames.includes(frames.paired));
  assert.equal(cueReview(next, { ...next, number: 4 }), undefined);
  for (const lang of Object.keys(languages)) {
    const c = trainerCopy(lang),
      phrases = evidencePrompts(lang);
    assert.equal(explainEvidence("progress", lang, pending), phrases.pending);
    assert.equal(explainEvidence("progress", lang, review), c.better.pushup);
    assert.equal(explainEvidence("why", lang), phrases.unavailable);
    const why = explainEvidence("why", lang, review);
    assert.ok(why.includes(c.noticed.pushup));
    assert.ok(why.includes(c.better.pushup));
    assert.ok(!why.includes(c.fix.pushup));
    assert.doesNotMatch(why, /°|\p{N}/u);
    assert.ok((why + " " + c.resume).length < 650);
  }
});

test("the next unchanged rep gets no praise, and an interruption gets no comparison", () => {
  const [, cue, next] = cueExample();
  const repeated = cueReview(cue, { ...cue, number: 3 });
  assert.equal(repeated.status, "inconclusive");
  assert.equal(
    explainEvidence("progress", "en-IN", repeated),
    evidencePrompts("en-IN").inconclusive,
  );
  for (const patch of [{ set: 2 }, { id: 6 }, { number: 4 }])
    assert.equal(cueReview(cue, { ...next, ...patch }), undefined);
  const m = next.metrics;
  for (const metrics of [
    undefined,
    { ...m, biomechanics: undefined },
    { ...m, visibility: 79 },
    { ...m, side: "right" },
    { ...m, segment: Symbol() },
    { ...m, range: 0.5 * m.range },
    { ...m, replay: undefined },
    { ...m, biomechanics: { ...m.biomechanics, visibility: 77 } },
    {
      ...m,
      biomechanics: {
        ...m.biomechanics,
        direction: -cue.metrics.biomechanics.direction,
        degrees: 19,
      },
    },
  ]) {
    const review = cueReview(cue, { ...next, metrics });
    assert.equal(review.status, "unavailable");
    assert.equal(cueFrames(review).paired, undefined);
    assert.equal(
      explainEvidence("progress", "en-IN", review),
      evidencePrompts("en-IN").unavailable,
    );
  }
});

test("a checked voice pause can connect one cue without joining segments or reusing an old personal reference", () => {
  const [first, cue, next] = cueExample();
  const resumed = {
    ...next,
    reference: undefined,
    metrics: {
      ...next.metrics,
      segment: Symbol(),
      cueFrom: cue.metrics.segment,
    },
  };
  const result = appendTrial([first, cue], resumed).at(-1);
  assert.equal(result.reference, undefined);
  assert.equal(result.establishing, 1);
  assert.equal(comparable(cue, result), false);
  assert.equal(trainerComparison(cue, result).mechanics.state, "improved");
  assert.equal(cueReview(cue, result).status, "improved");
  assert.equal(
    trainerComparison({ ...cue, confirmedAt: undefined }, result),
    undefined,
  );
  assert.equal(
    cueReview(cue, {
      ...resumed,
      metrics: { ...resumed.metrics, cueFrom: Symbol() },
    }).status,
    "unavailable",
  );
});

test("missing evidence cannot invent a highlighted frame, even with a valid scalar result", () => {
  const [, cue, next] = cueExample();
  const review = cueReview(cue, next);
  const pair = cueFrames(review);
  delete pair.paired.points[27];
  assert.equal(cueFrames(review).paired, undefined);
  delete cue.metrics.biomechanics.window;
  assert.equal(cueFrames(review), undefined);
  assert.equal(review.status, "improved");
});

test("Inspect stays on the original cue even when the next rep triggers another one", () => {
  const [a, b, next] = cueExample();
  const three = appendTrial([a, b], { ...a, number: 3 });
  const four = appendTrial(three, { ...next, number: 4 });
  assert.equal(reviewAt(four, 1).status, "inconclusive");
  const pinned = reviewAt(four, 2, 1);
  assert.equal(pinned.cue, b);
  assert.equal(pinned.next, four[2]);
  assert.equal(pinned.status, "inconclusive");
  assert.equal(reviewAt(four, 2).status, "improved");
  assert.equal(reviewAt(four, 2).next, four[3]);
  assert.equal(reviewAt(four, 3, 1).cue, four[2]);
  assert.match(
    Object.fromEntries(measurementNotes(four[3]))["Form check"],
    /pattern eased/,
  );
});

test("a lowering cue explains its own measured interval and a change in time, even without a second joint check", () => {
  for (const id of [0, 1, 5, 6, 7]) {
    const [a, b] = repExample(id);
    const cue = withPathCue(a);
    const first = reviewFor(undefined, cue);
    const next = reviewFor(cue, b);
    assert.equal(first.status, "pending");
    assert.equal(next.path, "lower");
    const played = { trial: cue, topic: "path" };
    const diff = trainerComparison(cue, b);
    const clip = possibleChange(cue, undefined, "en-IN");
    assert.ok(clip);
    assert.equal(confirmedChange(cue, b, played, diff, "en-IN"), clip);
    assert.equal(confirmedChange(cue, b, undefined, diff, "en-IN"), undefined);
    assert.equal(
      confirmedChange(cue, b, played, { resolved: "smooth" }, "en-IN"),
      undefined,
    );
    assert.equal(
      confirmedChange(
        cue,
        { ...b, metrics: { ...b.metrics, visibility: 79 } },
        played,
        diff,
        "en-IN",
      ),
      undefined,
    );
    const { from, to } = pathDetails(first);
    assert.equal(from, id < 2 ? 0 : a.metrics.liftMs + a.metrics.holdMs);
    assert.equal(to - from, a.metrics.lowerMs);
    assert.equal(next.status, "improved");
    assert.deepEqual(summaryFor(next), { path: "lower", status: "improved" });
    assert.match(explainEvidence("why", "en-IN", first), /less time/);
    assert.match(
      explainEvidence("progress", "en-IN", next),
      /slowed the lowering/,
    );
    assert.equal(
      reviewFor(cue, { ...b, metrics: { ...b.metrics, segment: Symbol() } })
        .status,
      "unavailable",
    );
    assert.equal(
      reviewFor(cue, { ...b, metrics: { ...b.metrics, fullRange: undefined } })
        .status,
      "unavailable",
    );
    assert.equal(
      reviewFor(cue, { ...b, metrics: { ...b.metrics, visibility: 79 } })
        .status,
      "unavailable",
    );
    assert.equal(withPathCue(a, { mechanics: {} }).pathCue, undefined);
    assert.equal(withPathCue(a, { resolved: "return" }).pathCue, undefined);
  }
});

test("a missing secondary joint cannot turn a different path improvement into a successful correction", () => {
  const [, cue, next] = cueExample();
  const other = {
    ...next,
    metrics: { ...next.metrics, biomechanics: undefined },
  };
  assert.equal(
    reviewFor({ ...cue, metrics: { ...cue.metrics, focus: "lower" } }, other)
      .status,
    "unavailable",
  );
  const broken = { ...cue, metrics: { ...cue.metrics, replay: undefined } };
  assert.equal(reviewFor(broken, next), undefined);
});
