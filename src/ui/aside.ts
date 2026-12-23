/* A phone held sideways has very little height, and a page needs all of it. Whatever explains something stands beside the
   page there, under the buttons: over it, it would be standing on the very thing that is being looked at. */

/** left, top, right, bottom */
export type Edges = [number, number, number, number];
/** less height than this, and there is none to spare */
export const LOW = 520;

/** The strip to the right of the page, as wide as it is free. `bar` is what it hangs from, `foot` the things along the
    bottom of the glass, which it stops above if they reach that far, and `floor` where it stops if they do not. When the
    page has been brought so near that it is everywhere, the strip is only as wide as it has to be. */
export function aside(high: number, bar: Edges, page: Edges | null, foot: Edges[], floor: number, k = 1): Edges | null {
  if (high >= LOW) return null;
  const right = bar[2],
    top = bar[3] + 8,
    least = right - 132 * k,
    most = right - 240 * k,
    past = page ? page[2] + 8 : right,
    left = past <= least ? Math.max(past, most) : right - 168 * k;
  return [left, top, right, Math.min(floor, ...foot.filter((f) => f[2] > left && f[0] < right).map((f) => f[1] - 8))];
}
export const over = (a: Edges, b: Edges) =>
  Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
