import type { Trial } from "./formMetrics.ts";
import { sameView } from "./repReplay.ts";

// Same uninterrupted set, consecutive camera counts, comparable orientation
// and image scale. A manual rep or the loss of a joint breaks the link.
export function comparable(a: Trial | undefined, b: Trial | undefined) {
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
    x.segment === y?.segment &&
    x.replay &&
    y.replay &&
    sameView(x.replay, y.replay, a.id)
  );
}
