import type { CoachContext, CoachReply } from "./memory";
import type { Lang, Plan } from "./domain";
async function send(path: string, data: object, signal?: AbortSignal) {
  const voice = data instanceof Blob;
  const response = await fetch("/api/" + path, {
    method: "POST",
    headers: {
      "X-Forma": "1",
      "Content-Type": voice ? data.type.split(";")[0] : "application/json",
    },
    body: voice ? data : JSON.stringify(data),
    signal,
  });
  if (!response.ok)
    throw Error(
      (await response.json().catch(() => null))?.error ||
        "Coach unavailable. Please try again.",
    );
  return response;
}
export async function listen(blob: Blob): Promise<string> {
  return (await (await send("listen", blob)).json()).text;
}
export async function ask(
  text: string,
  plan: Plan,
  lang: Lang,
  summary?: string,
  context?: CoachContext,
): Promise<CoachReply> {
  return (await send("coach", { text, lang, plan, summary, context })).json();
}
let player: HTMLAudioElement | undefined,
  controller: AbortController | undefined;
export function quiet() {
  controller?.abort();
  if (player) {
    player.pause();
    URL.revokeObjectURL(player.src);
    player = undefined;
  }
}
export async function speak(text: string, lang: Lang) {
  quiet();
  const ac = (controller = new AbortController());
  try {
    const audio = await (await send("speak", { text, lang }, ac.signal)).blob();
    if (ac.signal.aborted) return;
    const url = URL.createObjectURL(audio);
    player = new Audio(url);
    player.onended = () => URL.revokeObjectURL(url);
    await player.play();
  } catch (e) {
    if (!ac.signal.aborted) throw e;
  }
}

export async function preview(plan: Plan, lang: Lang): Promise<string> {
  return (await (await send("preview", { plan, lang })).json()).text;
}
