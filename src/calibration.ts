import { maxFrameGapMs } from "./tracker.ts";
import type { Lang } from "./domain.ts";

// Framing confidence, not an assessment of exercise technique or camera intrinsics.
// Coordinates here are source-video normalized coordinates, independent of the preview crop.
export type Landmark = { x: number; y: number; visibility?: number };
export type CalibrationStatus =
  "waiting" | "framing" | "back" | "closer" | "hold" | "ready";
export const calibrationHoldMs = 600;
export const calibrationTimeoutMs = 45000;

export function framing(id: number, points: Landmark[], preferredView = -1) {
  const visible = (i: number) => {
    const p = points[i];
    return (
      !!p &&
      (p.visibility ?? 0) >= 0.7 &&
      (p.visibility ?? 0) <= 1 &&
      Number.isFinite(p.x) &&
      Number.isFinite(p.y)
    );
  };
  const side = (s: number) =>
    (id === 1 ? [11, 13, 15, 23, 27] : [11, 23, 25, 27]).map((i) => i + s);
  const front = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
  const candidates =
    id === 2 || id === 3 || id === 5 ? [front] : [side(0), side(1)];
  const views = candidates.map((ids, view) => {
    if (!ids.every(visible))
      return { status: "framing" as const, view, confidence: 0 };
    const pts = ids.map((i) => points[i]);
    const length = (a: number, b: number) =>
      Math.hypot(points[a].x - points[b].x, points[a].y - points[b].y);
    const links =
      id === 1
        ? [
            [11 + view, 13 + view],
            [13 + view, 15 + view],
          ]
        : id === 0 || id === 4
          ? [
              [23 + view, 25 + view],
              [25 + view, 27 + view],
            ]
          : [
              [11, 12],
              [23, 24],
            ];
    if (links.some(([a, b]) => length(a, b) < 0.012))
      return { status: "framing" as const, view, confidence: 0 };
    const xs = pts.map((p) => p.x),
      ys = pts.map((p) => p.y);
    const l = Math.min(...xs),
      r = Math.max(...xs),
      t = Math.min(...ys),
      b = Math.max(...ys);
    const size = Math.max(r - l, b - t);
    const confidence = Math.min(...pts.map((p) => p.visibility!));
    // Leave margin for movement, rather than approving a pose already touching the edge.
    const status =
      l < 0.035 || r > 0.965 || t < 0.035 || b > 0.965
        ? "back"
        : size < 0.25
          ? "closer"
          : "ready";
    return { status, view, confidence } as const;
  });
  return (
    views.find((v) => v.status === "ready" && v.view === preferredView) ??
    views.find((v) => v.status === "ready") ??
    views.sort((a, b) => b.confidence - a.confidence)[0]
  );
}

// Require a sustained usable view on the same side; do not bridge camera stalls,
// missing frames or a momentary glimpse. A fresh gate is used for each setup.
export function calibrationGate() {
  let previous = -Infinity,
    since = -Infinity,
    view = -1,
    lastId = -1,
    frames = 0;
  function reset() {
    previous = since = -Infinity;
    view = -1;
    lastId = -1;
    frames = 0;
  }
  return {
    reset,
    frame(id: number, points: Landmark[], now: number): CalibrationStatus {
      if (!Number.isFinite(now)) {
        reset();
        return "waiting";
      }
      if (now <= previous || now - previous > maxFrameGapMs || id !== lastId)
        reset();
      previous = now;
      lastId = id;
      const result = framing(id, points, view);
      if (result.status !== "ready") {
        since = -Infinity;
        view = -1;
        frames = 0;
        return result.status;
      }
      if (result.view !== view) {
        view = result.view;
        since = now;
        frames = 0;
      }
      frames++;
      return frames >= 4 && now - since >= calibrationHoldMs ? "ready" : "hold";
    },
  };
}

export const calibrationText: Record<CalibrationStatus, string> = {
  waiting: "Waiting for camera frames…",
  framing: "Step fully into frame · Keep the required joints visible",
  back: "Move back or reposition the camera · Leave room to move",
  closer: "Move a little closer · You are too small in frame",
  hold: "Keep this view briefly · Checking framing…",
  ready: "Camera framing ready",
};

// One short, localizable instruction for a sustained framing problem. No
// listening or image upload is involved; the caller rate-limits speech.
const spoken = {
  "en-IN": [
    "Keep your whole body in the camera view.",
    "Move back a little or reposition the camera.",
    "Move a little closer.",
  ],
  "te-IN": [
    "మీ శరీరం మొత్తం కెమెరాలో కనిపించేలా చూసుకోండి.",
    "కొంచెం వెనక్కి వెళ్లండి లేదా కెమెరా స్థానం మార్చండి.",
    "కొంచెం దగ్గరకు రండి.",
  ],
  "hi-IN": [
    "अपना पूरा शरीर कैमरे में दिखाएँ।",
    "थोड़ा पीछे जाएँ या कैमरे की जगह बदलें।",
    "थोड़ा पास आएँ।",
  ],
  "ta-IN": [
    "உங்கள் முழு உடலும் கேமராவில் தெரியுமாறு இருங்கள்.",
    "சற்று பின்னால் செல்லுங்கள் அல்லது கேமராவை மாற்றி வையுங்கள்.",
    "சற்று அருகில் வாருங்கள்.",
  ],
  "kn-IN": [
    "ನಿಮ್ಮ ಸಂಪೂರ್ಣ ದೇಹ ಕ್ಯಾಮೆರಾದಲ್ಲಿ ಕಾಣುವಂತೆ ನೋಡಿಕೊಳ್ಳಿ.",
    "ಸ್ವಲ್ಪ ಹಿಂದೆ ಸರಿಯಿರಿ ಅಥವಾ ಕ್ಯಾಮೆರಾದ ಸ್ಥಾನ ಬದಲಿಸಿ.",
    "ಸ್ವಲ್ಪ ಹತ್ತಿರ ಬನ್ನಿ.",
  ],
  "bn-IN": [
    "আপনার পুরো শরীর ক্যামেরায় দেখা যাচ্ছে কি না নিশ্চিত করুন।",
    "একটু পিছিয়ে যান বা ক্যামেরার অবস্থান বদলান।",
    "একটু কাছে আসুন।",
  ],
  "mr-IN": [
    "तुमचे संपूर्ण शरीर कॅमेऱ्यात दिसू द्या.",
    "थोडे मागे जा किंवा कॅमेऱ्याची जागा बदला.",
    "थोडे जवळ या.",
  ],
  "gu-IN": [
    "તમારું આખું શરીર કેમેરામાં દેખાય તેમ રહો.",
    "થોડા પાછળ જાઓ અથવા કેમેરાની જગ્યા બદલો.",
    "થોડા નજીક આવો.",
  ],
  "ml-IN": [
    "ശരീരം മുഴുവൻ ക്യാമറയിൽ കാണുന്നുവെന്ന് ഉറപ്പാക്കുക.",
    "അൽപ്പം പിന്നോട്ട് പോകുക അല്ലെങ്കിൽ ക്യാമറയുടെ സ്ഥാനം മാറ്റുക.",
    "അൽപ്പം അടുത്തേക്ക് വരിക.",
  ],
  "pa-IN": [
    "ਆਪਣਾ ਪੂਰਾ ਸਰੀਰ ਕੈਮਰੇ ਵਿੱਚ ਦਿਖਾਓ।",
    "ਥੋੜ੍ਹਾ ਪਿੱਛੇ ਜਾਓ ਜਾਂ ਕੈਮਰੇ ਦੀ ਜਗ੍ਹਾ ਬਦਲੋ।",
    "ਥੋੜ੍ਹਾ ਨੇੜੇ ਆਓ।",
  ],
  "od-IN": [
    "ଆପଣଙ୍କ ପୂରା ଶରୀର କ୍ୟାମେରାରେ ଦେଖାଯାଉ।",
    "ଟିକେ ପଛକୁ ଯାଆନ୍ତୁ କିମ୍ବା କ୍ୟାମେରାର ସ୍ଥାନ ବଦଳାନ୍ତୁ।",
    "ଟିକେ ପାଖକୁ ଆସନ୍ତୁ।",
  ],
} satisfies Record<Lang, readonly [string, string, string]>;
export function calibrationSpeech(lang: Lang, status: CalibrationStatus) {
  return status === "framing"
    ? spoken[lang][0]
    : status === "back"
      ? spoken[lang][1]
      : status === "closer"
        ? spoken[lang][2]
        : undefined;
}
