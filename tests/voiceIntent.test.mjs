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

test("new coaching languages recognize local and romanized controls offline", () => {
  for (const [intent, lines] of Object.entries({
    accept: [
      "হ্যাঁ।",
      "हो",
      "હા",
      "ശരി",
      "ਹਾਂ ਜੀ",
      "ହଁ",
      "thik ache",
      "thik aahe",
      "thik chhe",
      "sheri",
      "haanji",
      "thik achhi",
    ],
    decline: ["না", "नको", "ના", "വേണ്ട", "ਨਹੀਂ", "ନା"],
    resume: [
      "চালিয়ে যান",
      "पुढे चला",
      "ચાલુ રાખો",
      "തുടരൂ",
      "ਜਾਰੀ ਰੱਖੋ",
      "ଜାରି ରଖ",
      "shuru korun",
      "suru kara",
      "sharu karo",
      "thudangam",
      "shuru kro",
      "arambha kara",
    ],
    pause: [
      "অপেক্ষা করুন",
      "विराम",
      "રાહ જુઓ",
      "കാത്തിരിക്കൂ",
      "ਉਡੀਕੋ",
      "ଅପେକ୍ଷା କର",
      "opekkha korun",
      "viram",
      "raah juo",
      "kaathirikku",
      "udeeko",
      "apeksha kara",
    ],
    rest: ["বিশ্রাম", "विश्रांती", "આરામ", "വിശ്രമം", "ਆਰਾਮ", "ବିଶ୍ରାମ"],
    mute: [
      "মাইক বন্ধ করুন",
      "माईक बंद करा",
      "માઇક બંધ કરો",
      "മൈക്ക് നിർത്തൂ",
      "ਮਾਈਕ ਬੰਦ ਕਰੋ",
      "ମାଇକ୍ ବନ୍ଦ କରନ୍ତୁ",
      "ଚୁପ୍ ରୁହନ୍ତୁ",
      "chup ruha",
    ],
    repeat: [
      "আবার",
      "पुन्हा",
      "ફરી",
      "വീണ്ടും",
      "ਦੁਬਾਰਾ",
      "ଆଉ ଥରେ",
      "abar",
      "punha",
      "fari",
      "veendum",
      "fer",
      "au thare",
    ],
    stop: [
      "শেষ",
      "संपलं",
      "પૂરું",
      "മതി",
      "ਬੱਸ",
      "ସରିଲା",
      "thamun",
      "thamba",
      "roko",
      "nirthu",
      "ruko",
      "ruhantu",
    ],
    uncertain: [
      "থামবেন না",
      "थांबू नका",
      "રોકો નહીં",
      "നിർത്തരുത്",
      "ਨਾ ਰੁਕੋ",
      "ବନ୍ଦ କର ନାହିଁ",
    ],
  })) {
    for (const line of lines) assert.equal(voiceCommand(line), intent, line);
  }
});

test("stop and discomfort override yes, mute and code-switched changes", () => {
  for (const line of [
    "হ্যাঁ, থামুন।",
    "হাঁটুতে ব্যথা হচ্ছে",
    "মাথা ঘুরছে",
    "हो, थांबा",
    "गुडघा दुखतोय",
    "मला चक्कर येतेय",
    "હા, રોકો",
    "ઘૂંટણ દુખે છે",
    "ચક્કર આવે છે",
    "ശരി, നിർത്തൂ",
    "മുട്ടിൽ വേദന",
    "തല ചുറ്റുന്നു",
    "ਹਾਂ, ਰੁਕੋ",
    "ਗੋਡੇ ਵਿੱਚ ਦਰਦ ਹੈ",
    "ਮੈਨੂੰ ਚੱਕਰ ਆ ਰਹੇ ਹਨ",
    "ହଁ, ରୁହନ୍ତୁ",
    "ଆଣ୍ଠୁରେ ଯନ୍ତ୍ରଣା ହେଉଛି",
    "ମୁଣ୍ଡ ବୁଲୁଛି",
  ]) {
    assert.equal(voiceCommand("mute, " + line + ", 30 seconds"), "stop", line);
  }
});

test("a question or a mixed-language condition never confirms a change", () => {
  for (const line of ["হ্যাঁ", "हो", "હા", "ശരി", "ਹਾਂ", "ହଁ"]) {
    assert.equal(voiceCommand(line + "?"), "uncertain", line);
    assert.equal(voiceCommand(line + ", no jumping"), null, line);
  }
});

test("asking why the coach stopped is distinct from issuing a command", () => {
  for (const q of [
    "Why did you stop?",
    "Why do you stop when I pause?",
    "Why did you stop listening?",
    "Why did you pause?",
  ])
    assert.equal(voiceCommand(q), null);
  assert.equal(voiceCommand("Why did you stop? Actually stop now."), "stop");
  assert.equal(voiceCommand("Stop listening."), "mute");
});
