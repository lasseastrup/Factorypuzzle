/* Labels that may stand anywhere along something, and would rather not stand on one another. */

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** a label of a certain size, and the places it could have, the best first; `c` is what it costs to be there, in square pixels of standing on somebody */
export interface Loose {
  w: number;
  h: number;
  at: { x: number; y: number; c?: number }[];
}

const over = (a: Box, b: Box) =>
  Math.max(0, (a.w + b.w) / 2 - Math.abs(a.x - b.x)) * Math.max(0, (a.h + b.h) / 2 - Math.abs(a.y - b.y));

/** Which of its places each should take. Those with the least choice choose first, and then everybody may think again. */
export function spread(still: Box[], loose: Loose[]): number[] {
  const got: number[] = loose.map(() => -1),
    box = (i: number, k: number): Box => ({ x: loose[i].at[k].x, y: loose[i].at[k].y, w: loose[i].w, h: loose[i].h });
  const order = loose
    .map((_, i) => i)
    .filter((i) => loose[i].at.length)
    .sort((a, b) => loose[a].at.length - loose[b].at.length);
  for (let round = 0; round < 4; round++) {
    let moved = false;
    for (const i of order) {
      let best = Infinity,
        to = 0;
      for (let k = 0; k < loose[i].at.length; k++) {
        const b = box(i, k);
        let c = k * 3 + (loose[i].at[k].c || 0) + (k === got[i] ? -2 : 0);
        for (const s of still) c += over(b, s);
        for (const j of order) if (j !== i && got[j] >= 0) c += over(b, box(j, got[j]));
        if (c < best) {
          best = c;
          to = k;
        }
      }
      if (got[i] !== to) {
        got[i] = to;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return got;
}
