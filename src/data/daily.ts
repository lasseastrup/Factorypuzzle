/* A page for every day there is.

   It is written backwards. A factory is thought of first and actually built, with the same router and the
   same solver the player has; if it rings, the factory is taken away again and what is left is the page.
   So every day has at least one answer, and the answer is known. Like a crossword, it is easier on Monday.

   There are three editions of it, because nobody should be handed a machine they have not met yet: the
   first is all iron, the second has copper in it, and the third has everything. */

import { MACHINES, type ItemId, type MachineType } from '../sim/defs.ts';
import { solvePlot } from '../sim/flatten.ts';
import { openLevel, replay, verdict } from '../model/level.ts';
import { spot } from '../model/edit.ts';
import { footprint, type Plot } from '../model/types.ts';
import type { Card, Level, Step } from './levels.ts';

const rng = (s: string) => {
  let a = 2166136261;
  for (let i = 0; i < s.length; i++) a = Math.imul(a ^ s.charCodeAt(i), 16777619);
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

interface Bit {
  id: string;
  type: MachineType;
  recipe?: string;
  item?: ItemId;
  rate?: number;
  col: number;
  rot?: number;
  from: string[];
}
/** a factory, before anybody has decided where to put it */
class Draft {
  bits: Bit[] = [];
  edges: [string, string, number][] = [];
  private n = 0;
  private add(b: Omit<Bit, 'id'>, tier = 1) {
    const id = b.type[0] + ++this.n;
    this.bits.push({ ...b, id });
    for (const f of b.from) this.edges.push([f, id, tier]);
    return id;
  }
  private col(from: string[]) {
    return Math.max(...from.map((f) => this.bits.find((b) => b.id === f)!.col)) + 1;
  }
  seam(item: ItemId, rate: number) {
    return this.add({ type: 'drill', item, rate, col: 0, from: [] });
  }
  m(type: MachineType, from: string[], recipe?: string, tier = 1) {
    return this.add({ type, recipe, col: this.col(from), from }, tier);
  }
  bell(item: ItemId, rate: number, from: string[], tier = 1) {
    return this.add({ type: 'bell', item, rate, col: 99, from }, tier);
  }
  back(from: string, to: string) {
    this.edges.push([from, to, 1]);
  }
}
type Plan = [string, (d: Draft, r: () => number) => void];
/* the parts factories are made of */
const smelt = (d: Draft, s: string, n: number, t = 1) => Array.from({ length: n }, () => d.m('furnace', [s], undefined, t));
const board = (d: Draft, f: string) => d.m('press', [f]),
  stick = (d: Draft, f: string) => d.m('mill', [f]),
  nails = (d: Draft, f: string) => d.m('lathe', [stick(d, f)]);
/** plates from one furnace and screws from another */
const clock = (d: Draft, a: string, b: string) => {
  const p = board(d, a),
    l = nails(d, b),
    e = d.m('bench', [p], 'escape');
  d.edges.push([l, e, 2]);
  return e;
};
const PLANS: Plan[][] = [
  /* Monday */
  [
    [
      'Bread and Butter',
      (d) => {
        const [a, b] = smelt(d, d.seam('ore', 60), 2);
        d.bell('ingot', 30, [a]);
        d.bell('rod', 30, [d.m('mill', [b])]);
      },
    ],
    [
      'Half and Half',
      (d) => {
        const [a, b] = smelt(d, d.seam('ore', 60), 2);
        d.bell('ingot', 30, [a]);
        d.bell('plate', 20, [d.m('press', [b])]);
      },
    ],
    [
      'Side by Side',
      (d) => {
        const [a] = smelt(d, d.seam('ore', 30), 1),
          [b] = smelt(d, d.seam('ore', 30), 1);
        d.bell('plate', 20, [board(d, a)]);
        d.bell('rod', 30, [stick(d, b)]);
      },
    ],
    [
      'Two Kinds',
      (d) => {
        const a = d.seam('ore', 30),
          b = d.seam('cuore', 30);
        d.bell('cuingot', 30, smelt(d, b, 1));
        d.bell('plate', 20, [d.m('press', smelt(d, a, 1))]);
      },
    ],
  ],
  /* Tuesday */
  [
    [
      'Small Things',
      (d) => {
        const [a, b] = smelt(d, d.seam('ore', 60), 2);
        d.bell('screw', 90, [d.m('lathe', [d.m('mill', [a])])], 2);
        d.bell('ingot', 30, [b]);
      },
    ],
    [
      'Nuts and Boards',
      (d) => {
        const [a, b] = smelt(d, d.seam('ore', 60), 2);
        d.bell('screw', 90, [d.m('lathe', [d.m('mill', [a])])], 2);
        d.bell('plate', 20, [d.m('press', [b])]);
      },
    ],
    [
      'Boards, Mostly',
      (d) => {
        const [a, b] = smelt(d, d.seam('ore', 60), 2),
          [c] = smelt(d, d.seam('ore', 30), 1);
        d.bell('plate', 40, [board(d, a), board(d, b)]);
        d.bell('rod', 30, [stick(d, c)]);
      },
    ],
    [
      'A Pair of Pairs',
      (d) => {
        const a = d.seam('ore', 60),
          [p, q] = smelt(d, a, 2);
        d.bell('plate', 40, [d.m('press', [p]), d.m('press', [q])]);
        const c = d.seam('cuore', 30);
        d.bell('pipe', 60, [d.m('mill', smelt(d, c, 1))]);
      },
    ],
  ],
  /* Wednesday */
  [
    [
      'Long and Short',
      (d) => {
        const [a, b] = smelt(d, d.seam('ore', 60), 2),
          [c] = smelt(d, d.seam('ore', 30), 1);
        d.bell('rod', 30, [stick(d, a)]);
        d.bell('screw', 90, [nails(d, b)], 2);
        d.bell('ingot', 30, [c]);
      },
    ],
    [
      'The Same Again',
      (d) => {
        const [a, b] = smelt(d, d.seam('ore', 60), 2);
        d.bell('screw', 90, [nails(d, a)], 2);
        d.bell('screw', 90, [nails(d, b)], 2);
      },
    ],
    [
      'Crossing',
      (d) => {
        const a = d.seam('ore', 60),
          c = d.seam('cuore', 30),
          [p, q] = smelt(d, a, 2);
        d.bell('pipe', 60, [d.m('mill', smelt(d, c, 1))]);
        d.bell('plate', 20, [d.m('press', [p])]);
        d.bell('rod', 30, [d.m('mill', [q])]);
      },
    ],
    [
      'Sand, Mostly',
      (d) => {
        const c = d.m('crucible', [d.seam('sand', 60)]);
        d.bell('glass', 40, [c]);
        d.bell('slag', 20, [c]);
        const a = d.seam('ore', 30);
        d.bell('plate', 20, [d.m('press', smelt(d, a, 1))]);
      },
    ],
    [
      'Glass for Two',
      (d) => {
        const c = d.m('crucible', [d.seam('sand', 60)]);
        d.bell('glass', 20, [c]);
        d.bell('glass', 20, [c]);
        d.bell('slag', 20, [c]);
      },
    ],
    [
      'One of Each',
      (d) => {
        const [a, b] = smelt(d, d.seam('ore', 60), 2),
          [c] = smelt(d, d.seam('ore', 30), 1);
        d.bell('ingot', 30, [c]);
        d.bell('plate', 20, [d.m('press', [a])]);
        d.bell('rod', 30, [d.m('mill', [b])]);
      },
    ],
  ],
  /* Thursday */
  [
    [
      'The Part That Says Now',
      (d) => {
        const [a, b] = smelt(d, d.seam('ore', 60), 2),
          p = d.m('press', [a]),
          l = d.m('lathe', [d.m('mill', [b])]);
        const e = d.m('bench', [p], 'escape');
        d.edges.push([l, e, 2]);
        d.bell('escape', 10, [e]);
      },
    ],
    [
      'Three Trades',
      (d) => {
        const [a, b] = smelt(d, d.seam('ore', 60), 2),
          [c] = smelt(d, d.seam('ore', 30), 1);
        d.bell('plate', 20, [board(d, a)]);
        d.bell('screw', 90, [nails(d, b)], 2);
        d.bell('rod', 30, [stick(d, c)]);
      },
    ],
    [
      'Three Boards and a Stick',
      (d) => {
        const [a, b] = smelt(d, d.seam('ore', 60), 2),
          [c, e] = smelt(d, d.seam('ore', 60), 2);
        d.bell('plate', 60, [board(d, a), board(d, b), board(d, c)]);
        d.bell('rod', 30, [stick(d, e)]);
      },
    ],
    [
      'Lungs, and a Lid',
      (d) => {
        const [a, b] = smelt(d, d.seam('ore', 60), 2),
          c = d.seam('cuore', 30),
          p = d.m('press', [a]),
          m = d.m('mill', smelt(d, c, 1));
        d.bell('bellows', 10, [d.m('bench', [p, m], 'bellows')]);
        d.bell('plate', 20, [d.m('press', [b])]);
      },
    ],
    [
      'Leftovers',
      (d) => {
        const c = d.m('crucible', [d.seam('sand', 50)]);
        d.bell('glass', 40, [c]);
        d.back(d.m('tumbler', [c]), c);
        const a = d.seam('ore', 30);
        d.bell('rod', 30, [d.m('mill', smelt(d, a, 1))]);
      },
    ],
  ],
  /* Friday */
  [
    [
      'Something to Look Through',
      (d) => {
        const c = d.m('crucible', [d.seam('sand', 60)]),
          r = d.m('mill', smelt(d, d.seam('ore', 30), 1));
        d.bell('lens', 10, [d.m('bench', [c, r], 'lens')]);
        d.bell('slag', 20, [c]);
      },
    ],
    [
      'Four Corners',
      (d) => {
        const [a, b] = smelt(d, d.seam('ore', 60), 2),
          [c, e] = smelt(d, d.seam('ore', 60), 2);
        d.bell('ingot', 30, [a]);
        d.bell('plate', 20, [board(d, b)]);
        d.bell('rod', 30, [stick(d, c)]);
        d.bell('screw', 90, [nails(d, e)], 2);
      },
    ],
    [
      'A Bag of Screws',
      (d) => {
        const [a, b] = smelt(d, d.seam('ore', 60), 2),
          [c] = smelt(d, d.seam('ore', 30), 1);
        d.bell('screw', 180, [nails(d, a), nails(d, b)], 2);
        d.bell('plate', 20, [board(d, c)]);
      },
    ],
    [
      'Lungs, and a Spare',
      (d) => {
        const [a, b] = smelt(d, d.seam('ore', 60), 2),
          c = d.seam('cuore', 30),
          p = d.m('press', [a]),
          m = d.m('mill', smelt(d, c, 1));
        d.bell('bellows', 10, [d.m('bench', [p, m], 'bellows')]);
        d.bell('rod', 30, [d.m('mill', [b])]);
      },
    ],
    [
      'Now, and Then',
      (d) => {
        const s = d.seam('ore', 60),
          t = d.seam('ore', 30),
          [a, b] = smelt(d, s, 2),
          p = d.m('press', [a]),
          l = d.m('lathe', [d.m('mill', [b])]),
          e = d.m('bench', [p], 'escape');
        d.edges.push([l, e, 2]);
        d.bell('escape', 10, [e]);
        d.bell('plate', 20, [d.m('press', smelt(d, t, 1))]);
      },
    ],
  ],
  /* Saturday */
  [
    [
      'Nothing Wasted',
      (d) => {
        const c = d.m('crucible', [d.seam('sand', 50)]),
          [a, b] = smelt(d, d.seam('ore', 60), 2);
        d.back(d.m('tumbler', [c]), c);
        d.bell('lens', 10, [d.m('bench', [c, d.m('mill', [a])], 'lens')]);
        d.bell('plate', 20, [d.m('press', [b])]);
      },
    ],
    [
      'Now, and Half and Half',
      (d) => {
        const [a, b] = smelt(d, d.seam('ore', 60), 2),
          [c, e] = smelt(d, d.seam('ore', 60), 2);
        d.bell('escape', 10, [clock(d, a, b)]);
        d.bell('plate', 20, [board(d, c)]);
        d.bell('rod', 30, [stick(d, e)]);
      },
    ],
    [
      'Small Change',
      (d) => {
        const [a, b] = smelt(d, d.seam('ore', 60), 2),
          [c, e] = smelt(d, d.seam('ore', 60), 2);
        d.bell('screw', 90, [nails(d, a)], 2);
        d.bell('screw', 90, [nails(d, c)], 2);
        d.bell('plate', 40, [board(d, b), board(d, e)]);
      },
    ],
    [
      'Both Hands',
      (d) => {
        const s = d.seam('ore', 60),
          t = d.seam('ore', 30),
          k = d.seam('cuore', 30),
          [a, b] = smelt(d, s, 2),
          p = d.m('press', [a]),
          l = d.m('lathe', [d.m('mill', [b])]),
          e = d.m('bench', [p], 'escape');
        d.edges.push([l, e, 2]);
        d.bell('escape', 10, [e]);
        d.bell('bellows', 10, [d.m('bench', [d.m('press', smelt(d, t, 1)), d.m('mill', smelt(d, k, 1))], 'bellows')]);
      },
    ],
    [
      'Now, and a Spare',
      (d) => {
        const s = d.seam('ore', 60),
          t = d.seam('ore', 30),
          [a, b] = smelt(d, s, 2),
          p = d.m('press', [a]),
          l = d.m('lathe', [d.m('mill', [b])]),
          e = d.m('bench', [p], 'escape');
        d.edges.push([l, e, 2]);
        d.bell('escape', 10, [e]);
        d.bell('rod', 30, [d.m('mill', smelt(d, t, 1))]);
      },
    ],
  ],
  /* Sunday */
  [
    [
      'A Day of Rest',
      (d) => {
        const s = d.seam('ore', 60),
          t = d.seam('ore', 30),
          g = d.m('crucible', [d.seam('sand', 60)]),
          [a, b] = smelt(d, s, 2),
          p = d.m('press', [a]),
          l = d.m('lathe', [d.m('mill', [b])]),
          e = d.m('bench', [p], 'escape');
        d.edges.push([l, e, 2]);
        d.bell('escape', 10, [e]);
        d.bell('lens', 10, [d.m('bench', [g, d.m('mill', smelt(d, t, 1))], 'lens')]);
        d.bell('slag', 20, [g]);
      },
    ],
    [
      'Now, and Now',
      (d) => {
        const [a, b] = smelt(d, d.seam('ore', 60), 2),
          [c, e] = smelt(d, d.seam('ore', 60), 2);
        d.bell('escape', 20, [clock(d, a, b), clock(d, c, e)]);
      },
    ],
    [
      'A Full House',
      (d) => {
        const [a, b] = smelt(d, d.seam('ore', 60), 2),
          [c, e] = smelt(d, d.seam('ore', 60), 2);
        d.bell('escape', 10, [clock(d, a, b)]);
        d.bell('ingot', 30, [c]);
        d.bell('screw', 90, [nails(d, e)], 2);
      },
    ],
    [
      'Breath and Glass',
      (d) => {
        const s = d.seam('ore', 60),
          k = d.seam('cuore', 30),
          g = d.m('crucible', [d.seam('sand', 50)]),
          [a, b] = smelt(d, s, 2);
        d.back(d.m('tumbler', [g]), g);
        d.bell('bellows', 10, [d.m('bench', [d.m('press', [a]), d.m('mill', smelt(d, k, 1))], 'bellows')]);
        d.bell('lens', 10, [d.m('bench', [g, d.m('mill', [b])], 'lens')]);
      },
    ],
    [
      'Two Pairs of Lungs',
      (d) => {
        const [a, b] = smelt(d, d.seam('ore', 60), 2),
          [p, q] = smelt(d, d.seam('cuore', 60), 2),
          x = d.m('bench', [d.m('press', [a]), d.m('mill', [p])], 'bellows'),
          y = d.m('bench', [d.m('press', [b]), d.m('mill', [q])], 'bellows');
        d.bell('bellows', 20, [x, y]);
      },
    ],
    [
      'Now, and a Handful',
      (d) => {
        const s = d.seam('ore', 60),
          t = d.seam('ore', 30),
          [a, b] = smelt(d, s, 2),
          p = d.m('press', [a]),
          l = d.m('lathe', [d.m('mill', [b])]),
          e = d.m('bench', [p], 'escape');
        d.edges.push([l, e, 2]);
        d.bell('escape', 10, [e]);
        d.bell('screw', 90, [d.m('lathe', [d.m('mill', smelt(d, t, 1))])], 2);
      },
    ],
  ],
];
/** the first edition a plan can be printed in */
const IRON = new Set<string>(['ore', 'ingot', 'plate', 'rod', 'screw', 'escape']),
  SANDY = new Set<string>(['sand', 'glass', 'slag', 'lens']);
export const editionOf = ([, f]: Plan): number => {
  const d = new Draft();
  f(d, () => 0.5);
  let e = 1;
  for (const b of d.bits)
    for (const i of [b.item, b.recipe, ...(b.type === 'crucible' || b.type === 'tumbler' ? ['sand'] : [])])
      if (i) e = Math.max(e, SANDY.has(i) ? 3 : IRON.has(i) ? 1 : 2);
  return e;
};
/** one sentence for each, as for the pages in the book */
export const DAILY_HINTS: Record<string, string> = {
  'Bread and Butter': 'Sixty ore is two furnaces. One goes straight to its bell, and the other goes by way of the mill.',
  'Half and Half': 'Two furnaces. One goes straight to its bell; the other goes by way of the press.',
  'Side by Side': 'Two short lines. They have no need to meet.',
  'Boards, Mostly': 'Two presses for the bigger bell. The other furnace is for the mill.',
  'Long and Short': 'Three furnaces and two mills. One mill feeds the lathe; the other goes straight to its bell.',
  'The Same Again': 'One line, and then the same line again. Both lathes want the wider belt.',
  'Three Trades': 'Three furnaces, and one bell for each of them. Only the screws want the wider belt.',
  'Three Boards and a Stick': 'Four furnaces. Three are for the presses, and all three presses end at the same bell.',
  'Four Corners': 'Four furnaces and four bells. Start with the longest line, and fit the short ones round it.',
  'A Bag of Screws': 'Two lathes, and two wide belts into the same bell. The plates are the easy part.',
  'Now, and Half and Half': 'One seam makes the escapement. The other is a plate and a rod, as before.',
  'Small Change': 'Each seam feeds one lathe and one press. Both presses end at the same bell.',
  'Now, and Now': 'Make one, and then make it again. Both end at the same bell.',
  'A Full House': 'One seam makes the escapement. The other needs two furnaces, and one of those goes straight to its bell.',
  'Two Kinds': 'A furnace does not mind which ore it gets, as long as it only gets one kind.',
  'Small Things': 'Rods, then screws, and the wider belt at the end.',
  'Nuts and Boards': 'One furnace for the press. One for the mill, and the mill for the lathe.',
  'A Pair of Pairs': 'Two presses into one bell. The copper only needs a furnace and a mill.',
  Crossing: 'Lay the longest belt last. It will climb over the others.',
  'Sand, Mostly': 'The crucible gives two things. Each needs somewhere to go, or neither moves.',
  'Glass for Two': 'Forty glass, in two equal shares. A fork is good at that. Do not forget the slag.',
  'One of Each': 'Three furnaces. One is for the ingots, one for the press and one for the mill.',
  'The Part That Says Now': 'Plates from one furnace; rods and then screws from the other. Ninety screws want the wider belt.',
  'Lungs, and a Lid': 'Two presses. One is for the bellows, with a copper pipe; the other goes straight to its bell.',
  Leftovers: 'The crucible wants sixty and the seam gives fifty. The rest is in the slag.',
  'Something to Look Through': 'Glass from the crucible, rods from the mill. Do not forget the slag.',
  'Lungs, and a Spare': 'Of the two iron furnaces, one is for the bellows and one is for the rods.',
  'Now, and Then': 'Two seams of iron. The bigger one makes the escapement.',
  'Nothing Wasted': 'The tumbler closes the circle. One furnace is for the rods, and the other is for the plates.',
  'Both Hands': 'Two assemblers. Do the escapement first, and leave room to get past it.',
  'Now, and a Spare': 'The bigger seam makes the escapement. The smaller one only needs a furnace and a mill.',
  'Two Pairs of Lungs': 'Do one pair, and then do it again underneath. Both of them end at the same bell.',
  'Now, and a Handful':
    'Two lathes. One is for the assembler, and the other goes straight to its bell. Both want the wider belt.',
  'A Day of Rest': 'It is two pages you have done before. Do them one at a time.',
  'Breath and Glass': 'One iron furnace for the plates, one for the rods. The tumbler looks after the sand.',
};
const half = (v: number) => Math.round(v * 2) / 2;
/** Decide where to put it, and see if it can be built. */
function lay(d: Draft, r: () => number, id: string, title: string): Level | null {
  const last = Math.max(...d.bits.filter((b) => b.type !== 'bell').map((b) => b.col)) + 1;
  for (const b of d.bits) if (b.type === 'bell') b.col = last;
  const cols = Array.from({ length: last + 1 }, (_, c) => d.bits.filter((b) => b.col === c)),
    tall = Math.max(
      ...cols.map((c) =>
        c.reduce(
          (a, b) =>
            a +
            (['bench', 'crucible'].includes(b.type)
              ? 5.4
              : b.type === 'bell'
                ? 5.1
                : ['press', 'mill'].includes(b.type)
                  ? 4.2
                  : 3.6),
          0,
        ),
      ),
    );
  const w = Math.min(30, Math.max(17, Math.round(6 + last * 4.4 + r() * 1.5))),
    h = Math.max(10, Math.min(19, Math.round(tall + 1 + r() * 2))),
    at = new Map<string, [number, number]>(),
    row = new Map<string, number>();
  cols.forEach((c, i) => {
    const key = new Map(
      c.map((b) => [
        b.id,
        i === 0 || i === last
          ? r()
          : b.from.reduce((a, f) => a + (row.get(f) ?? 0.5), 0) / Math.max(1, b.from.length) + (r() - 0.5) * 0.5,
      ]),
    );
    c.sort((a, b) => key.get(a.id)! - key.get(b.id)!);
    c.forEach((b, j) => {
      const u = (j + 0.5) / c.length,
        s = footprint({ type: b.type, rot: 0 } as any),
        lo = s.h / 2 + 0.7,
        hi = h - s.h / 2 - 0.7;
      row.set(b.id, u);
      let x = i === 0 ? 3 : i === last ? w - 3 : 3 + ((w - 6) * i) / last + (r() - 0.5) * 1.4,
        z =
          lo +
          (hi - lo) * (c.length === 1 ? 0.5 + (r() - 0.5) * 0.5 : j / (c.length - 1)) +
          (r() - 0.5) * (i === last ? Math.min(0.6, Math.max(0, (hi - lo) / Math.max(1, c.length - 1) - 4.6)) : 0.6);
      z = Math.min(hi, Math.max(lo, z));
      at.set(b.id, [half(x), half(z)]);
    });
  });
  /* things in the way */
  const rocks: Level['rocks'] = [],
    look = (['rock', 'tree', 'water', 'ruin'] as const)[Math.floor(r() * 4)];
  for (let i = 0, n = 1 + Math.floor(r() * 3); i < 14 && rocks!.length < n; i++) {
    const rw = 1.5 + half(r() * 2),
      rh = 1.5 + half(r() * 2),
      x = half(5 + r() * (w - 10)),
      z = half(1.5 + r() * (h - 3));
    if (
      d.bits.every((b) => {
        const [bx, bz] = at.get(b.id)!,
          s = footprint({ type: b.type, rot: 0 } as any);
        return Math.abs(bx - x) > (s.w + rw) / 2 + 1.2 || Math.abs(bz - z) > (s.h + rh) / 2 + 0.8;
      }) &&
      rocks!.every(([a, b]) => Math.hypot(a - x, b - z) > 4)
    )
      rocks!.push([x, z, rw, rh, look]);
  }
  const drills = d.bits.filter((b) => b.type === 'drill'),
    bells = d.bits.filter((b) => b.type === 'bell'),
    name = new Map<string, string>(bells.map((b, i) => [b.id, 'b' + (i + 1)]));
  const nm = (id: string) => name.get(id) || id,
    steps: Step[] = [];
  for (const b of d.bits)
    if (b.type !== 'bell') {
      const [x, z] = at.get(b.id)!;
      steps.push(['put', b.type, b.id, x, z, 0, b.recipe || null]);
    }
  for (const [a, b, t] of d.edges) steps.push(['belt', a, nm(b), t]);
  const stock: Level['stock'] = {},
    tray: Card[] = [];
  for (const b of d.bits)
    if (b.type !== 'bell') {
      stock[b.type] = (stock[b.type] || 0) + 1;
      if (!tray.some((c) => c.type === b.type && (c.recipe || '') === (b.recipe || '')))
        tray.push({ type: b.type, ...(b.recipe ? { recipe: b.recipe } : {}) });
    }
  const order = Object.keys(MACHINES);
  tray.sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
  const L: Level = {
    id,
    world: 0,
    title,
    w,
    h,
    nodes: drills.map((b) => [b.item!, b.rate!, ...at.get(b.id)!]),
    bells: bells.map((b) => [b.item!, b.rate!, ...at.get(b.id)!]),
    rocks,
    tray,
    tiers: d.edges.some((e) => e[2] > 1) ? [1, 2] : [1],
    stock,
    solution: steps,
  };
  try {
    const o = openLevel(L);
    if (o.ents.some((e) => spot({ ...o, ents: o.ents.filter((x) => x !== e) }, e))) return null;
    const p: Plot = replay(o, steps).plot;
    solvePlot(p);
    return verdict(p).ok ? L : null;
  } catch {
    return null;
  }
}
/** how many belts have to climb over each other. A Monday should not have more than one. */
const tangle = (L: Level, wd: number) => {
  const p = replay(openLevel(L), L.solution).plot;
  let n = 0;
  for (const l of p.links) {
    let up = false;
    for (let i = 0; i < l.path.n; i++) {
      const h = l.path.y[i] > 0.25;
      if (h && !up) n++;
      up = h;
    }
  }
  return wd < 2 && n > 1 + wd ? 0.5 : n + (L.rocks?.length || 0) * 0.3;
};
/** how many Mondays there have been */
const week = (day: string) => Math.floor((Date.parse(day + 'T12:00:00Z') / 864e5 + 3) / 7);
/** the day of the week, Monday first */
const weekday = (day: string) => (new Date(day + 'T12:00:00Z').getUTCDay() + 6) % 7;
const made = new Map<string, Level>();
export function daily(day: string, edition = 3): Level {
  const id = 'daily-' + day + (edition < 3 ? '.' + edition : '');
  if (made.has(id)) return made.get(id)!;
  const wd = weekday(day),
    P = PLANS[wd].filter((q) => editionOf(q) <= edition),
    first = (week(day) + wd) % P.length;
  /* of several that work, the one that looks least as if it would */
  let best: Level | null = null,
    bs = -1;
  for (let k = 0, n = 0; k < 60 * P.length && n < 6 && (k % 60 || !n); k++) {
    const r = rng(day + '/' + k),
      [title, f] = P[(first + Math.floor(k / 60)) % P.length],
      d = new Draft();
    f(d, r);
    const L = lay(d, r, id, title);
    if (!L) continue;
    n++;
    const s = tangle(L, wd);
    if (s > bs) {
      bs = s;
      best = L;
    }
  }
  if (!best) throw new Error('no page for ' + day);
  made.set(id, best);
  return best;
}
/** today, where the reader is */
export function dayOf(t = new Date()) {
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}
export function dayName(day: string, size: 'long' | 'short' = 'long') {
  return new Intl.DateTimeFormat('en-GB', { weekday: size, day: 'numeric', month: size, timeZone: 'UTC' }).format(
    new Date(day + 'T12:00:00Z'),
  );
}
export { PLANS };
