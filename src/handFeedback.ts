import type { Lang } from "./domain.ts";

// Camera timestamps span the last open palm before closing to the first
// frame of a confirmed reopening. Never infer grip strength or form.
export function squeezeTime(ms: number) {
  return (ms / 1000).toFixed(1);
}

export function handAnswer(lang: Lang, times: number[]) {
  const ms = times.at(-1);
  if (!ms || !Number.isFinite(ms) || ms < 100) return;
  const t = squeezeTime(ms);
  return {
    "en-IN": `Last squeeze, about ${t} seconds.`,
    "te-IN": `మీ చివరి రెప్‌లో అరచేయి మూసి మళ్లీ తెరవడానికి దాదాపు ${t} సెకన్లు పట్టింది.`,
    "hi-IN": `पिछली बार मुट्ठी बंद करके फिर खोलने में करीब ${t} सेकंड लगे।`,
    "ta-IN": `கடைசியாகக் கையை மூடித் திறக்க சுமார் ${t} விநாடிகள் எடுத்தது.`,
    "kn-IN": `ಕೊನೆಯ ಬಾರಿ ಕೈ ಮುಚ್ಚಿ ಮತ್ತೆ ತೆರೆಯಲು ಸುಮಾರು ${t} ಸೆಕೆಂಡುಗಳು ಬೇಕಾದವು.`,
    "bn-IN": `শেষবার মুঠো বন্ধ করে আবার খুলতে প্রায় ${t} সেকেন্ড লেগেছে।`,
    "mr-IN": `शेवटच्या वेळी मूठ बंद करून पुन्हा उघडायला सुमारे ${t} सेकंद लागले.`,
    "gu-IN": `છેલ્લે મુઠ્ઠી બંધ કરીને ફરી ખોલવામાં લગભગ ${t} સેકન્ડ લાગ્યા.`,
    "ml-IN": `അവസാനം കൈ അടച്ച് വീണ്ടും തുറക്കാൻ ഏകദേശം ${t} സെക്കൻഡ് എടുത്തു.`,
    "pa-IN": `ਪਿਛਲੀ ਵਾਰ ਮੁੱਠੀ ਬੰਦ ਕਰਕੇ ਦੁਬਾਰਾ ਖੋਲ੍ਹਣ ਵਿੱਚ ਲਗਭਗ ${t} ਸਕਿੰਟ ਲੱਗੇ।`,
    "od-IN": `ଶେଷ ଥର ମୁଠା ବନ୍ଦ କରି ପୁଣି ଖୋଲିବାକୁ ପ୍ରାୟ ${t} ସେକେଣ୍ଡ ଲାଗିଲା।`,
  }[lang];
}

// Compare only complete, measured sets. Round once at the display precision.
export function handSummary(times: number[], reps: number) {
  if (
    !reps ||
    times.length !== reps ||
    times.some((t) => !Number.isFinite(t) || t < 100)
  )
    return;
  const fastest = Math.min(...times),
    slowest = Math.max(...times);
  const average = squeezeTime(times.reduce((a, b) => a + b, 0) / reps);
  const spread = slowest - fastest;
  const delta = times[reps - 1] - times[0];
  const insight =
    reps < 2
      ? "One rep timed. Repeat the set to compare your pace."
      : spread < 100
        ? "Less than a tenth of a second separated your fastest and slowest reps."
        : Math.abs(delta) >= 100 && Math.abs(delta) >= spread * 0.75
          ? `Your last rep was ${squeezeTime(Math.abs(delta))} seconds ${delta < 0 ? "quicker" : "longer"} than your first.`
          : `Your fastest and slowest reps were ${squeezeTime(spread)} seconds apart.`;
  return {
    average,
    fastest: squeezeTime(fastest),
    slowest: squeezeTime(slowest),
    insight,
  };
}

export function handRecap(lang: Lang, times: number[], reps: number) {
  const stats = handSummary(times, reps);
  if (!stats) return;
  const t = stats.average;
  return {
    "en-IN":
      reps === 1
        ? `One rep in ${t} seconds. That’s your set.`
        : `That’s ${reps} reps, averaging ${t} seconds each. ${stats.insight}`,
    "te-IN": `${reps} రెప్స్ పూర్తి చేశారు. ఒక్కో రెప్‌కి సగటున ${t} సెకన్లు పట్టింది.`,
    "hi-IN": `${reps} रेप पूरे हुए। हर रेप में औसतन ${t} सेकंड लगे।`,
    "ta-IN": `${reps} முறை முடித்தீர்கள். ஒவ்வொரு முறையும் சராசரியாக ${t} வினாடிகள் எடுத்தது.`,
    "kn-IN": `${reps} ಬಾರಿ ಮುಗಿಸಿದ್ದೀರಿ. ಪ್ರತಿ ಬಾರಿಯೂ ಸರಾಸರಿ ${t} ಸೆಕೆಂಡುಗಳು ಬೇಕಾದವು.`,
    "bn-IN": `${reps} বার শেষ করেছেন। প্রতিবার গড়ে ${t} সেকেন্ড লেগেছে।`,
    "mr-IN": `${reps} रेप पूर्ण झाले. प्रत्येक रेपला सरासरी ${t} सेकंद लागले.`,
    "gu-IN": `${reps} રેપ પૂરા થયા. દરેક રેપમાં સરેરાશ ${t} સેકન્ડ લાગી.`,
    "ml-IN": `${reps} തവണ പൂർത്തിയാക്കി. ഓരോ തവണയും ശരാശരി ${t} സെക്കൻഡ് എടുത്തു.`,
    "pa-IN": `${reps} ਰੈਪ ਪੂਰੇ ਹੋਏ। ਹਰ ਰੈਪ ਨੂੰ ਔਸਤਨ ${t} ਸਕਿੰਟ ਲੱਗੇ।`,
    "od-IN": `${reps} ଥର ସମ୍ପୂର୍ଣ୍ଣ କଲେ। ପ୍ରତି ଥର ହାରାହାରି ${t} ସେକେଣ୍ଡ ଲାଗିଲା।`,
  }[lang];
}
