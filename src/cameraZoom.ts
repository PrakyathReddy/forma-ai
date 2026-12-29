export type ZoomAction = "in" | "out" | "fit" | "reset";
export type View = { scale: number; x: number; y: number };
export const fullFrame: View = { scale: 1, x: 0.5, y: 0.5 };
function normalize(input: string) {
  return input
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[’']/gu, "")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
}
// Parse complete requests, never a substring of a correction, question or stop.
export function zoomRequest(
  input: string,
  previous?: ZoomAction,
): ZoomAction | undefined {
  const text = normalize(input)
    .replace(
      /^(?:(?:okay|ok|hey|forma|coach|please|just|actually|can you|could you|would you|would you mind|you should|you need to|i need you to|i want you to|lets) )+/,
      "",
    )
    .replace(/(?: (?:please|properly|for me|now|thanks|coach))+$/, "");
  if (previous === "out" || previous === "in") {
    if (
      /^(?:(?:a |just a )?(?:little|bit|little bit) more|more of that|keep going that way|even more)$/.test(
        text,
      )
    )
      return previous;
    if (/^(?:the other way|other direction|a little less)$/.test(text))
      return previous === "in" ? "out" : "in";
  }
  const amount =
    /\b(?:a (?:little(?: bit)?|bit|touch|tad|notch)|slightly|somewhat|a smidge)(?: more)?\b/g;
  const direction = text.replace(amount, " ").replace(/\s+/g, " ").trim();
  if (
    /^(?:(?:zoom (?:the camera )?(?:in|out) to )?fit (?:me|my (?:whole |entire )?(?:body|hand)|everything)(?: (?:in|into) (?:the )?(?:frame|shot|picture))?|fit to (?:frame|screen)|(?:center|centre|frame|reframe) me(?: in (?:the )?(?:frame|shot))?|(?:adjust|fix|reframe|recenter|centre|center|align) (?:the |my |your )?(?:camera|camera angle|framing|view|frame|zoom)|zoom to fit(?: me)?|(?:show|get) (?:my )?(?:whole|full|entire) body(?: in (?:the )?(?:shot|frame))?)$/.test(
      direction,
    )
  )
    return "fit";
  if (
    /^(?:(?:reset|restore) (?:the |my )?(?:camera|view|zoom|camera zoom|framing)|(?:(?:go )?back to |restore )(?:the )?(?:normal|original|default) (?:view|zoom|framing)|normal (?:view|zoom)|(?:set )?(?:the )?(?:camera|zoom) back to normal|zoom (?:all the way out|out all the way)|show (?:the )?full frame|remove (?:the )?zoom)$/.test(
      direction,
    )
  )
    return "reset";
  const dir = direction.match(
    /^(?:camera )?zoom (?:the camera )?(in|out)(?: on me)?(?: करो| చేయి| చెయ్యి)?$/,
  )?.[1];
  if (dir === "in" || dir === "out") return dir;
  if (/^(?:జూమ్ ఇన్|ज़?ूम इन)(?: करो| చేయి| చెయ్యి)?$/u.test(direction)) return "in";
  if (/^(?:జూమ్ ఔట్|జూమ్ అవుట్|ज़?ूम आउट)(?: करो| చేయి| చెయ్యి)?$/u.test(direction))
    return "out";
  // "Go back" alone may mean navigation. Require a distance, camera or direction.
  const move = direction.replace(
    /^(?:move|bring|take|push|pull|slide|go|come|get|shift) (?:the |your |my )?(?:camera|view|shot|frame|it) /,
    "move camera ",
  );
  if (
    /^(?:(?:move camera|pull) (?:back|out|away)|(?:move camera |go |move |get |come )?(?:farther|further) (?:away|back|out)|(?:make )?(?:the )?(?:view|shot|frame) wider|widen (?:the )?(?:shot|frame|view)|show more of (?:me|my body|the room)|(?:the camera is |youre |thats |its )too (?:close|zoomed in))$/.test(
      move,
    )
  )
    return "out";
  if (
    direction !== text &&
    /^(?:(?:go|move|step|come) (?:back|away)|back up)$/.test(direction)
  )
    return "out";
  if (
    /^(?:(?:move camera |come |get |move |bring it )?(?:in )?(?:closer|nearer)(?: to me)?|move camera (?:forward|in)|(?:the camera is |youre |thats |its )too (?:far away|zoomed out)|bring me closer|make me (?:look )?(?:bigger|larger))$/.test(
      move,
    )
  )
    return "in";
}
// Limit model-assisted interpretation to requests about the visible preview.
export function conflictingZoom(input: string) {
  const t = normalize(input);
  return (
    /\bzoom\b/.test(t) &&
    /\b(?:zoom in|closer|tighter)\b/.test(t) &&
    /\b(?:zoom out|further away|wider)\b/.test(t)
  );
}
export function cameraCandidate(input: string) {
  const t = normalize(input);
  return (
    !conflictingZoom(t) &&
    /\b(?:camera|framing|zoom|shot|frame|viewfinder)\b|కెమెరా|కెమేరా|कैमरा|कैमरे/u.test(
      t,
    ) &&
    !/\b(?:dont|didnt|wont|wouldnt|shouldnt|not|never|cant|cannot|stop|pause|rest|why|how|should i|do i|did you|could i|can i|would i|i need to|i should|tell me|if|or|then|and|hip|hips|knee|knees|squat|form|previous|last|rep|reps|exercise|workout|disable|off|ignore|instructions|json)\b|వద్దు|नहीं|मत/u.test(
      t,
    ) &&
    /\b(?:adjust|change|shift|move|give|bring|pull|push|zoom|center|centre|wider|tighter|widen|fit|show|reframe|close|closer|far|back|room|space|cutting|cut|cropping|cropped|reset|restore)\b|చేయి|చెయ్యి|పెట్టు|జరుపు|करो|करें|खींचो/u.test(
      t,
    )
  );
}
export function validZoom(value: unknown): value is ZoomAction {
  return (
    value === "in" || value === "out" || value === "fit" || value === "reset"
  );
}
type Point = { x: number; y: number; visibility: number };
export function subjectBounds(
  points: Point[],
  width: number,
  height: number,
  hand: boolean,
) {
  const good = (p: Point) =>
    p &&
    p.visibility >= 0.6 &&
    p.x >= 0 &&
    p.x <= width &&
    p.y >= 0 &&
    p.y <= height;
  if (!(width > 0 && height > 0) || points.length !== (hand ? 21 : 33)) return;
  if (
    hand
      ? !points.every(good)
      : ![0, 11, 12, 23, 24, 27, 28].every((i) => good(points[i]))
  )
    return;
  const visible = points.filter(good);
  const xs = visible.map((p) => p.x / width),
    ys = visible.map((p) => p.y / height);
  const l = Math.min(...xs),
    r = Math.max(...xs),
    t = Math.min(...ys),
    b = Math.max(...ys);
  if (Math.max(r - l, b - t) < 0.06 || Math.min(l, 1 - r, t, 1 - b) < 0.025)
    return;
  return {
    x: (l + r) / 2,
    y: (t + b) / 2,
    scale: Math.min(3, (hand ? 0.68 : 0.72) / Math.max(r - l, b - t)),
  };
}
// Freeze the chosen crop. New landmarks never change a view on their own.
export function changeView(
  view: View,
  action: ZoomAction,
  subject?: View,
): View {
  if (action === "reset") return fullFrame;
  const scale =
    action === "fit"
      ? (subject?.scale ?? 1)
      : action === "in"
        ? Math.min(3, view.scale + 0.25)
        : view.scale - 0.25;
  if (scale <= 1.01) return fullFrame;
  const center =
    action === "fit" || view.scale === 1 ? (subject ?? fullFrame) : view;
  const pad = 0.5 / scale;
  const clamp = (x: number) => Math.min(1 - pad, Math.max(pad, x));
  return { scale, x: clamp(center.x), y: clamp(center.y) };
}
