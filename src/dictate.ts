import { validKg, type Lang } from "./domain.ts";
import { dictateCopy } from "./dictateCopy.ts";
import { apiPost, listen, speakAndWait } from "./voice.ts";
import { voiceCommand } from "./voiceIntent.ts";
import { prompts } from "./voicePrompts.ts";
import { captureReply } from "./voiceWindow.ts";
import type { SetLog } from "./training.ts";

type Pair = { kg: number; effort: number };
type Reply =
  ({ kind: "proposal" } & Pair) | { kind: "stop" | "skip" | "unclear" };
export type Dictation = {
  line: string;
  phase: "speaking" | "opening" | "listening" | "checking";
};

async function propose(blob: Blob, signal: AbortSignal): Promise<Reply> {
  const response = await fetch("/api/dictate", {
    ...(await apiPost(blob)),
    signal,
  });
  if (!response.ok) throw new Error("Dictate unavailable.");
  const data = await response.json();
  if (data?.kind === "stop" || data?.kind === "skip")
    return { kind: data.kind };
  if (
    data?.kind !== "proposal" ||
    !validKg(data.kg) ||
    !Number.isInteger(data.effort) ||
    data.effort < 1 ||
    data.effort > 10
  )
    return { kind: "unclear" };
  return { kind: "proposal", kg: data.kg, effort: data.effort };
}

// Use the original microphone window and speech playback. A transcript
// from Dictate can never confirm itself, even if the speaker also said yes.
const services = { propose, listen, speakAndWait, captureReply };
export async function dictateSets(
  sets: SetLog[],
  lang: Lang,
  signal: AbortSignal,
  show: (view: Dictation) => void,
  commit: (index: number, pair: Pair) => boolean,
  io = services,
) {
  const words = dictateCopy[lang];
  const names = prompts(lang).moves;
  const check = () => signal.throwIfAborted();
  const timeout = () => AbortSignal.any([signal, AbortSignal.timeout(18000)]);
  let saved = 0;
  let prefix = "";
  const stopped = () =>
    saved
      ? `${saved} saved. Voice logging stopped.`
      : "Voice logging stopped. No set details changed.";
  for (let i = 0; i < sets.length; i++) {
    const row = sets[i];
    if (row.kg !== undefined || row.effort !== undefined) continue;
    let pending: Pair | undefined;
    // Two attempts with a separate readback each. Silence ends the conversation.
    for (let turn = 0; turn < 4; turn++) {
      check();
      const line =
        prefix +
        `Set ${i + 1}. ${names[row.id]}. ` +
        (pending ? words.read(pending.kg, pending.effort) : words.ask);
      prefix = "";
      show({ line, phase: "speaking" });
      await io.speakAndWait(line, lang, signal);
      check();
      show({ line, phase: "opening" });
      const clip = await io.captureReply(signal, () =>
        show({ line, phase: "listening" }),
      );
      check();
      if (!clip) return stopped();
      show({ line, phase: "checking" });
      if (pending) {
        const heard = (await io.listen(clip, timeout())).trim();
        check();
        const command = voiceCommand(heard);
        if (command === "accept") {
          if (!commit(i, pending))
            return "Couldn’t save this set. Reopen Activity to check the latest details.";
          saved++;
          prefix = words.saved + " ";
          break;
        }
        if (command === "repeat" && turn < 3) continue;
        if (!heard || command || /\bcancel\b/iu.test(heard)) return stopped();
        // A qualified yes or a correction invalidates the old proposal.
        pending = undefined;
      }
      if (turn === 3) return stopped();
      const answer = await io.propose(clip, timeout());
      check();
      if (answer.kind === "stop") return stopped();
      if (answer.kind === "skip") break;
      pending =
        answer.kind === "proposal"
          ? { kg: answer.kg, effort: answer.effort }
          : undefined;
      if (!pending && turn > 0) return stopped();
    }
  }
  if (prefix) {
    show({ line: words.saved, phase: "speaking" });
    await io.speakAndWait(words.saved, lang, signal).catch(() => {});
  }
  return saved ? "Set details saved" : stopped();
}
