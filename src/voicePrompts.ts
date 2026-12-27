import { handTestId, type Lang } from "./domain.ts";
import { exercise, totalReps, type Workout } from "./workout.ts";

export type CheckInReason =
  | "ready"
  | "range"
  | "pace"
  | "manual"
  | "handStart"
  | "handContinue"
  | "handAgain"
  | "afterRest";

function quantity(move: string, n: number) {
  return n === 1 ? "one " + move.slice(0, -1) : n + " " + move;
}

// The model never supplies counts, exercises or confirmation text. Each
// spoken choice describes the exact action that a short "yes" will accept.
const copy = {
  "en-IN": {
    moves: [
      "squats",
      "push-ups",
      "jumping jacks",
      "high knees",
      "reverse lunges",
      "arm raises",
    ],
    ready: (move: string, n: number) =>
      `Ready for ${quantity(move, n)}? Say yes, tell me what to change, or say stop.`,
    manual: "Ready to continue? Say yes, ask for a change, or say stop.",
    handStart: (n: number) =>
      `Show an open palm to the camera. Make a loose fist and open your hand again. We’ll do this ${n} times. Say start when you’re ready.`,
    handContinue: (count: number, left: number) =>
      `${count} counted. ${left} to go. Say yes to continue, ask for a change, or say pause or stop.`,
    handAgain: (n: number) =>
      `Hand test complete. ${n} ${n === 1 ? "rep" : "reps"} counted. Say again to repeat or done to finish.`,
    afterRest: "Rest is over.",
    paused: "Paused. I’ll check in again in 15 seconds.",
    range: "There was less movement in the last two reps.",
    pace: "Your last two reps took longer.",
    rest: "Want a 30-second break?",
    clarify:
      "I didn’t catch that. Tell me how much time you have, or say stop.",
    proposal: (total: number, rest: number, move: string, n: number) =>
      `${total ? "You’ve logged " + total + (total === 1 ? " rep." : " reps.") + " " : ""}Shall we ${rest ? "rest for " + rest + (rest === 1 ? " second" : " seconds") + " and " : ""}finish with ${quantity(move, n)}?`,
    resting: (n: number) => `Okay. Rest for ${n} seconds.`,
    begin: "Let’s begin when you’re ready.",
    complete: (n: number) =>
      `Workout complete. ${n} ${n === 1 ? "rep" : "reps"} logged.`,
  },
  "te-IN": {
    moves: ["స్క్వాట్స్", "పుష్ అప్స్", "జంపింగ్ జాక్స్", "హై నీస్", "రివర్స్ లంజెస్", "ఆర్మ్ రైజెస్"],
    ready: (move: string, n: number) =>
      `ఇంకా ${n} ${move}. సిద్ధమేనా? సరే అనండి, మార్పు చెప్పండి లేదా ఆపండి అనండి.`,
    manual: "కొనసాగిద్దామా? సరే అనండి, మార్పు చెప్పండి లేదా ఆపండి అనండి.",
    handStart: (n: number) =>
      `అరచేతిని కెమెరాకు చూపండి. మెల్లగా పిడికిలి బిగించి మళ్లీ తెరవండి. ఇలా ${n} సార్లు చేద్దాం. సిద్ధమైతే స్టార్ట్ అనండి.`,
    handContinue: (count: number, left: number) =>
      `ఇప్పటివరకు ${count}. ఇంకా ${left}. కొనసాగించాలంటే సరే అనండి. మార్పు చెప్పవచ్చు. కాసేపు ఆగాలంటే ఆగండి, ముగించాలంటే ఆపండి అనండి.`,
    handAgain: (n: number) =>
      `చేతి పరీక్ష పూర్తయింది. మొత్తం ${n} రెప్స్. మరోసారి చేయాలంటే మళ్లీ అనండి. ముగించాలంటే ఆపండి అనండి.`,
    afterRest: "విశ్రాంతి అయిపోయింది.",
    paused: "ఆపాను. 15 సెకన్ల తర్వాత మళ్లీ అడుగుతాను.",
    range: "చివరి రెండు సార్లు కదలిక తగ్గింది.",
    pace: "చివరి రెండు సార్లు ఎక్కువ సమయం పట్టింది.",
    rest: "ముప్పై సెకన్లు విశ్రాంతి తీసుకుందామా?",
    clarify: "సరిగ్గా వినిపించలేదు. ఎంత సమయం ఉందో చెప్పండి లేదా ఆపండి అనండి.",
    proposal: (total: number, rest: number, move: string, n: number) =>
      `${total ? total + " రెప్స్ పూర్తయ్యాయి. " : ""}${rest ? rest + " సెకన్లు విశ్రాంతి తీసుకుందాం. " : ""}ఇంకా ${n} ${move} చేసి ముగిద్దామా?`,
    resting: (n: number) => `సరే. ${n} సెకన్లు విశ్రాంతి తీసుకోండి.`,
    begin: "సరే. సిద్ధమైనప్పుడు మొదలుపెడదాం.",
    complete: (n: number) => `వ్యాయామం పూర్తయింది. మొత్తం ${n} రెప్స్.`,
  },
  "hi-IN": {
    moves: ["स्क्वाट्स", "पुश अप्स", "जंपिंग जैक्स", "हाई नीज़", "रिवर्स लंज", "आर्म रेज़"],
    ready: (move: string, n: number) =>
      `${n} ${move} बाकी हैं। तैयार हैं? हाँ कहें, बदलाव बताएं या रुकिए कहें।`,
    manual: "आगे बढ़ें? हाँ कहें, बदलाव बताएं या रुकिए कहें।",
    handStart: (n: number) =>
      `अपनी हथेली कैमरे को दिखाएँ। हल्की मुट्ठी बनाकर फिर खोलें। ऐसा ${n} बार करेंगे। तैयार हों तो शुरू कहें।`,
    handContinue: (count: number, left: number) =>
      `अभी तक ${count}। अब ${left} और। आगे बढ़ने के लिए हाँ कहें या बदलाव बताएँ। विराम के लिए ठहरो, खत्म करने के लिए रुकिए कहें।`,
    handAgain: (n: number) =>
      `हाथ का टेस्ट पूरा हुआ। कुल ${n} रेप हुए। दोहराने के लिए फिर से कहें। खत्म करने के लिए रुकिए कहें।`,
    afterRest: "आराम का समय खत्म हुआ।",
    paused: "अभी रुके हैं। 15 सेकंड बाद फिर पूछूँगी।",
    range: "पिछली दो बार हरकत थोड़ी कम हुई।",
    pace: "पिछली दो बार ज़्यादा समय लगा।",
    rest: "तीस सेकंड आराम करें?",
    clarify: "समझ नहीं आया। बताएं कितना समय है या रुकिए कहें।",
    proposal: (total: number, rest: number, move: string, n: number) =>
      `${total ? total + " रेप पूरे हुए। " : ""}${rest ? rest + " सेकंड आराम करें। " : ""}फिर ${n} ${move} करके खत्म करें?`,
    resting: (n: number) => `ठीक है। ${n} सेकंड आराम करें।`,
    begin: "जब तैयार हों तो शुरू करें।",
    complete: (n: number) => `कसरत पूरी हुई। कुल ${n} रेप हुए।`,
  },
  "ta-IN": {
    moves: [
      "ஸ்குவாட்ஸ்",
      "புஷ் அப்ஸ்",
      "ஜம்பிங் ஜாக்ஸ்",
      "ஹை நீஸ்",
      "ரிவர்ஸ் லஞ்ச்",
      "ஆர்ம் ரைஸ்",
    ],
    ready: (move: string, n: number) =>
      `இன்னும் ${n} ${move}. தயாரா? சரி, மாற்றம் அல்லது நிறுத்து என்று சொல்லுங்கள்.`,
    manual: "தொடரலாமா? சரி, மாற்றம் அல்லது நிறுத்து என்று சொல்லுங்கள்.",
    handStart: (n: number) =>
      `உள்ளங்கையைக் கேமராவுக்குக் காட்டுங்கள். கையை மெதுவாக மூடித் திறக்கவும். இதை ${n} முறை செய்வோம். தயாரானால் தொடங்கு என்று சொல்லுங்கள்.`,
    handContinue: (count: number, left: number) =>
      `${count} முறை முடிந்தது. இன்னும் ${left} முறை. தொடர சரி என்று சொல்லுங்கள். மாற்றம் கேட்கலாம், காத்திரு அல்லது நிறுத்து என்றும் சொல்லலாம்.`,
    handAgain: (n: number) =>
      `கை சோதனை முடிந்தது. மொத்தம் ${n} முறை செய்தீர்கள். திரும்பச் செய்ய மீண்டும் என்று சொல்லுங்கள். முடிக்க நிறுத்து என்று சொல்லுங்கள்.`,
    afterRest: "ஓய்வு முடிந்தது.",
    paused: "நிறுத்தி வைத்துள்ளேன். 15 வினாடிகளில் மீண்டும் கேட்கிறேன்.",
    range: "கடைசி இரண்டு முறையும் அசைவு குறைந்தது.",
    pace: "கடைசி இரண்டு முறையும் அதிக நேரம் எடுத்தது.",
    rest: "முப்பது வினாடிகள் ஓய்வு எடுக்கலாமா?",
    clarify: "புரியவில்லை. எவ்வளவு நேரம் உள்ளது அல்லது நிறுத்து என்று சொல்லுங்கள்.",
    proposal: (total: number, rest: number, move: string, n: number) =>
      `${total ? total + " முறை முடித்தீர்கள். " : ""}${rest ? rest + " வினாடிகள் ஓய்வெடுங்கள். " : ""}இன்னும் ${n} ${move} செய்து முடிக்கலாமா?`,
    resting: (n: number) => `சரி. ${n} வினாடிகள் ஓய்வெடுங்கள்.`,
    begin: "தயாரானதும் தொடங்கலாம்.",
    complete: (n: number) => `பயிற்சி முடிந்தது. மொத்தம் ${n} முறை செய்தீர்கள்.`,
  },
  "kn-IN": {
    moves: [
      "ಸ್ಕ್ವಾಟ್ಸ್",
      "ಪುಶ್ ಅಪ್ಸ್",
      "ಜಂಪಿಂಗ್ ಜ್ಯಾಕ್ಸ್",
      "ಹೈ ನೀಸ್",
      "ರಿವರ್ಸ್ ಲಂಜ್",
      "ಆರ್ಮ್ ರೇಸ್",
    ],
    ready: (move: string, n: number) =>
      `ಇನ್ನೂ ${n} ${move}. ಸಿದ್ಧವೇ? ಹೌದು, ಬದಲಾವಣೆ ಅಥವಾ ನಿಲ್ಲಿಸಿ ಎಂದು ಹೇಳಿ.`,
    manual: "ಮುಂದುವರಿಸೋಣವೇ? ಹೌದು, ಬದಲಾವಣೆ ಅಥವಾ ನಿಲ್ಲಿಸಿ ಎಂದು ಹೇಳಿ.",
    handStart: (n: number) =>
      `ಅಂಗೈಯನ್ನು ಕ್ಯಾಮೆರಾಗೆ ತೋರಿಸಿ. ನಿಧಾನವಾಗಿ ಮುಷ್ಟಿ ಕಟ್ಟಿ ಬಿಡಿ. ಹೀಗೆ ${n} ಬಾರಿ ಮಾಡೋಣ. ಸಿದ್ಧವಾದರೆ ಪ್ರಾರಂಭಿಸಿ ಎಂದು ಹೇಳಿ.`,
    handContinue: (count: number, left: number) =>
      `${count} ಬಾರಿ ಆಯಿತು. ಇನ್ನೂ ${left} ಬಾರಿ. ಮುಂದುವರಿಸಲು ಹೌದು ಎಂದು ಹೇಳಿ. ಬದಲಾವಣೆ ಕೇಳಬಹುದು. ವಿರಾಮಕ್ಕೆ ಕಾಯಿರಿ, ಮುಗಿಸಲು ನಿಲ್ಲಿಸಿ ಎಂದು ಹೇಳಿ.`,
    handAgain: (n: number) =>
      `ಕೈ ಪರೀಕ್ಷೆ ಮುಗಿದಿದೆ. ಒಟ್ಟು ${n} ಬಾರಿ ಮಾಡಿದ್ದೀರಿ. ಪುನರಾವರ್ತಿಸಲು ಮತ್ತೆ ಎಂದು ಹೇಳಿ. ಮುಗಿಸಲು ನಿಲ್ಲಿಸಿ ಎಂದು ಹೇಳಿ.`,
    afterRest: "ವಿಶ್ರಾಂತಿ ಮುಗಿದಿದೆ.",
    paused: "ಸದ್ಯಕ್ಕೆ ನಿಲ್ಲಿಸಿದ್ದೇನೆ. 15 ಸೆಕೆಂಡುಗಳ ನಂತರ ಮತ್ತೆ ಕೇಳುತ್ತೇನೆ.",
    range: "ಕೊನೆಯ ಎರಡು ಬಾರಿ ಚಲನೆ ಕಡಿಮೆಯಾಗಿದೆ.",
    pace: "ಕೊನೆಯ ಎರಡು ಬಾರಿ ಹೆಚ್ಚು ಸಮಯ ಹಿಡಿಯಿತು.",
    rest: "ಮೂವತ್ತು ಸೆಕೆಂಡು ವಿಶ್ರಾಂತಿ ಬೇಕೇ?",
    clarify: "ಅರ್ಥವಾಗಲಿಲ್ಲ. ಎಷ್ಟು ಸಮಯ ಇದೆ ಅಥವಾ ನಿಲ್ಲಿಸಿ ಎಂದು ಹೇಳಿ.",
    proposal: (total: number, rest: number, move: string, n: number) =>
      `${total ? total + " ಬಾರಿ ಮುಗಿಸಿದ್ದೀರಿ. " : ""}${rest ? rest + " ಸೆಕೆಂಡು ವಿಶ್ರಾಂತಿ ತೆಗೆದುಕೊಳ್ಳಿ. " : ""}ಇನ್ನೂ ${n} ${move} ಮಾಡಿ ಮುಗಿಸೋಣವೇ?`,
    resting: (n: number) => `ಸರಿ. ${n} ಸೆಕೆಂಡು ವಿಶ್ರಾಂತಿ ತೆಗೆದುಕೊಳ್ಳಿ.`,
    begin: "ಸಿದ್ಧವಾದಾಗ ಪ್ರಾರಂಭಿಸೋಣ.",
    complete: (n: number) => `ವ್ಯಾಯಾಮ ಮುಗಿದಿದೆ. ಒಟ್ಟು ${n} ಬಾರಿ ಮಾಡಿದ್ದೀರಿ.`,
  },
} satisfies Record<Lang, unknown>;

export function prompts(lang: Lang) {
  const c = copy[lang];
  const handName = {
    "en-IN": "hand squeezes",
    "te-IN": "చేతి వ్యాయామాలు",
    "hi-IN": "मुट्ठी खोलने के अभ्यास",
    "ta-IN": "கை பயிற்சிகள்",
    "kn-IN": "ಕೈ ವ್ಯಾಯಾಮಗಳು",
  }[lang];
  const name = (id: number) => (id === handTestId ? handName : c.moves[id]);
  return {
    ...c,
    question(reason: CheckInReason, work: Workout) {
      const { id, reps } = exercise(work);
      const left = reps - work.count;
      if (reason === "handStart") return c.handStart(left);
      if (reason === "handContinue")
        return c.handContinue(totalReps(work), left);
      if (reason === "handAgain") return c.handAgain(totalReps(work));
      if (reason === "manual") return c.manual;
      if (reason === "ready") return c.ready(name(id), left);
      if (reason === "afterRest")
        return c.afterRest + " " + c.ready(name(id), left);
      return c[reason] + " " + c.rest;
    },
    review(next: Workout) {
      const { id, reps } = exercise(next);
      return c.proposal(totalReps(next), next.rest, name(id), reps);
    },
  };
}
