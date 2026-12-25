import test from "node:test";
import assert from "node:assert/strict";
import { initial } from "../src/domain.ts";
import { buildBackup } from "../src/backup.ts";
import {
  contextFor,
  dayOf,
  historyFor,
  sameBackup,
  validMemory,
} from "../src/memory.ts";
import { addPreview, instructions } from "../preview.mjs";

const limits = { seconds: 90, quiet: true, standing: true, avoid: [] };
const memory = {
  id: "saved",
  cue: "Late shift",
  limits,
  plan: buildBackup(initial, limits),
};
const date = new Date(2026, 11, 31, 23, 50).valueOf();
const done = {
  date,
  backup: true,
  complete: true,
  memoryId: memory.id,
  reps: 14,
};

test("calendar days span midnight and year end without treating a next-day visit as a gap", () => {
  const day = dayOf(new Date(2027, 0, 1, 0, 5).valueOf());
  assert.equal(historyFor([done], memory, day).daysAway, 1);
  assert.equal(historyFor([done], memory, day).returning, false);
  assert.equal(historyFor([done], memory, day + 1).returning, true);
  assert.equal(historyFor([], memory, day).returning, false);
});

test("memory must satisfy the actual constraints, and a different occasion isn't a repeat", () => {
  assert.ok(validMemory(memory));
  for (const bad of [
    null,
    {},
    { ...memory, plan: initial },
    { ...memory, cue: "x".repeat(101) },
    { ...memory, id: null },
  ])
    assert.equal(validMemory(bad), false);
  assert.ok(sameBackup(memory, structuredClone(memory)));
  assert.equal(sameBackup(memory, { ...memory, cue: "Before work" }), false);
});

test("only exact completions count. Comeback data excludes local ids, dates and raw history", () => {
  const partial = { ...done, reps: 3, complete: false, date: date + 5000 };
  const history = historyFor(
    [
      { ...done, date: date + 86400000 * 10 },
      partial,
      { ...done, memoryId: "old" },
      done,
    ],
    memory,
    dayOf(date) + 4,
  );
  assert.deepEqual(history.wins, [done]);
  assert.equal(history.last, partial);
  const res = contextFor("comeback", history, memory);
  assert.equal(res.daysAway, 4);
  assert.deepEqual(res.last, { reps: 3, backup: true, complete: false });
  assert.equal(res.wins, 1);
  assert.equal(
    contextFor("backup", history, memory, { ...memory, cue: "New" }).wins,
    0,
  );
  assert.ok(!("id" in res.backup));
  assert.equal(contextFor("studio", history, memory).last, undefined);
  assert.deepEqual(contextFor("studio", history, null), { mode: "studio" });
});

test("Sarvam preview transmits only exercise instructions and rejects changed counts", async () => {
  const plan = memory.plan;
  let run, code, result;
  const app = {
    post: (p, f) => {
      assert.equal(p, "/api/preview");
      run = f;
    },
  };
  const client = {
    text: {
      translate: async (args) => {
        assert.equal(args.input, instructions(plan));
        assert.ok(!args.input.includes(memory.cue));
        return { translated_text: "Wrong 99" };
      },
    },
  };
  addPreview(app, client, {});
  const res = {
    status: (n) => {
      code = n;
      return res;
    },
    json: (v) => {
      result = v;
    },
  };
  await run({ body: { plan, lang: "te-IN", cue: memory.cue } }, res);
  assert.equal(code, 502);
  assert.ok(result.error);
  await run({ body: { plan: initial, lang: "en-IN" } }, res);
  assert.equal(result.text, instructions(initial));
});

test("a second translator can preserve digits when the first spells out a count", async () => {
  let run, result;
  const attempts = [];
  const app = {
    post: (_, f) => {
      run = f;
    },
  };
  addPreview(
    app,
    {
      text: {
        translate: async ({ model, input }) => {
          attempts.push(model);
          return {
            translated_text:
              model === "mayura:v1" ? input.replace("7", "seven") : input,
          };
        },
      },
    },
    {},
  );
  await run(
    { body: { plan: memory.plan, lang: "kn-IN" } },
    {
      json: (v) => {
        result = v;
      },
    },
  );
  assert.equal(result.text, instructions(memory.plan));
  assert.deepEqual(attempts, ["mayura:v1", "sarvam-translate:v1"]);
});
