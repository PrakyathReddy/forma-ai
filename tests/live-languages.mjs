// Opt-in, paid Sarvam integration check. Only synthetic phrases enter the mic
// endpoint. No audio is saved, and no physical camera or microphone is used.
import assert from "node:assert/strict";
import { languages } from "../src/domain.ts";
import { buildBackup, durationSeconds } from "../src/backup.ts";
import { decimalDigits } from "../coach.mjs";

const app = new URL(process.env.FORMA_URL || "http://127.0.0.1:5180");
assert.ok(
  app.protocol === "http:" &&
    ["127.0.0.1", "localhost", "[::1]"].includes(app.hostname),
  "Run this check against a local Forma server.",
);

const samples = {
  "te-IN": ["నాకు తొంభై సెకన్లు మాత్రమే ఉన్నాయి. జంపింగ్ వద్దు.", /\p{Script=Telugu}/u],
  "hi-IN": ["मेरे पास सिर्फ़ नब्बे सेकंड हैं। कूदना नहीं है।", /\p{Script=Devanagari}/u],
  "ta-IN": [
    "எனக்குத் தொண்ணூறு வினாடிகள் மட்டுமே உள்ளன. குதிக்க வேண்டாம்.",
    /\p{Script=Tamil}/u,
  ],
  "kn-IN": [
    "ನನ್ನ ಬಳಿ ತೊಂಬತ್ತು ಸೆಕೆಂಡುಗಳು ಮಾತ್ರ ಇವೆ. ಜಿಗಿಯುವುದು ಬೇಡ.",
    /\p{Script=Kannada}/u,
  ],
  "bn-IN": [
    "আমার হাতে মাত্র নব্বই সেকেন্ড আছে। লাফ দেব না।",
    /\p{Script=Bengali}/u,
  ],
  "mr-IN": ["माझ्याकडे फक्त नव्वद सेकंद आहेत. उड्या नको.", /\p{Script=Devanagari}/u],
  "gu-IN": ["મારી પાસે ફક્ત નેવું સેકન્ડ છે. કૂદકા નહીં.", /\p{Script=Gujarati}/u],
  "ml-IN": [
    "എനിക്ക് തൊണ്ണൂറ് സെക്കൻഡ് മാത്രമേയുള്ളൂ. ചാട്ടം വേണ്ട.",
    /\p{Script=Malayalam}/u,
  ],
  "pa-IN": ["ਮੇਰੇ ਕੋਲ ਸਿਰਫ਼ ਨੱਬੇ ਸਕਿੰਟ ਹਨ। ਛਾਲਾਂ ਨਹੀਂ ਮਾਰਨੀਆਂ।", /\p{Script=Gurmukhi}/u],
  "od-IN": ["ମୋ ପାଖରେ ମାତ୍ର ନବେ ସେକେଣ୍ଡ ଅଛି। ଡେଇଁବି ନାହିଁ।", /\p{Script=Oriya}/u],
};
assert.deepEqual(
  Object.keys(samples).sort(),
  Object.keys(languages)
    .filter((k) => k !== "en-IN")
    .sort(),
);

// Removing jumping jacks leaves two distinct counts and one 30-second rest.
const base = {
  title: "Movement test",
  rounds: 1,
  items: [
    { id: 0, reps: 8 },
    { id: 2, reps: 10 },
    { id: 5, reps: 7 },
  ],
};
const prior = { seconds: 300, quiet: false, standing: false, avoid: [] };
const expected = { ...prior, seconds: 90, avoid: [2] };

async function post(action, payload) {
  const audio = action === "listen";
  const res = await fetch(new URL("/api/" + action, app), {
    method: "POST",
    headers: {
      "x-forma": "1",
      "content-type": audio ? "audio/wav" : "application/json",
    },
    body: audio ? payload : JSON.stringify(payload),
    redirect: "error",
    signal: AbortSignal.timeout(55000),
  });
  if (!res.ok) throw new Error(action + " HTTP " + res.status);
  if (action !== "speak") return res.json();
  const wav = Buffer.from(await res.arrayBuffer());
  assert.ok(
    wav.length > 1000 &&
      wav.toString("ascii", 0, 4) === "RIFF" &&
      wav.toString("ascii", 8, 12) === "WAVE" &&
      wav.includes("data"),
    "Invalid WAV",
  );
  return wav;
}

let passed = 0;
for (const [lang, [text, script]] of Object.entries(samples)) {
  const issues = [];
  let transcript;
  try {
    const wav = await post("speak", { text, lang });
    transcript = (await post("listen", wav)).text?.trim();
    assert.ok(transcript, "Empty transcript");
    const adjustment = await post("adjust", {
      lang,
      text: transcript,
      currentId: 0,
      prior,
      handsFree: true,
    });
    assert.equal(adjustment.kind, "adjust");
    assert.equal(adjustment.timed, true);
    assert.deepEqual(adjustment.limits, expected);
    assert.match(adjustment.reply, script);
  } catch (error) {
    issues.push(error.message);
  }
  // Test translation independently, even if speech recognition failed.
  try {
    const plan = buildBackup(base, expected);
    assert.equal(durationSeconds(plan), 90);
    assert.ok(plan.items.every((item) => item.id !== 2));
    const preview = await post("preview", { lang, plan });
    assert.match(preview.text.replace(/\p{Nd}/gu, ""), script);
    assert.deepEqual(decimalDigits(preview.text).match(/\d+/g), [
      "8",
      "7",
      "30",
    ]);
  } catch (error) {
    issues.push(error.message);
  }
  if (issues.length) {
    console.error(lang, issues.join(" · "), transcript || "(no transcript)");
  } else {
    passed++;
    console.log(lang, "OK");
  }
}
console.log(
  passed +
    "/" +
    Object.keys(samples).length +
    " synthetic speech, adjustment and preview checks passed",
);
if (passed !== Object.keys(samples).length) process.exitCode = 1;
