export type ZoomAction = "in" | "out" | "fit" | "reset";
export type View = { scale: number; x: number; y: number };
export const fullFrame: View = { scale: 1, x: 0.5, y: 0.5 };
export function zoomRequest(input: string): ZoomAction | undefined {
  const text = input
    .toLowerCase()
    .replace(/[,.!?।？]/gu, " ")
    .trim()
    .replace(/\s+/g, " ")
    .replace(
      /^(?:hey )?(?:forma |coach )?(?:can you |could you |would you )?(?:please )?/,
      "",
    )
    .replace(/(?: (?:please|a bit|a little|slightly|properly|for me))+$/, "");
  if (
    /^(?:(?:zoom (?:the camera )?(?:in|out) to )?fit (?:me|my body|my hand|everything)(?: (?:in|into) (?:the )?frame)?|fit to (?:frame|screen)|frame me|adjust the camera|zoom to fit(?: me)?)$/.test(
      text,
    )
  )
    return "fit";
  if (
    /^(?:reset (?:the )?(?:camera|view|zoom|camera zoom)|normal (?:view|zoom)|(?:set )?(?:the )?(?:camera|zoom) back to normal|zoom all the way out|show (?:the )?full frame)$/.test(
      text,
    )
  )
    return "reset";
  const dir = text.match(
    /^(?:camera )?zoom (?:the camera )?(in|out)(?: on me)?(?: करो| చేయి| చెయ్యి)?$/,
  )?.[1];
  if (dir === "in" || dir === "out") return dir;
  if (/^(?:జూమ్ ఇన్|ज़?ूम इन)(?: करो| చేయి| చెయ్యి)?$/u.test(text)) return "in";
  if (/^(?:జూమ్ ఔట్|జూమ్ అవుట్|ज़?ूम आउट)(?: करो| చేయి| చెయ్యి)?$/u.test(text))
    return "out";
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
