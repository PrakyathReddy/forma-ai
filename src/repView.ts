import type { Trial } from "./formMetrics.ts";
import { sameView } from "./repReplay.ts";

// Same uninterrupted set, consecutive camera counts, comparable orientation
// and image scale. A manual rep or the loss of a joint breaks the link.
function paired(
  a: Trial | undefined,
  b: Trial | undefined,
  afterQuestion: boolean,
) {
  const x = a?.metrics,
    y = b?.metrics;
  return !!(
    a &&
    b &&
    a.set === b.set &&
    a.id === b.id &&
    b.number === a.number + 1 &&
    x?.segment &&
    x.side === y?.side &&
    y?.segment &&
    (x.segment === y.segment || (afterQuestion && x.segment === y.cueFrom)) &&
    x.replay &&
    y.replay &&
    sameView(x.replay, y.replay, a.id)
  );
}

export const comparable = (a?: Trial, b?: Trial) => paired(a, b, false);

// A voice interruption starts a new scoring segment. Only a prior cue
// may cross it, with a separate continuous view check.
export const comparableCue = (a?: Trial, b?: Trial) =>
  paired(a, b, a?.confirmedAt !== undefined);

export const comparablePath = (a?: Trial, b?: Trial) =>
  paired(a, b, !!a?.pathCue && a.pathCue === a.metrics?.focus);
