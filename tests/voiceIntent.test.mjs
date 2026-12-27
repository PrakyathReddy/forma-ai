import test from "node:test";
import assert from "node:assert/strict";
import { voiceCommand } from "../src/voiceIntent.ts";

test("only short, affirmative replies can accept a spoken change", () => {
  for (const [kind, replies] of Object.entries({
    accept: [
      "Yes!",
      "Okay.",
      "OK",
      "O.K.",
      "Yes please",
      "సరే.",
      "ఓకే",
      "సరేనండి",
      "sare",
      "ठीक है।",
      "हाँ",
      "haan ji",
      "சரி",
      "ஆமாம்",
      "seri",
      "ಹೌದು",
      "ಸರಿ",
      "houdu",
    ],
    decline: ["No thanks.", "వద్దు", "kaadu", "नहीं।", "இல்லை", "ಬೇಡ"],
    resume: [
      "Continue.",
      "Keep going",
      "కొనసాగించండి",
      "जारी रखें",
      "தொடரவும்",
      "ಮುಂದುವರಿಸಿ",
    ],
    pause: [
      "Pause",
      "Hold on.",
      "Wait, yes",
      "ఆగండి",
      "ठहरो",
      "காத்திரு",
      "ಕಾಯಿರಿ",
    ],
    rest: [
      "take a break",
      "A short rest",
      "rest for 30 seconds",
      "30-second break",
      "బ్రేక్",
      "आराम",
      "ஓய்வு",
      "ವಿಶ್ರಾಂತಿ",
    ],
    mute: [
      "Stop listening.",
      "Turn off hands-free",
      "Mic off",
      "Mute please",
      "మైక్ ఆపండి",
      "बोलना बंद करो",
      "பேசாதே",
      "ಮಾತನಾಡಬೇಡಿ",
    ],
    uncertain: [
      "",
      "...",
      "Yes?",
      "Maybe",
      "Okay, no",
      "yes or no",
      "not yes",
      "not okay",
      "సరే, వద్దు",
      "Don't stop",
      "Do not stop!",
      "Don't continue",
      "stop వద్దు",
      "ఆపొద్దు",
    ],
  })) {
    for (const reply of replies) assert.equal(voiceCommand(reply), kind, reply);
  }
});

test("stop and discomfort take priority over approvals, muting, and adjustments", () => {
  for (const reply of [
    "Yes! Stop.",
    "okay, please stop here",
    "stop talking and stop the workout",
    "Sure, I’m done",
    "Yes, I feel dizzy",
    "Mute! My knee hurts.",
    "End workout",
    "Finish here.",
    "stop jumping, actually stop",
    "సరే, ఆపండి.",
    "కొంచెం నొప్పిగా ఉంది. ఇంకా ఒక నిమిషం",
    "aapandi",
    "रुकें",
    "हाँ लेकिन दर्द हो रहा है",
    "நிறுத்து",
    "சரி வலி",
    "ನಿಲ್ಲಿಸಿ",
    "ಹೌದು ನೋವು ಇದೆ",
  ])
    assert.equal(voiceCommand(reply), "stop", reply);
});

test("mixed replies and corrections cannot accept, start, or end a workout", () => {
  for (const reply of [
    "కొంచెం tired గా ఉంది. ఇంకో minute మాత్రమే ఉంది.",
    "అవును, ఇంకా 90 seconds మాత్రమే.",
    "Yes, but standing only.",
    "okay, no jumping",
    "no jumping",
    "stop jumping",
    "skip this",
    "మరో 10 seconds break",
    "Actually, 30 seconds.",
    "Can I finish the workout in one minute?",
  ])
    assert.equal(voiceCommand(reply), null, reply);
});

test("start, skip rest, repeat and finish are distinct local commands", () => {
  for (const [kind, replies] of Object.entries({
    resume: [
      "Start!",
      "Go",
      "Please skip the rest",
      "Skip rest.",
      "స్టార్ట్",
      "రెస్ట్ స్కిప్ చేయి",
      "शुरू",
      "ब्रेक छोड़ो",
      "தொடங்கு",
      "ஓய்வைத் தவிர்",
      "ಪ್ರಾರಂಭಿಸಿ",
      "ವಿಶ್ರಾಂತಿ ಬಿಟ್ಟುಬಿಡಿ",
    ],
    repeat: [
      "Again!",
      "Repeat",
      "Restart",
      "Reset",
      "Start over please",
      "Test again",
      "మళ్ళీ",
      "మళ్లీ",
      "మళ్లీ మొదలుపెట్టు",
      "फिर से।",
      "फिर से शुरू करो",
      "மீண்டும்",
      "மீண்டும் தொடங்கு",
      "ಮತ್ತೆ",
      "ಮತ್ತೆ ಪ್ರಾರಂಭಿಸಿ",
    ],
    stop: [
      "Done.",
      "Exit",
      "End test",
      "Finish this hand test",
      "Exit the test",
      "చాలు",
      "हो गया",
      "முடிந்தது",
      "ಮುಗಿಸಿ",
      "Repeat, actually stop",
      "Start over, my wrist hurts",
      "మళ్లీ వద్దు, ఆపండి",
    ],
    decline: ["No rest", "విరామం వద్దు", "ವಿಶ್ರಾಂತಿ ಬೇಡ"],
    uncertain: [
      "Again?",
      "Go?",
      "Restart or continue",
      "Yes, no, repeat",
      "Don't restart",
      "Do not skip rest",
      "Don't go",
      "I'm not done",
      "Don't exit the test",
    ],
  })) {
    for (const reply of replies) assert.equal(voiceCommand(reply), kind, reply);
  }
});

test("a qualified reply never restarts a test or skips a break", () => {
  for (const reply of [
    "Start after 10 seconds",
    "Again, but slowly",
    "Repeat the question",
    "Done with two reps",
    "Skip the rest of the workout",
    "మళ్లీ వద్దు",
    "फिर से नहीं",
    "மீண்டும் வேண்டாம்",
    "ಮತ್ತೆ ಬೇಡ",
  ]) {
    assert.ok([null, "uncertain"].includes(voiceCommand(reply)), reply);
  }
});
