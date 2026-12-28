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
    "en-IN": `Your last squeeze took about ${t} seconds, from open palm to open palm.`,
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
