import type { Lang } from "./domain.ts";

type EvidencePrompts = {
  why: string;
  progress: string;
  unavailable: string;
  pending: string;
  inconclusive: string;
};

const prompts: Record<Lang, EvidencePrompts> = {
  "en-IN": {
    why: "Why did you say that?",
    progress: "Was that better?",
    unavailable: "I don’t have a clear comparison for that cue.",
    pending: "I’ll need to see the next rep to compare.",
    inconclusive: "I can’t see a clear improvement yet.",
  },
  "te-IN": {
    why: "అలా ఎందుకు చెప్పారు?",
    progress: "ఈసారి మెరుగైందా?",
    unavailable: "ఆ సూచనకు సంబంధించి కదలికలను స్పష్టంగా పోల్చలేకపోయాను.",
    pending: "పోల్చడానికి తర్వాతి రెప్ చూడాలి.",
    inconclusive: "ఇంకా స్పష్టమైన మెరుగుదల కనిపించలేదు.",
  },
  "hi-IN": {
    why: "ऐसा क्यों कहा?",
    progress: "इस बार बेहतर था?",
    unavailable: "उस सुझाव के लिए दोनों रेप की तुलना साफ़ तौर पर नहीं हो पाई।",
    pending: "तुलना के लिए अगला रेप देखना होगा।",
    inconclusive: "अभी साफ़ सुधार नहीं दिख रहा है।",
  },
  "ta-IN": {
    why: "ஏன் அப்படிச் சொன்னீர்கள்?",
    progress: "இந்த முறை இன்னும் நன்றாக இருந்ததா?",
    unavailable: "அந்த ஆலோசனைக்கான அசைவுகளைத் தெளிவாக ஒப்பிட முடியவில்லை.",
    pending: "ஒப்பிட அடுத்த ரெப்பைப் பார்க்க வேண்டும்.",
    inconclusive: "இன்னும் தெளிவான முன்னேற்றம் தெரியவில்லை.",
  },
  "kn-IN": {
    why: "ಹಾಗೆ ಏಕೆ ಹೇಳಿದಿರಿ?",
    progress: "ಈ ಬಾರಿ ಇನ್ನೂ ಚೆನ್ನಾಗಿತ್ತಾ?",
    unavailable: "ಆ ಸಲಹೆಗೆ ಸಂಬಂಧಿಸಿದ ಚಲನೆಗಳನ್ನು ಸ್ಪಷ್ಟವಾಗಿ ಹೋಲಿಸಲು ಆಗಲಿಲ್ಲ.",
    pending: "ಹೋಲಿಸಲು ಮುಂದಿನ ರೆಪ್ ನೋಡಬೇಕು.",
    inconclusive: "ಇನ್ನೂ ಸ್ಪಷ್ಟ ಸುಧಾರಣೆ ಕಾಣಿಸುತ್ತಿಲ್ಲ.",
  },
  "bn-IN": {
    why: "এমন বললেন কেন?",
    progress: "এবার কি আরও ভালো হয়েছে?",
    unavailable: "ওই পরামর্শের জন্য নড়াচড়াগুলো স্পষ্টভাবে তুলনা করতে পারিনি।",
    pending: "তুলনা করতে পরের রেপটা দেখতে হবে।",
    inconclusive: "এখনও স্পষ্ট উন্নতি দেখতে পাচ্ছি না।",
  },
  "mr-IN": {
    why: "असं का सांगितलं?",
    progress: "या वेळी जास्त चांगलं झालं का?",
    unavailable: "त्या सूचनेशी संबंधित हालचालींची नीट तुलना करता आली नाही.",
    pending: "तुलना करण्यासाठी पुढचा रेप पाहावा लागेल.",
    inconclusive: "अजून स्पष्ट सुधारणा दिसत नाही.",
  },
  "gu-IN": {
    why: "એવું કેમ કહ્યું?",
    progress: "આ વખતે વધુ સારું થયું?",
    unavailable: "એ સૂચનને લગતી હલનચલનની સ્પષ્ટ સરખામણી થઈ શકી નથી.",
    pending: "સરખામણી કરવા માટે આગળનો રેપ જોવો પડશે.",
    inconclusive: "હજુ સ્પષ્ટ સુધારો દેખાતો નથી.",
  },
  "ml-IN": {
    why: "എന്തിനാണ് അങ്ങനെ പറഞ്ഞത്?",
    progress: "ഇത്തവണ കൂടുതൽ നന്നായോ?",
    unavailable:
      "ആ നിർദേശവുമായി ബന്ധപ്പെട്ട ചലനങ്ങൾ വ്യക്തമായി താരതമ്യം ചെയ്യാൻ കഴിഞ്ഞില്ല.",
    pending: "താരതമ്യം ചെയ്യാൻ അടുത്ത റെപ്പ് കാണണം.",
    inconclusive: "ഇതുവരെ വ്യക്തമായ പുരോഗതി കാണുന്നില്ല.",
  },
  "pa-IN": {
    why: "ਇੰਝ ਕਿਉਂ ਕਿਹਾ?",
    progress: "ਕੀ ਇਸ ਵਾਰ ਬਿਹਤਰ ਸੀ?",
    unavailable: "ਉਸ ਸੁਝਾਅ ਨਾਲ ਜੁੜੀਆਂ ਹਰਕਤਾਂ ਦੀ ਸਾਫ਼ ਤੁਲਨਾ ਨਹੀਂ ਹੋ ਸਕੀ।",
    pending: "ਤੁਲਨਾ ਲਈ ਅਗਲਾ ਰੈਪ ਦੇਖਣਾ ਪਵੇਗਾ।",
    inconclusive: "ਅਜੇ ਸਾਫ਼ ਸੁਧਾਰ ਨਹੀਂ ਦਿਸ ਰਿਹਾ।",
  },
  "od-IN": {
    why: "ଏମିତି କାହିଁକି କହିଲେ?",
    progress: "ଏଥର ଆଗ ଅପେକ୍ଷା ଭଲ ହେଲା କି?",
    unavailable: "ସେହି ପରାମର୍ଶ ସହ ଜଡ଼ିତ ଚଳନଗୁଡ଼ିକୁ ସ୍ପଷ୍ଟ ଭାବେ ତୁଳନା କରିପାରିଲି ନାହିଁ।",
    pending: "ତୁଳନା କରିବାକୁ ପରବର୍ତ୍ତୀ ରେପ୍ ଦେଖିବାକୁ ପଡ଼ିବ।",
    inconclusive: "ଏଯାଏଁ ସ୍ପଷ୍ଟ ଉନ୍ନତି ଦେଖାଯାଉନାହିଁ।",
  },
};

export function evidencePrompts(lang: Lang) {
  return prompts[lang];
}

// Only whole utterances qualify. Leave instructions, symptoms, additional
// constraints and ambiguous replies to the existing voice controls.
function words(text: string) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u200c\u200d]/gu, "")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim()
    .replace(/^(?:(?:hey )?(?:forma|coach)|please) /u, "")
    .replace(/ (?:please|coach|forma)$/u, "");
}

const why = new Set(
  [
    ...Object.values(prompts).map((p) => p.why),
    "why",
    "why that cue",
    "show me why",
    "show me what you saw",
    "which rep was that",
    "show me the correction",
    "what did you notice",
    "why are you saying that",
    "why did you give me that cue",
    "why did you correct me",
    "what prompted that cue",
    "explain that cue",
    "explain the cue",
    "can you explain that cue",
    "why did you say that about my form",
    "ఎందుకు",
    "అలా ఎందుకు చెప్పావు",
    "ఆ cue ఎందుకు",
    "ఈ cue ఎందుకు",
    "ఆ క్యూ ఎందుకు",
    "enduku",
    "ala enduku cheppavu",
    "aa cue enduku",
    "cue enduku",
    "क्यों",
    "ऐसा क्यों बोला",
    "आपने ऐसा क्यों कहा",
    "ये cue क्यों दिया",
    "ये cue क्यों",
    "kyun",
    "kyon",
    "aisa kyun kaha",
    "ye cue kyun",
    "cue kyun diya",
    "ஏன்",
    "ಏಕೆ",
    "ಯಾಕೆ",
    "কেন",
    "કેમ",
    "എന്തിന്",
    "ਕਿਉਂ",
    "କାହିଁକି",
  ].map(words),
);

const progress = new Set(
  [
    ...Object.values(prompts).map((p) => p.progress),
    "did i improve",
    "did that get better",
    "how was the next rep",
    "show me the difference",
    "compare those reps",
    "did i correct it",
    "did that improve",
    "did i fix it",
    "did i fix that",
    "did that look better",
    "was that rep better",
    "was my last rep better",
    "is that better",
    "is my form better",
    "has my form improved",
    "did my form improve",
    "am i improving",
    "ఈసారి బాగుందా",
    "మెరుగైందా",
    "ఇప్పుడు బెటర్ గా ఉందా",
    "ఈసారి బెటర్ గా ఉందా",
    "ఈసారి better గా ఉందా",
    "ఇప్పుడు better గా ఉందా",
    "better అయిందా",
    "improve అయిందా",
    "eesari better ga unda",
    "ippudu better ga unda",
    "better ayinda",
    "improve ayinda",
    "सुधार हुआ",
    "क्या सुधार हुआ",
    "अब बेहतर है",
    "ये बेहतर था",
    "इस बार better था",
    "अब better है",
    "better हुआ",
    "improve हुआ",
    "is baar better tha",
    "ab better hai",
    "better hua",
    "improve hua",
  ].map(words),
);

export function evidenceQuestion(text: string): "why" | "progress" | undefined {
  const question = words(text);
  if (why.has(question)) return "why";
  if (progress.has(question)) return "progress";
}
