import { isVoice, type Voice } from "./coachVoices.ts";
const key = "forma.coachVoice";
function load(): Voice {
  try {
    const saved = localStorage.getItem(key);
    if (isVoice(saved)) return saved;
  } catch {}
  return "Shubh";
}
// Keep the current tab stable if another tab changes its preferences mid-set.
let active = load();
export function currentVoice() {
  return active;
}
export function chooseVoice(voice: Voice) {
  active = voice;
  try {
    localStorage.setItem(key, voice);
    return true;
  } catch {
    return false;
  }
}
