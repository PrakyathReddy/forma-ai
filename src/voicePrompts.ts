import { moves, handTestId, type Lang } from "./domain.ts";
import { pullNames } from "./pullCopy.ts";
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
  // Catalogue names include singular, plural and parenthesized variants.
  // Never trim a letter from the name in a one-rep voice confirmation.
  if (variantNames.has(move))
    return (n === 1 ? "one rep" : n + " reps") + " of " + move;
  return n === 1 ? "one " + move.slice(0, -1) : n + " " + move;
}

const variantNames = new Set(moves.slice(9).map((move) => move.name));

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
      `Let’s do ${n} hand ${n === 1 ? "squeeze" : "squeezes"}. Open, close, then open again. Say start when you’re ready.`,
    handContinue: (count: number, left: number) =>
      `${count} counted. ${left} to go. ${count ? "Ask “How did I do?” or say yes, pause or stop." : "Say start when you’re ready."}`,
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
  "bn-IN": {
    moves: [
      "স্কোয়াট",
      "পুশ আপ",
      "জাম্পিং জ্যাক",
      "হাই নিজ",
      "রিভার্স লাঞ্জ",
      "আর্ম রেইজ",
    ],
    ready: (move: string, n: number) =>
      `আর ${n} বার ${move}। তৈরি? হ্যাঁ বলুন, কী বদলাতে চান জানান, বা থামুন বলুন।`,
    manual: "চালিয়ে যাব? হ্যাঁ বলুন, কী বদলাতে চান জানান, বা থামুন বলুন।",
    handStart: (n: number) =>
      `ক্যামেরার দিকে হাতের তালু দেখান। আলতো করে মুঠো করে আবার খুলুন। এভাবে ${n} বার করব। তৈরি হলে শুরু বলুন।`,
    handContinue: (count: number, left: number) =>
      `${count} বার হয়েছে। আর ${left} বার। চালিয়ে যেতে হ্যাঁ বলুন বা পরিবর্তন জানান। একটু বিরতি চাইলে অপেক্ষা করুন বলুন। শেষ করতে থামুন বলুন।`,
    handAgain: (n: number) =>
      `হাতের পরীক্ষা শেষ। মোট ${n} বার করেছেন। আরেকবার করতে আবার বলুন। শেষ করতে থামুন বলুন।`,
    afterRest: "বিশ্রাম শেষ।",
    paused: "আপাতত থামলাম। 15 সেকেন্ড পর আবার জিজ্ঞেস করব।",
    range: "শেষ দুবার নড়াচড়া একটু কম ছিল।",
    pace: "শেষ দুবার একটু বেশি সময় লেগেছে।",
    rest: "তিরিশ সেকেন্ড বিশ্রাম নেবেন?",
    clarify: "ঠিক বুঝিনি। কতটা সময় আছে বলুন, বা থামুন বলুন।",
    proposal: (total: number, rest: number, move: string, n: number) =>
      `${total ? total + " বার হয়েছে। " : ""}${rest ? rest + " সেকেন্ড বিশ্রাম নিয়ে " : ""}আর ${n} বার ${move} করে শেষ করব?`,
    resting: (n: number) => `ঠিক আছে। ${n} সেকেন্ড বিশ্রাম নিন।`,
    begin: "তৈরি হলে শুরু করুন।",
    complete: (n: number) => `ব্যায়াম শেষ। মোট ${n} বার করেছেন।`,
  },
  "mr-IN": {
    moves: ["स्क्वॅट", "पुश अप", "जंपिंग जॅक", "हाय नीज", "रिव्हर्स लंज", "आर्म रेझ"],
    ready: (move: string, n: number) =>
      `आणखी ${n} ${move} करूया? हो म्हणा, काय बदलायचं ते सांगा किंवा थांबा म्हणा.`,
    manual: "पुढे जाऊया? हो म्हणा, काय बदलायचं ते सांगा किंवा थांबा म्हणा.",
    handStart: (n: number) =>
      `तळहात कॅमेऱ्याला दाखवा. हलकेच मूठ आवळा आणि पुन्हा उघडा. असं ${n} वेळा करूया. तयार असाल तर सुरू करा म्हणा.`,
    handContinue: (count: number, left: number) =>
      `${count} झाले. आणखी ${left} बाकी. पुढे जाण्यासाठी हो म्हणा किंवा बदल सुचवा. थोडं थांबायचं असेल तर विराम म्हणा. संपवण्यासाठी थांबा म्हणा.`,
    handAgain: (n: number) =>
      `हाताची चाचणी झाली. एकूण ${n} वेळा केलं. परत करायचं असेल तर पुन्हा म्हणा. संपवण्यासाठी थांबा म्हणा.`,
    afterRest: "विश्रांती संपली.",
    paused: "सध्या थांबूया. 15 सेकंदांनी पुन्हा विचारेन.",
    range: "शेवटच्या दोन वेळा हालचाल कमी झाली.",
    pace: "शेवटच्या दोन वेळा जास्त वेळ लागला.",
    rest: "तीस सेकंद विश्रांती घेऊया?",
    clarify: "नीट समजलं नाही. किती वेळ आहे ते सांगा किंवा थांबा म्हणा.",
    proposal: (total: number, rest: number, move: string, n: number) =>
      `${total ? total + " रेप झाले. " : ""}${rest ? rest + " सेकंद विश्रांती घेऊन " : ""}आणखी ${n} ${move} करून संपवूया?`,
    resting: (n: number) => `ठीक आहे. ${n} सेकंद विश्रांती घ्या.`,
    begin: "तयार असाल तेव्हा सुरू करा.",
    complete: (n: number) => `व्यायाम पूर्ण झाला. एकूण ${n} रेप झाले.`,
  },
  "gu-IN": {
    moves: ["સ્ક્વોટ", "પુશ અપ", "જમ્પિંગ જેક", "હાઈ નીઝ", "રિવર્સ લંજ", "આર્મ રેઝ"],
    ready: (move: string, n: number) =>
      `હજુ ${n} ${move} કરીએ? હા કહો, શું બદલવું છે તે જણાવો અથવા રોકો કહો.`,
    manual: "આગળ વધીએ? હા કહો, શું બદલવું છે તે જણાવો અથવા રોકો કહો.",
    handStart: (n: number) =>
      `કૅમેરા સામે હથેળી બતાવો. હળવેથી મુઠ્ઠી વાળીને ફરી ખોલો. આવું ${n} વાર કરીશું. તૈયાર હો તો શરૂ કરો કહો.`,
    handContinue: (count: number, left: number) =>
      `${count} થઈ ગયા. હજુ ${left} બાકી છે. આગળ વધવા હા કહો અથવા ફેરફાર જણાવો. થોડી વાર થોભવા રાહ જુઓ કહો. પૂરું કરવા રોકો કહો.`,
    handAgain: (n: number) =>
      `હાથની કસોટી પૂરી થઈ. કુલ ${n} વાર કર્યું. ફરી કરવા માટે ફરી કહો. પૂરું કરવા રોકો કહો.`,
    afterRest: "આરામનો સમય પૂરો થયો.",
    paused: "હમણાં થોભીએ. 15 સેકન્ડ પછી ફરી પૂછીશ.",
    range: "છેલ્લી બે વાર હલનચલન ઓછું થયું.",
    pace: "છેલ્લી બે વાર વધારે સમય લાગ્યો.",
    rest: "ત્રીસ સેકન્ડ આરામ કરીએ?",
    clarify: "બરાબર સમજાયું નહીં. કેટલો સમય છે તે કહો અથવા રોકો કહો.",
    proposal: (total: number, rest: number, move: string, n: number) =>
      `${total ? total + " રેપ થઈ ગયા. " : ""}${rest ? rest + " સેકન્ડ આરામ કરીને " : ""}હજુ ${n} ${move} કરીને પૂરું કરીએ?`,
    resting: (n: number) => `ઠીક છે. ${n} સેકન્ડ આરામ કરો.`,
    begin: "તૈયાર હો ત્યારે શરૂ કરો.",
    complete: (n: number) => `કસરત પૂરી થઈ. કુલ ${n} રેપ થયા.`,
  },
  "ml-IN": {
    moves: [
      "സ്ക്വാറ്റ്",
      "പുഷ് അപ്പ്",
      "ജമ്പിങ് ജാക്ക്",
      "ഹൈ നീസ്",
      "റിവേഴ്സ് ലഞ്ച്",
      "ആം റെയ്സ്",
    ],
    ready: (move: string, n: number) =>
      `ഇനി ${n} ${move}. തയ്യാറാണോ? ശരി എന്ന് പറയൂ, എന്ത് മാറ്റണമെന്ന് പറയൂ, അല്ലെങ്കിൽ നിർത്തൂ എന്ന് പറയൂ.`,
    manual: "തുടരാമോ? ശരി എന്ന് പറയൂ, മാറ്റം ആവശ്യപ്പെടൂ, അല്ലെങ്കിൽ നിർത്തൂ എന്ന് പറയൂ.",
    handStart: (n: number) =>
      `കൈപ്പത്തി ക്യാമറയ്ക്ക് നേരെ കാണിക്കൂ. പതുക്കെ മുഷ്ടി ചുരുട്ടി വീണ്ടും തുറക്കൂ. ഇങ്ങനെ ${n} തവണ ചെയ്യാം. തയ്യാറായാൽ തുടങ്ങാം എന്ന് പറയൂ.`,
    handContinue: (count: number, left: number) =>
      `${count} തവണയായി. ഇനി ${left} കൂടി. തുടരാൻ ശരി എന്ന് പറയൂ. മാറ്റവും ചോദിക്കാം. ഇടവേളയ്ക്ക് കാത്തിരിക്കൂ എന്നും അവസാനിപ്പിക്കാൻ നിർത്തൂ എന്നും പറയൂ.`,
    handAgain: (n: number) =>
      `കൈയുടെ പരീക്ഷണം കഴിഞ്ഞു. ആകെ ${n} തവണ ചെയ്തു. ആവർത്തിക്കാൻ വീണ്ടും എന്നും അവസാനിപ്പിക്കാൻ നിർത്തൂ എന്നും പറയൂ.`,
    afterRest: "വിശ്രമം കഴിഞ്ഞു.",
    paused: "തൽക്കാലം നിർത്തി. 15 സെക്കൻഡ് കഴിഞ്ഞ് വീണ്ടും ചോദിക്കാം.",
    range: "അവസാനത്തെ രണ്ടു തവണ ചലനം കുറവായിരുന്നു.",
    pace: "അവസാനത്തെ രണ്ടു തവണ കൂടുതൽ സമയമെടുത്തു.",
    rest: "മുപ്പത് സെക്കൻഡ് വിശ്രമിക്കണോ?",
    clarify:
      "ശരിക്ക് മനസ്സിലായില്ല. എത്ര സമയം ബാക്കിയുണ്ടെന്ന് പറയൂ, അല്ലെങ്കിൽ നിർത്തൂ എന്ന് പറയൂ.",
    proposal: (total: number, rest: number, move: string, n: number) =>
      `${total ? total + " തവണ ചെയ്തു. " : ""}${rest ? rest + " സെക്കൻഡ് വിശ്രമിച്ചിട്ട് " : ""}ഇനി ${n} ${move} കൂടി ചെയ്ത് അവസാനിപ്പിക്കാം?`,
    resting: (n: number) => `ശരി. ${n} സെക്കൻഡ് വിശ്രമിക്കൂ.`,
    begin: "തയ്യാറാകുമ്പോൾ തുടങ്ങാം.",
    complete: (n: number) => `വ്യായാമം കഴിഞ്ഞു. ആകെ ${n} തവണ ചെയ്തു.`,
  },
  "pa-IN": {
    moves: ["ਸਕੁਐਟ", "ਪੁਸ਼ ਅੱਪ", "ਜੰਪਿੰਗ ਜੈਕ", "ਹਾਈ ਨੀਜ਼", "ਰਿਵਰਸ ਲੰਜ", "ਆਰਮ ਰੇਜ਼"],
    ready: (move: string, n: number) =>
      `ਹੋਰ ${n} ${move} ਕਰੀਏ? ਹਾਂ ਕਹੋ, ਕੀ ਬਦਲਣਾ ਹੈ ਦੱਸੋ ਜਾਂ ਰੁਕੋ ਕਹੋ।`,
    manual: "ਅੱਗੇ ਵਧੀਏ? ਹਾਂ ਕਹੋ, ਕੀ ਬਦਲਣਾ ਹੈ ਦੱਸੋ ਜਾਂ ਰੁਕੋ ਕਹੋ।",
    handStart: (n: number) =>
      `ਕੈਮਰੇ ਵੱਲ ਹਥੇਲੀ ਦਿਖਾਓ। ਹੌਲੀ ਜਿਹੀ ਮੁੱਠੀ ਬੰਦ ਕਰਕੇ ਫਿਰ ਖੋਲ੍ਹੋ। ਇਸ ਤਰ੍ਹਾਂ ${n} ਵਾਰ ਕਰਾਂਗੇ। ਤਿਆਰ ਹੋ ਤਾਂ ਸ਼ੁਰੂ ਕਰੋ ਕਹੋ।`,
    handContinue: (count: number, left: number) =>
      `${count} ਹੋ ਗਏ। ਅਜੇ ${left} ਬਾਕੀ ਹਨ। ਅੱਗੇ ਵਧਣ ਲਈ ਹਾਂ ਕਹੋ ਜਾਂ ਬਦਲਾਅ ਦੱਸੋ। ਥੋੜ੍ਹਾ ਠਹਿਰਨ ਲਈ ਉਡੀਕੋ ਅਤੇ ਮੁਕਾਉਣ ਲਈ ਰੁਕੋ ਕਹੋ।`,
    handAgain: (n: number) =>
      `ਹੱਥ ਦਾ ਟੈਸਟ ਪੂਰਾ ਹੋਇਆ। ਕੁੱਲ ${n} ਵਾਰ ਕੀਤਾ। ਦੁਬਾਰਾ ਕਰਨ ਲਈ ਫਿਰ ਕਹੋ। ਮੁਕਾਉਣ ਲਈ ਰੁਕੋ ਕਹੋ।`,
    afterRest: "ਆਰਾਮ ਦਾ ਸਮਾਂ ਮੁੱਕ ਗਿਆ।",
    paused: "ਹੁਣ ਥੋੜ੍ਹਾ ਰੁਕਦੇ ਹਾਂ। 15 ਸਕਿੰਟ ਬਾਅਦ ਫਿਰ ਪੁੱਛਾਂਗੀ।",
    range: "ਆਖ਼ਰੀ ਦੋ ਵਾਰ ਹਿਲਜੁਲ ਘੱਟ ਸੀ।",
    pace: "ਆਖ਼ਰੀ ਦੋ ਵਾਰ ਜ਼ਿਆਦਾ ਸਮਾਂ ਲੱਗਿਆ।",
    rest: "ਤੀਹ ਸਕਿੰਟ ਆਰਾਮ ਕਰੀਏ?",
    clarify: "ਠੀਕ ਤਰ੍ਹਾਂ ਸਮਝ ਨਹੀਂ ਆਇਆ। ਕਿੰਨਾ ਸਮਾਂ ਹੈ ਦੱਸੋ ਜਾਂ ਰੁਕੋ ਕਹੋ।",
    proposal: (total: number, rest: number, move: string, n: number) =>
      `${total ? total + " ਰੈਪ ਹੋ ਗਏ। " : ""}${rest ? rest + " ਸਕਿੰਟ ਆਰਾਮ ਕਰਕੇ " : ""}ਹੋਰ ${n} ${move} ਕਰਕੇ ਮੁਕਾਈਏ?`,
    resting: (n: number) => `ਠੀਕ ਹੈ। ${n} ਸਕਿੰਟ ਆਰਾਮ ਕਰੋ।`,
    begin: "ਜਦੋਂ ਤਿਆਰ ਹੋ ਤਾਂ ਸ਼ੁਰੂ ਕਰੋ।",
    complete: (n: number) => `ਕਸਰਤ ਪੂਰੀ ਹੋਈ। ਕੁੱਲ ${n} ਰੈਪ ਹੋਏ।`,
  },
  "od-IN": {
    moves: ["ସ୍କ୍ୱାଟ୍", "ପୁଶ୍ ଅପ୍", "ଜମ୍ପିଂ ଜ୍ୟାକ୍", "ହାଇ ନିଜ୍", "ରିଭର୍ସ ଲଞ୍ଜ୍", "ଆର୍ମ ରେଜ୍"],
    ready: (move: string, n: number) =>
      `ଆଉ ${n} ଥର ${move} କରିବା? ହଁ କୁହନ୍ତୁ, କଣ ବଦଳାଇବେ କୁହନ୍ତୁ କିମ୍ବା ରୁହନ୍ତୁ କୁହନ୍ତୁ।`,
    manual: "ଆଗକୁ ବଢ଼ିବା? ହଁ କୁହନ୍ତୁ, କଣ ବଦଳାଇବେ କୁହନ୍ତୁ କିମ୍ବା ରୁହନ୍ତୁ କୁହନ୍ତୁ।",
    handStart: (n: number) =>
      `କ୍ୟାମେରାକୁ ହାତ ପାପୁଲି ଦେଖାନ୍ତୁ। ହାଲୁକା ମୁଠା କରି ପୁଣି ଖୋଲନ୍ତୁ। ଏମିତି ${n} ଥର କରିବା। ପ୍ରସ୍ତୁତ ହେଲେ ଆରମ୍ଭ କର କୁହନ୍ତୁ।`,
    handContinue: (count: number, left: number) =>
      `${count} ଥର ହେଲା। ଆଉ ${left} ଥର ବାକି। ଆଗକୁ ବଢ଼ିବାକୁ ହଁ କୁହନ୍ତୁ କିମ୍ବା ପରିବର୍ତ୍ତନ ଜଣାନ୍ତୁ। ବିରତି ପାଇଁ ଅପେକ୍ଷା କର କୁହନ୍ତୁ। ଶେଷ କରିବାକୁ ରୁହନ୍ତୁ କୁହନ୍ତୁ।`,
    handAgain: (n: number) =>
      `ହାତର ପରୀକ୍ଷା ସରିଲା। ମୋଟ ${n} ଥର କଲେ। ପୁଣି କରିବାକୁ ଆଉ ଥରେ କୁହନ୍ତୁ। ଶେଷ କରିବାକୁ ରୁହନ୍ତୁ କୁହନ୍ତୁ।`,
    afterRest: "ବିଶ୍ରାମ ସରିଲା।",
    paused: "ଏବେ ଟିକେ ରହିବା। 15 ସେକେଣ୍ଡ ପରେ ପୁଣି ପଚାରିବି।",
    range: "ଶେଷ ଦୁଇ ଥର ଚଳନ ଟିକିଏ କମ୍ ଥିଲା।",
    pace: "ଶେଷ ଦୁଇ ଥର ଅଧିକ ସମୟ ଲାଗିଲା।",
    rest: "ତିରିଶ ସେକେଣ୍ଡ ବିଶ୍ରାମ ନେବା?",
    clarify: "ଠିକ୍ ବୁଝିପାରିଲି ନାହିଁ। କେତେ ସମୟ ଅଛି ଜଣାନ୍ତୁ କିମ୍ବା ରୁହନ୍ତୁ କୁହନ୍ତୁ।",
    proposal: (total: number, rest: number, move: string, n: number) =>
      `${total ? total + " ଥର ହେଲା। " : ""}${rest ? rest + " ସେକେଣ୍ଡ ବିଶ୍ରାମ ନେଇ " : ""}ଆଉ ${n} ଥର ${move} କରି ଶେଷ କରିବା?`,
    resting: (n: number) => `ଠିକ୍ ଅଛି। ${n} ସେକେଣ୍ଡ ବିଶ୍ରାମ ନିଅନ୍ତୁ।`,
    begin: "ପ୍ରସ୍ତୁତ ହେଲେ ଆରମ୍ଭ କରନ୍ତୁ।",
    complete: (n: number) => `ବ୍ୟାୟାମ ସରିଲା। ମୋଟ ${n} ଥର କଲେ।`,
  },
} satisfies Record<Lang, unknown>;

export function prompts(lang: Lang) {
  const translated = [...copy[lang].moves, ...pullNames(lang)];
  const c = {
    ...copy[lang],
    moves: moves.map((move, id) => translated[id] ?? move.name),
  };
  const handName = {
    "en-IN": "hand squeezes",
    "te-IN": "చేతి వ్యాయామాలు",
    "hi-IN": "मुट्ठी खोलने के अभ्यास",
    "ta-IN": "கை பயிற்சிகள்",
    "kn-IN": "ಕೈ ವ್ಯಾಯಾಮಗಳು",
    "bn-IN": "মুঠো খোলা ও বন্ধ করা",
    "mr-IN": "मुठीचा व्यायाम",
    "gu-IN": "મુઠ્ઠીની કસરત",
    "ml-IN": "കൈ വ്യായാമം",
    "pa-IN": "ਮੁੱਠੀ ਦੀ ਕਸਰਤ",
    "od-IN": "ମୁଠା ଖୋଲାବନ୍ଦ ବ୍ୟାୟାମ",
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
