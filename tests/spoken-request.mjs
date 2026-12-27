import { apiPost } from "../src/voice.ts";

export function speechPost(page, text) {
  return apiPost({ text, lang: "te-IN" }, new URL(page.url()).protocol);
}

export async function speakIntoTestMic(page, prompt) {
  // Bulbul produces the sample. Route its decoded audio through the same
  // MediaRecorder and Saaras upload path used by the real microphone.
  await page.evaluate(
    async (post) => {
      const r = await fetch("/api/speak", post);
      if (!r.ok) throw Error("The server could not create a synthetic clip.");
      const audio = new AudioContext();
      const sample = await audio.decodeAudioData(await r.arrayBuffer());
      const output = audio.createMediaStreamDestination();
      const source = audio.createBufferSource();
      source.buffer = sample;
      source.connect(output);
      window.clipFinished = new Promise(
        (resolve) => (source.onended = resolve),
      );
      navigator.mediaDevices.getUserMedia = async () => {
        await audio.resume();
        source.start(audio.currentTime + 0.25);
        return output.stream;
      };
    },
    await speechPost(page, prompt),
  );
}
