// Used on both sides of /api/adjust. A model may suggest changes, but only
// these exact, local replies can authorize the proposal that was just spoken.
export type VoiceCommand =
  | "stop"
  | "pause"
  | "accept"
  | "decline"
  | "resume"
  | "repeat"
  | "rest"
  | "mute"
  | "uncertain";

// Match whole phrases across scripts. JS \b only treats ASCII as word characters.
function phrases(list: string) {
  return new Set(list.split("|").map((s) => s.normalize("NFKC")));
}
const accept = phrases(
  "yes|yeah|yep|okay|ok|o k|all right|alright|go ahead|do it|let us do it|lets do it|i agree|i accept|confirm|" +
    "అవును|అవునండి|సరే|సరే అండి|సరేనండి|ఓకే అండి|ఓకే|ఓకె|అలాగే|avunu|avunandi|sare|sarey|sare andi|alage|" +
    "हाँ|हां|हाँ जी|हां जी|जी हाँ|जी हां|ठीक है|ओके|haan|han|haan ji|theek hai|thik hai|ha ji|" +
    "ஆம்|ஆமாம்|ஆமா|சரி|சரிங்க|ஓகே|ஆமாங்க|aam|aama|aamam|sari|seri|" +
    "ಹೌದು|ಸರಿ|ಓಕೆ|ಆಯ್ತು|ಹೌದೂ|haudu|houdu|aytu",
);
const decline = phrases(
  "no|nope|no thanks|no thank you|not now|no break|no rest|విరామం వద్దు|ವಿಶ್ರಾಂತಿ ಬೇಡ|వద్దు|వొద్దు|కాదు|లేదు|vaddu|oddu|kaadu|kadu|ledu|" +
    "नहीं|नही|ना|नहीं चाहिए|nahi|nahin|இல்லை|இல்ல|வேண்டாம்|வேணாம்|illai|vendam|venam|ಇಲ್ಲ|ಬೇಡ|ಬೇಡಾ|beda|illa",
);
const resume = phrases(
  "continue|resume|keep going|im ready|i am ready|ready|lets continue|start|go|lets start|skip rest|skip the rest|skip break|skip the break|" +
    "కొనసాగించు|కొనసాగించండి|కొనసాగిద్దాం|కంటిన్యూ|కంటిన్యూ చేయి|కంటిన్యూ చేయండి|continue chey|konasaginchu|స్టార్ట్|స్టార్ట్ చేయి|మొదలుపెట్టు|మొదలుపెట్టండి|మొదలుపెడదాం|గో|రెస్ట్ స్కిప్ చేయి|విరామం దాటవేయి|" +
    "जारी रखो|जारी रखें|फिर शुरू करो|चालू करो|कंटिन्यू|jaari rakho|jari rakho|शुरू|शुरु|शुरू करो|शुरू करें|स्टार्ट|गो|आराम छोड़ो|ब्रेक छोड़ो|shuru|shuru karo|" +
    "தொடரவும்|தொடருங்கள்|தொடரு|தொடரலாம்|thodaru|தொடங்கு|தொடங்குங்கள்|தொடங்கலாம்|ஸ்டார்ட்|கோ|ஓய்வைத் தவிர்|தொடங்கவும்|thodangu|" +
    "ಮುಂದುವರಿಸಿ|ಮುಂದುವರೆಸಿ|ಮುಂದುವರಿಸು|munduvarisi|ಪ್ರಾರಂಭಿಸಿ|ಪ್ರಾರಂಭಿಸು|ಶುರು ಮಾಡಿ|ಆರಂಭಿಸಿ|ಸ್ಟಾರ್ಟ್|ಗೋ|ವಿಶ್ರಾಂತಿ ಬಿಟ್ಟುಬಿಡಿ|prarambhisi",
);
const repeat = phrases(
  "again|repeat|restart|reset|start over|one more time|test again|repeat the test|restart the test|reset the test|" +
    "మళ్లీ|మళ్ళీ|మరోసారి|ఇంకోసారి|మళ్లీ చేద్దాం|మళ్లీ మొదలుపెట్టు|రిపీట్|రీస్టార్ట్|రీసెట్|malli|malli cheddam|" +
    "फिर से|एक बार और|दोहराओ|दोहराएँ|फिर से शुरू करो|रिपीट|रीस्टार्ट|रीसेट|phir se|fir se|" +
    "மீண்டும்|மறுபடியும்|மறுபடி|இன்னொரு முறை|மீண்டும் தொடங்கு|ரிபீட்|ரீஸ்டார்ட்|ரீசெட்|meendum|" +
    "ಮತ್ತೆ|ಮತ್ತೊಮ್ಮೆ|ಇನ್ನೊಮ್ಮೆ|ಮತ್ತೆ ಪ್ರಾರಂಭಿಸಿ|ರಿಪೀಟ್|ರೀಸ್ಟಾರ್ಟ್|ರೀಸೆಟ್|matte|mattomme",
);
const done = phrases(
  "done|all done|finished|thats it|చాలు|అయిపోయింది|ముగించు|ముగించండి|డన్|chaalu|" +
    "बस|हो गया|खत्म करो|ख़त्म करो|डन|ho gaya|முடிந்தது|முடி|போதும்|டன்|podhum|ಮುಗಿದಿದೆ|ಮುಗಿಸಿ|ಸಾಕು|ಡನ್|saaku",
);

export const symptom =
  /\b(pains?|painful|hurt(?:s|ing)?|dizzy|dizziness|light[- ]?headed|faint(?:ing)?|injur(?:y|ed)|sick|cant breathe|cannot breathe|noppi|noppiga|dard|chakkar|novu)\b|నొప్పి|నొప్పు|దెబ్బ|తల ?తిరుగ|दर्द|चक्कर|வலி|தலை ?சுற்ற|ನೋವ|ನೋಯ|ತಲೆ ?ಸುತ್ತ/u;
const stop =
  /(?:^| )(?:stop|i(?:m| am) done|ఆపు|ఆపండి|ఆపేయ్|ఆపేయి|ఆపేద్దాం|ఆపేయండి|ఆపెయ్|స్టాప్|aapu|aapandi|aapey|रुको|रुकिए|रुकें|रुक जाओ|बंद करो|रोक दो|स्टॉप|ruko|ruk jao|band karo|நிறுத்து|நிறுத்தவும்|நிறுத்துங்கள்|நிறுத்துங்க|ஸ்டாப்|niruthu|niruthunga|ನಿಲ್ಲಿಸಿ|ನಿಲ್ಲಿಸು|ಸ್ಟಾಪ್|nillisi|nillisu)(?: |$)/u;
const endSession =
  /^(?:(?:yes|no|okay|please|lets|can we|i want to|i need to) )*(?:end|finish|exit)(?: (?:it|this|(?:the |this |my )?(?:workout|session|(?:hand )?test)))?(?: now| here)?(?: please)?$/u;
const mute =
  /(?:^| )(?:mute|quiet|silence|go silent|no voice|dont speak|dont talk|(?:turn|switch) off (?:the )?(?:mic|microphone|voice|hands free)|(?:mic|microphone|voice|hands free) off|మ్యూట్|మాట్లాడకు|మైక్ ఆఫ్|म्यूट|चुप रहो|बोलना बंद|பேசாதே|மியூட்|ಮ್ಯೂಟ್|ಮಾತನಾಡಬೇಡಿ)(?: |$)/u;
const pause =
  /(?:^| )(?:pause|hold on|wait|ఆగు|ఆగండి|పాజ్|aagu|aagandi|ठहरो|पॉज़|பொறு|காத்திரு|ತಡಿ|ಕಾಯಿರಿ)(?: |$)/u;
const shortRest =
  /^(?:i need |can i have |take |give me )?(?:a )?(?:short |quick |(?:30|thirty) seconds? )?(?:rest|break)(?: now| here| for (?:30|thirty) seconds?)?$|^(?:విరామం|విశ్రాంతి|బ్రేక్|రెస్ట్|ब्रेक|आराम|aaram|ஓய்வு|பிரேக்|ವಿಶ್ರಾಂತಿ|ಬ್ರೇಕ್)$/u;

export function voiceCommand(text: string): VoiceCommand | null {
  const words = text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[’'\u200c\u200d]/gu, "")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
  if (!words) return "uncertain";
  if (symptom.test(words)) return "stop";

  // Remove requests to stop the microphone or a movement before deciding
  // whether the speaker also asked to end their entire session.
  const muted = words.replace(
    /\bstop (?:recording|listening|speaking|talking|the mic|hands free)\b|माइक बंद करो|बोलना बंद करो|మైక్ ఆపు|మైక్ ఆపండి/gu,
    "mute",
  );
  const targets = muted.replace(
    /\bstop (?:doing )?(?:jump(?:ing|s)?|squats?|push ?ups?|lunges?|high knees|arm raises?)\b/gu,
    "",
  );
  const unnegated = targets.replace(
    /\b(?:dont|don t|do not|not|never|wont|shouldnt|should not|dont want to|do not want to) (?:stop|end|finish|pause|resume|continue|mute|exit|done|start|go|skip (?:the )?(?:rest|break)|repeat|again|reset|restart)\b|(?:stop|స్టాప్) (?:వద్దు|చేయకు|చేయద్దు|చేయవద్దు|vaddu|mat karo)|ఆపొద్దు|ఆపద్దు|ఆపకండి|मत रुको|मत रोक(?:ो)?|बंद मत करो|band mat karo/gu,
    "",
  );
  const command = words.replace(/^please | please$/g, "");
  if (stop.test(unnegated) || endSession.test(unnegated) || done.has(command))
    return "stop";
  if (mute.test(unnegated)) return "mute";
  if (unnegated !== targets) return "uncertain";
  if (pause.test(words)) return "pause";
  if (shortRest.test(command)) return "rest";

  // A qualified answer ("okay, but skip squats") is a correction, never
  // consent. Leave those and code-switched time budgets to the interpreter.
  if (
    accept.has(command) ||
    decline.has(command) ||
    resume.has(command) ||
    repeat.has(command)
  ) {
    if (/[?？]/u.test(text)) return "uncertain";
    if (accept.has(command)) return "accept";
    if (decline.has(command)) return "decline";
    if (repeat.has(command)) return "repeat";
    return "resume";
  }
  if (
    /^(?:maybe|unsure|not sure|i dont know|not yet|not okay|not ok|not yes|yes maybe)$/u.test(
      words,
    )
  )
    return "uncertain";
  // Also catches a speaker correcting an answer mid-sentence ("yes, no").
  if (
    words
      .split(" ")
      .every(
        (word) =>
          accept.has(word) ||
          decline.has(word) ||
          resume.has(word) ||
          repeat.has(word) ||
          done.has(word) ||
          word === "or" ||
          word === "and" ||
          word === "but",
      )
  )
    return "uncertain";
  return null;
}
