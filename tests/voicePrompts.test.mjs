import { cues } from "../src/sessionCopy.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { handTestId, initial, languages, moves } from "../src/domain.ts";
import { prompts } from "../src/voicePrompts.ts";
import { voiceCommand } from "../src/voiceIntent.ts";
import { adjustedFinish, record, startWorkout } from "../src/workout.ts";

test("hand prompts speak the actual count before and after changing the target", () => {
  const start = startWorkout({
    title: "Hand test",
    rounds: 1,
    items: [{ id: handTestId, reps: 3 }],
  });
  const one = record(start, "camera");
  const two = record(one, "camera");
  const shorter = adjustedFinish(
    one,
    [{ id: handTestId, reps: 1 }],
    one.limits,
  );
  for (const lang of Object.keys(languages)) {
    const { question } = prompts(lang);
    for (const [reason, work, counts] of [
      ["handStart", start, [3]],
      ["handContinue", one, [1, 2]],
      ["handContinue", two, [2, 1]],
      ["handContinue", shorter, [1, 1]],
      ["handAgain", record(shorter, "camera"), [2]],
      ["handAgain", record(two, "camera"), [3]],
    ]) {
      const line = question(reason, work);
      assert.deepEqual(line.match(/\d+/g)?.map(Number), counts, line);
      assert.doesNotMatch(line, /undefined|squats/);
    }
  }
});

test("the post-rest prompt asks for readiness for the actual next exercise", () => {
  const next = { ...record(startWorkout(initial), "all"), rest: 0 };
  for (const lang of Object.keys(languages)) {
    const { question } = prompts(lang);
    const line = question("afterRest", next);
    const ready = question("ready", next);
    assert.ok(line.endsWith(ready) && line.length > ready.length, line);
    assert.doesNotMatch(line, /undefined/);
  }
});

test("every phrase the hand test teaches is recognized locally", () => {
  for (const [lang, start, yes, pause, again, stop] of [
    ["en-IN", "start", "yes", "pause", "again", "done"],
    ["te-IN", "స్టార్ట్", "సరే", "ఆగండి", "మళ్లీ", "ఆపండి"],
    ["hi-IN", "शुरू", "हाँ", "ठहरो", "फिर से", "रुकिए"],
    ["ta-IN", "தொடங்கு", "சரி", "காத்திரு", "மீண்டும்", "நிறுத்து"],
    ["kn-IN", "ಪ್ರಾರಂಭಿಸಿ", "ಹೌದು", "ಕಾಯಿರಿ", "ಮತ್ತೆ", "ನಿಲ್ಲಿಸಿ"],
    ["bn-IN", "শুরু", "হ্যাঁ", "অপেক্ষা করুন", "আবার", "থামুন"],
    ["mr-IN", "सुरू करा", "हो", "विराम", "पुन्हा", "थांबा"],
    ["gu-IN", "શરૂ કરો", "હા", "રાહ જુઓ", "ફરી", "રોકો"],
    ["ml-IN", "തുടങ്ങാം", "ശരി", "കാത്തിരിക്കൂ", "വീണ്ടും", "നിർത്തൂ"],
    ["pa-IN", "ਸ਼ੁਰੂ ਕਰੋ", "ਹਾਂ", "ਉਡੀਕੋ", "ਫਿਰ", "ਰੁਕੋ"],
    ["od-IN", "ଆରମ୍ଭ କର", "ହଁ", "ଅପେକ୍ଷା କର", "ଆଉ ଥରେ", "ରୁହନ୍ତୁ"],
  ]) {
    const p = prompts(lang);
    for (const [line, cue, intent] of [
      [p.handStart(3), start, "resume"],
      [p.handContinue(2, 1), yes, "accept"],
      [p.handContinue(2, 1), pause, "pause"],
      [p.handAgain(3), again, "repeat"],
      [p.handAgain(3), stop, "stop"],
    ]) {
      assert.ok(line.includes(cue), lang + " missing " + cue);
      assert.equal(voiceCommand(cue), intent, lang + " " + cue);
    }
  }
});

test("localized voice reviews preserve completed reps, rest and proposed work", () => {
  const original = record(record(startWorkout(initial), "camera"), "camera");
  const finish = adjustedFinish(
    { ...original, rest: 10 },
    [{ id: 0, reps: 3 }],
    original.limits,
  );
  for (const lang of Object.keys(languages)) {
    const p = prompts(lang);
    const proposal = p.review(finish);
    assert.ok(proposal.includes(p.moves[0]), lang);
    assert.deepEqual(proposal.match(/\d+/g).map(Number), [2, 10, 3], proposal);
    if (lang !== "en-IN") {
      assert.doesNotMatch(proposal, /[A-Za-z]/u, lang);
      assert.doesNotMatch(
        p.manual + p.clarify + p.resting(10) + p.complete(3),
        /[A-Za-z]/u,
        lang,
      );
    }
  }
});

test("all added variants keep their full equipment name and speak the exact one-rep proposal", () => {
  for (let id = 9; id < moves.length; id++) {
    const { name } = moves[id];
    const work = startWorkout({
      title: name.slice(0, 40),
      rounds: 1,
      items: [{ id, reps: 1, kg: 12 }],
    });
    for (const lang of Object.keys(languages)) {
      const p = prompts(lang);
      for (const line of [
        p.review(work),
        p.question("ready", work),
        p.question("afterRest", work),
        cues[lang][id],
      ]) {
        assert.ok(line.includes(name), lang + " missing " + name);
        assert.doesNotMatch(line, /undefined|12 kg/);
        if (lang !== "en-IN") assert.match(line, /[^\x00-\x7F]/u);
      }
      if (lang === "en-IN")
        assert.ok(p.review(work).includes("one rep of " + name));
    }
    assert.equal(voiceCommand("Stop doing " + name), null, name);
    assert.equal(
      voiceCommand("Stop doing " + name + " and end the workout"),
      "stop",
      name,
    );
    assert.equal(
      voiceCommand("Stop doing " + name + " because it hurts"),
      "stop",
      name,
    );
  }
});
