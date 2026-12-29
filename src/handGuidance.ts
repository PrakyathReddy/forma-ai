import { handTestId, type Lang } from "./domain.ts";
import { handWelcome } from "./handWelcome.ts";

// This is the open-palm practice movement only. Never infer grip strength,
// verify thumb placement from landmarks, or advise on striking or lifting.
const thumb: Record<Lang, string> = {
  "en-IN":
    "For this hand test, rest your thumb outside your fingers. Make a loose fist, then open your palm again.",
  "te-IN": "ఈ పరీక్షలో బొటనవేలిని వేళ్ల బయట ఉంచండి. తేలికగా పిడికిలి బిగించి మళ్లీ అరచేయి తెరవండి.",
  "hi-IN": "इस अभ्यास में अंगूठा उंगलियों के बाहर रखें। हल्की मुट्ठी बनाकर फिर हथेली खोलें।",
  "ta-IN":
    "இந்தப் பயிற்சியில் கட்டைவிரலை வெளியே வையுங்கள். மெதுவாகக் கையை மூடி மீண்டும் திறக்கவும்.",
  "kn-IN": "ಈ ಅಭ್ಯಾಸದಲ್ಲಿ ಹೆಬ್ಬೆರಳನ್ನು ಹೊರಗಿಡಿ. ಸಡಿಲವಾಗಿ ಮುಷ್ಟಿ ಮಾಡಿ ಮತ್ತೆ ಕೈ ತೆರೆಯಿರಿ.",
  "bn-IN": "এই অনুশীলনে বুড়ো আঙুল বাইরে রাখুন। আলতো করে মুঠো করে আবার হাত খুলুন।",
  "mr-IN": "या सरावात अंगठा बोटांच्या बाहेर ठेवा. हलकी मूठ वळा आणि पुन्हा हात उघडा.",
  "gu-IN": "આ કસરતમાં અંગૂઠો બહાર રાખો. હળવેથી મુઠ્ઠી વાળો અને ફરી હાથ ખોલો.",
  "ml-IN": "ഈ പരിശീലനത്തിൽ തള്ളവിരൽ പുറത്തു വയ്ക്കുക. കൈ പതുക്കെ ചുരുട്ടി വീണ്ടും തുറക്കൂ.",
  "pa-IN": "ਇਸ ਅਭਿਆਸ ਵਿੱਚ ਅੰਗੂਠਾ ਬਾਹਰ ਰੱਖੋ। ਹੌਲੀ ਜਿਹੀ ਮੁੱਠੀ ਬਣਾਓ ਤੇ ਫਿਰ ਹੱਥ ਖੋਲ੍ਹੋ।",
  "od-IN": "ଏହି ଅଭ୍ୟାସରେ ବୁଢ଼ା ଆଙ୍ଗୁଠି ବାହାରେ ରଖନ୍ତୁ। ହାଲୁକା ମୁଠା କରି ପୁଣି ହାତ ଖୋଲନ୍ତୁ।",
};
const digit =
  /\bthumbs?\b|బొటన|अंगूठ|अंगठ|கட்டைவிர|ಹೆಬ್ಬೆರ|বুড়ো আঙুল|અંગૂઠ|തള്ളവിര|ਅੰਗੂਠ|ବୁଢ଼ା ଆଙ୍ଗୁଠି/iu;
const placement =
  /\b(?:inside|outside|tuck|put|wrap|place|position|keep|where|fist|in or out|out or in)\b|లోపల|బయట|ఎక్కడ|अंदर|बाहर|कहाँ|வெளியே|ಒಳಗೆ|ಹೊರಗೆ|ভিতরে|বাইরে|बाहेर|आत|બહાર|અંદર|പുറത്ത|അകത്ത|ਬਾਹਰ|ਅੰਦਰ|ବାହାରେ|ଭିତରେ/iu;
export function handInstruction(lang: Lang) {
  return lang === "en-IN"
    ? "Show me your open palm, make a loose fist, then open your hand again."
    : handWelcome[lang];
}
export function handGuidance(move: number, text: string, lang: Lang) {
  if (move !== handTestId) return;
  const words = text
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
  if (
    /\b(?:stop|mute|pause|rest|skip|hurt\w*|injur\w*|pain\w*|sore|broken|fracture|sprain|bleeding|numb\w*|swollen|camera|zoom|punch\w*|box\w*|barbell|lifting|dumbbell|thumbs? (?:up|down))\b|నొప్పి|दर्द/u.test(
      words,
    )
  )
    return;
  if (
    (digit.test(words) && placement.test(words)) ||
    /^(?:so )?(?:inside or outside|outside or inside|thumb in or out|how (?:do|should) i make (?:a|the) fist)$/.test(
      words,
    )
  )
    return thumb[lang];
  const ask = words
    .replace(
      /^(?:(?:ok|okay|hey|so|coach|forma|please|im sorry|i forgot|sorry) )+/,
      "",
    )
    .replace(/ (?:please|again)$/, "");
  if (
    /^(?:(?:(?:can|could|shall|should) (?:we|i)|lets) (?:get started|begin|start)|(?:can you )?(?:tell me |remind me )?what (?:should|do|can) i do(?: now| next| first| with my hand)?|how do (?:we|i) (?:get started|start|do (?:this|it|this exercise))|(?:show|tell|remind) me (?:how|what to do)|what now|what am i supposed to do(?: now)?|ఇప్పుడు ఏం చేయాలి|अब क्या करना है)$/.test(
      ask,
    )
  )
    return handInstruction(lang);
}

// Check both the streamed transcript (before playback) and the planner
// response (before bundling speech). Never play audio for a replaced line.
export function replaceHandReply(move: number, reply: string, lang: Lang) {
  if (move !== handTestId) return;
  if (digit.test(reply) && placement.test(reply)) return thumb[lang];
  if (
    /\b(?:exercise|movement|move|activity)(?:\s*(?:id|number|no\.?|#|:))?\s*(?:\d+|fifty[ -]three)\b/iu.test(
      reply.normalize("NFKC"),
    )
  )
    return handInstruction(lang);
}
