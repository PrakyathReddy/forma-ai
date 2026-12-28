import assert from "node:assert/strict";
import test from "node:test";
import { addPreview } from "../preview.mjs";
import { languages } from "../src/domain.ts";

const plan = {
  title: "Private title",
  rounds: 2,
  items: [
    { id: 0, reps: 5 },
    { id: 1, reps: 8 },
  ],
};

async function preview(lang, ...translations) {
  const calls = [];
  let route;
  const app = { post: (_, handler) => (route = handler) };
  const client = {
    text: {
      async translate(args) {
        calls.push(args);
        return { translated_text: translations.shift() };
      },
    },
  };
  addPreview(app, client, {});
  const res = {
    code: 200,
    status(n) {
      this.code = n;
      return this;
    },
    json(data) {
      this.result = data;
    },
  };
  await route({ body: { lang, plan } }, res);
  return { ...res, calls };
}

test("native digits are accepted only when all counts match the confirmed sequence", async () => {
  for (const lang of Object.keys(languages).filter((l) => l !== "en-IN")) {
    const fmt = new Intl.NumberFormat(lang === "od-IN" ? "or-IN" : lang, {
      numberingSystem: {
        "te-IN": "telu",
        "hi-IN": "deva",
        "ta-IN": "tamldec",
        "kn-IN": "knda",
        "bn-IN": "beng",
        "mr-IN": "deva",
        "gu-IN": "gujr",
        "pa-IN": "guru",
        "ml-IN": "mlym",
        "od-IN": "orya",
      }[lang],
    });
    const text = [2, 5, 8, 30].map(fmt.format).join(" ");
    const { code, calls, result } = await preview(lang, text);
    assert.equal(code, 200, lang);
    assert.equal(result.text, text);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].target_language_code, lang);
    assert.equal(calls[0].numerals_format, "international");
    assert.doesNotMatch(calls[0].input, /Private/);
  }
});

test("retry malformed translations and reject extra or reordered counts in any script", async () => {
  const fallback = await preview("bn-IN", {}, "২ ৫ ৮ ৩০");
  assert.deepEqual(
    fallback.calls.map((args) => args.model),
    ["mayura:v1", "sarvam-translate:v1"],
  );
  assert.equal(fallback.result.text, "২ ৫ ৮ ৩০");
  const bad = await preview("ml-IN", "2 5 8 30 ൭", "൨ ൮ ൫ ൩൦");
  assert.equal(bad.code, 502);
  assert.equal(bad.result.text, undefined);
});

test("study translations use exact catalogue pairs and fail closed on wrong scripts", async () => {
  let handler,
    sent = [];
  const app = { post: (_, f) => (handler = f) };
  addPreview(
    app,
    {
      text: {
        translate: async ({ input }) => {
          sent.push(input);
          return { translated_text: "తెలుగు" };
        },
      },
    },
    {},
  );
  async function request(overrides) {
    const res = {
      status(n) {
        this.code = n;
        return this;
      },
      json(data) {
        this.body = data;
      },
    };
    await handler(
      {
        body: {
          kind: "illustration",
          name: "Dumbbell Squat",
          mistake: "Knees cave in",
          lang: "te-IN",
          ...overrides,
        },
      },
      res,
    );
    return res;
  }
  assert.equal((await request({ name: "Unknown" })).code, 400);
  assert.equal((await request({ mistake: "Private data" })).code, 400);
  assert.equal(sent.length, 0);
  assert.equal((await request({})).body.text, "తెలుగు");
  assert.equal((await request({ lang: "bn-IN" })).code, 502);
  assert.equal(sent.length, 3);
});
