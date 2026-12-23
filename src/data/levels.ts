/* The puzzles. Every one carries a reference solution, replayed by test/levels.test.ts through the real
   router and the real solver; pars, jewels and hints all come from the same data.

   Positions are in metres on the half-metre lattice, with +z towards the viewer. */

import { PHI, type ItemId, type MachineType } from '../sim/defs.ts';

export type End = string | [number, number]; // a thing by name ('x.1' is a port of it), or whatever belt is at a point
export type Step =
  | ['put', MachineType, string, number, number, (number | null)?, (string | null)?]
  | ['belt', End, End, number?, number[]?]
  | ['box', string, string, number, number, number, Step[]] // design name, first instance, x, z, rot, what is inside
  | ['copy', string, string, number, number, number?] // design name, instance, x, z, rot
  | ['fold', string, string] // an earlier level, folded, into the slot
  | ['self', string];

export interface Card {
  type: MachineType;
  recipe?: string;
  fold?: string;
  self?: boolean;
}
export interface Level {
  id: string;
  world: number;
  title: string;
  w: number;
  h: number;
  golden?: boolean;
  nodes?: [ItemId, number, number, number][]; // item, rate, x, z
  lamps?: [ItemId, number, number, number, string?][];
  bells: [ItemId, number, number, number, number?][]; // item, rate, x, z, belts it will take
  rocks?: [number, number, number, number, ('rock' | 'tree' | 'water' | 'ruin')?][];
  tray: Card[];
  tiers: number[];
  boxes?: boolean;
  maxForks?: number;
  /** how many ways one fork may split */
  maxOut?: number;
  /** how many of a thing may exist; a box is counted once however often it is copied */
  stock?: Partial<Record<MachineType, number>>;
  law?: string; // the constraint, as the page prints it
  solution: Step[];
}

const c = (...s: string[]): Card[] =>
  s.map((x) => {
    const [type, recipe] = x.split(':');
    if (type === 'fold') return { type: 'box', fold: recipe };
    if (type === 'self') return { type: 'box', self: true };
    return { type: type as MachineType, ...(recipe ? { recipe } : {}) };
  });

/* The plot that movements four and five are built on: a square, and a golden rectangle left over that is
   the same shape as the whole. */
const GOLD = { w: 21, h: 13, golden: true as const };
/** One fork, and a box in the gap. The wiring is the same every time; only what is in the box changes.
    The box's greater share goes on to the second bell, and its lesser share comes back to be divided again. */
const around = (t: number): Step[] => [
  ['belt', 'in1', 'x.0', t, [2, 10, 2, 7, 4, 7, 4, 1, 13, 1]],
  ['belt', [4, 7], 'b1', t, [4, 7, 4, 8.5, 6.5, 8.5, 6.5, 9.5]],
  ['belt', 'x.0', 'b2', t, [13, 4, 11, 4, 11, 9.5]],
  ['belt', 'x.1', [4, 7], t, [13, 7, 4, 7]],
];

export const LEVELS: Level[] = [
  /* ------------------------------------------------------------------ I. Pulse */
  {
    id: 'between',
    world: 0,
    title: 'Between',
    w: 15,
    h: 9,
    nodes: [['ore', 30, 3, 4.5]],
    bells: [['ingot', 30, 12, 4.5]],
    tray: c('drill', 'furnace'),
    tiers: [1],
    solution: [
      ['put', 'drill', 'd', 3, 4.5],
      ['put', 'furnace', 'f', 7.5, 4.5],
      ['belt', 'd', 'f'],
      ['belt', 'f', 'b1'],
    ],
  },

  {
    id: 'three-two',
    world: 0,
    title: 'Three to Two',
    w: 17,
    h: 10,
    nodes: [['ore', 30, 3, 6.5]],
    bells: [['plate', 20, 14, 3.5]],
    tray: c('drill', 'furnace', 'press'),
    tiers: [1],
    solution: [
      ['put', 'drill', 'd', 3, 6.5],
      ['put', 'furnace', 'f', 6.5, 6.5],
      ['put', 'press', 'p', 10, 5],
      ['belt', 'd', 'f'],
      ['belt', 'f', 'p'],
      ['belt', 'p', 'b1'],
    ],
  },

  {
    id: 'ninety',
    world: 0,
    title: 'Ninety',
    w: 18,
    h: 11,
    nodes: [['ore', 30, 3, 8]],
    bells: [['screw', 90, 15, 3.5]],
    rocks: [[9, 9.5, 2, 2, 'rock']],
    tray: c('drill', 'furnace', 'mill', 'lathe'),
    tiers: [1, 2],
    solution: [
      ['put', 'drill', 'd', 3, 8],
      ['put', 'furnace', 'f', 6.5, 7.5],
      ['put', 'mill', 'm', 6.5, 3.5],
      ['put', 'lathe', 'l', 10.5, 3.5],
      ['belt', 'd', 'f'],
      ['belt', 'f', 'm'],
      ['belt', 'm', 'l'],
      ['belt', 'l', 'b1', 2],
    ],
  },

  {
    id: 'fork',
    world: 0,
    title: 'Fork',
    w: 19,
    h: 13,
    nodes: [['ore', 60, 3, 6.5]],
    bells: [
      ['plate', 20, 16, 3.5],
      ['rod', 30, 16, 9.5],
    ],
    tray: c('drill', 'furnace', 'press', 'mill'),
    tiers: [1],
    solution: [
      ['put', 'drill', 'd', 3, 6.5],
      ['put', 'furnace', 'f1', 7.5, 3.5],
      ['put', 'furnace', 'f2', 7.5, 9.5],
      ['put', 'press', 'p', 11.5, 3.5],
      ['put', 'mill', 'm', 11.5, 9.5],
      ['belt', 'd', 'f1', 1, [4, 6.5, 5.5, 6.5, 5.5, 3.5, 6.5, 3.5]],
      ['belt', [5.5, 6.5], 'f2'],
      ['belt', 'f1', 'p'],
      ['belt', 'f2', 'm'],
      ['belt', 'p', 'b1'],
      ['belt', 'm', 'b2'],
    ],
  },

  {
    id: 'one-line',
    world: 0,
    title: 'One Line In',
    w: 20,
    h: 13,
    nodes: [
      ['ore', 60, 3, 3.5],
      ['ore', 60, 3, 9.5],
    ],
    bells: [['ingot', 120, 17, 6.5, 1]],
    tray: c('drill', 'furnace'),
    tiers: [1, 2],
    law: 'The bell takes one belt.',
    solution: [
      ['put', 'drill', 'd1', 3, 3.5],
      ['put', 'drill', 'd2', 3, 9.5],
      ['put', 'furnace', 'f1', 8, 2],
      ['put', 'furnace', 'f2', 8, 5],
      ['put', 'furnace', 'f3', 8, 8],
      ['put', 'furnace', 'f4', 8, 11],
      ['belt', 'd1', 'f1', 1, [4, 3.5, 5.5, 3.5, 5.5, 2, 7, 2]],
      ['belt', [5.5, 3.5], 'f2'],
      ['belt', 'd2', 'f3', 1, [4, 9.5, 5.5, 9.5, 5.5, 8, 7, 8]],
      ['belt', [5.5, 9.5], 'f4'],
      ['belt', 'f1', 'b1', 2, [9, 2, 11, 2, 11, 6.5, 15.5, 6.5]],
      ['belt', 'f2', [11, 5], 1],
      ['belt', 'f4', [11, 6.5], 2, [9, 11, 11, 11, 11, 6.5]],
      ['belt', 'f3', [11, 8], 1],
    ],
  },

  {
    id: 'escapement',
    world: 0,
    title: 'Escapement',
    w: 22,
    h: 13,
    nodes: [
      ['ore', 30, 3, 3.5],
      ['ore', 30, 3, 9.5],
    ],
    bells: [['escape', 10, 19, 6.5]],
    tray: c('drill', 'furnace', 'press', 'mill', 'lathe', 'bench:escape'),
    tiers: [1, 2],
    solution: [
      ['put', 'drill', 'd1', 3, 3.5],
      ['put', 'drill', 'd2', 3, 9.5],
      ['put', 'furnace', 'f1', 6.5, 3.5],
      ['put', 'furnace', 'f2', 6.5, 9.5],
      ['put', 'press', 'p', 10, 3.5],
      ['put', 'mill', 'm', 10, 9.5],
      ['put', 'lathe', 'l', 13.5, 9.5],
      ['put', 'bench', 'a', 14.5, 5, 0, 'escape'],
      ['belt', 'd1', 'f1'],
      ['belt', 'd2', 'f2'],
      ['belt', 'f1', 'p'],
      ['belt', 'f2', 'm'],
      ['belt', 'p', 'a'],
      ['belt', 'm', 'l'],
      ['belt', 'l', 'a', 2],
      ['belt', 'a', 'b1'],
    ],
  },

  /* ------------------------------------------------------------------ II. Breath */
  {
    id: 'two-breaths',
    world: 1,
    title: 'Two Breaths',
    w: 21,
    h: 13,
    nodes: [
      ['ore', 30, 3, 3.5],
      ['cuore', 30, 3, 9.5],
    ],
    bells: [
      ['pipe', 60, 18, 3.5],
      ['plate', 20, 18, 9.5],
    ],
    tray: c('drill', 'furnace', 'press', 'mill'),
    tiers: [1],
    solution: [
      ['put', 'drill', 'd1', 3, 3.5],
      ['put', 'drill', 'd2', 3, 9.5],
      ['put', 'furnace', 'f1', 6.5, 3.5],
      ['put', 'furnace', 'f2', 6.5, 9.5],
      ['put', 'press', 'p', 13.5, 9.5],
      ['put', 'mill', 'm', 13.5, 3.5],
      ['belt', 'd1', 'f1'],
      ['belt', 'd2', 'f2'],
      ['belt', 'f1', 'p', 1, [7.5, 3.5, 9, 3.5, 9, 9.5, 12.5, 9.5]],
      ['belt', 'f2', 'm', 1, [6.5, 8.5, 6.5, 6.5, 11, 6.5, 11, 3.5, 12.5, 3.5]],
      ['belt', 'p', 'b2'],
      ['belt', 'm', 'b1'],
    ],
  },

  {
    id: 'manifold',
    world: 1,
    title: 'The Manifold',
    w: 26,
    h: 14,
    nodes: [
      ['ore', 60, 3, 3],
      ['ore', 60, 3, 7],
      ['ore', 60, 3, 11],
    ],
    bells: [['ingot', 180, 23, 7, 1]],
    tray: c('drill', 'furnace'),
    tiers: [1, 2, 3],
    law: 'The bell takes one belt.',
    solution: [
      ['put', 'drill', 'd1', 3, 3],
      ['put', 'drill', 'd2', 3, 7],
      ['put', 'drill', 'd3', 3, 11],
      ['put', 'furnace', 'f1', 9, 3.5],
      ['put', 'furnace', 'f2', 9, 10.5],
      ['put', 'furnace', 'f3', 12.5, 3.5],
      ['put', 'furnace', 'f4', 12.5, 10.5],
      ['put', 'furnace', 'f5', 16, 3.5],
      ['put', 'furnace', 'f6', 16, 10.5],
      ['belt', 'd2', 'f5', 3, [4, 7, 16, 7, 16, 4.5]],
      ['belt', 'd1', [5.5, 7], 1, [4, 3, 5.5, 3, 5.5, 7]],
      ['belt', 'd3', [5.5, 7], 1, [4, 11, 5.5, 11, 5.5, 7]],
      ['belt', [9, 7], 'f1', 1],
      ['belt', [9, 7], 'f2', 1],
      ['belt', [12.5, 7], 'f3', 1],
      ['belt', [12.5, 7], 'f4', 1],
      ['belt', [16, 7], 'f6', 1, [16, 7, 16, 9.5]],
      ['belt', 'f1', 'b1', 3, [9, 2.5, 9, 1, 19.5, 1, 19.5, 7, 21.5, 7]],
      ['belt', 'f3', [12.5, 1], 1],
      ['belt', 'f5', [16, 1], 1],
      ['belt', 'f2', [19.5, 7], 3, [9, 11.5, 9, 13, 19.5, 13, 19.5, 7]],
      ['belt', 'f4', [12.5, 13], 1],
      ['belt', 'f6', [16, 13], 1],
    ],
  },

  {
    id: 'even-breath',
    world: 1,
    title: 'Even Breath',
    w: 20,
    h: 14,
    nodes: [
      ['ore', 60, 3, 2.5],
      ['ore', 60, 3, 7],
      ['ore', 60, 3, 11.5],
    ],
    bells: [['ingot', 180, 17, 7, 3]],
    tray: c('drill', 'furnace', 'box'),
    tiers: [1],
    boxes: true,
    stock: { furnace: 2 },
    law: 'Two furnaces. That is all there are.',
    solution: [
      ['put', 'drill', 'd1', 3, 2.5],
      ['put', 'drill', 'd2', 3, 7],
      ['put', 'drill', 'd3', 3, 11.5],
      [
        'box',
        'Pair',
        'x1',
        9,
        2.5,
        0,
        [
          ['put', 'furnace', 'f1', 10.5, 4],
          ['put', 'furnace', 'f2', 10.5, 9],
          ['belt', 'i1', 'f1', 1, [1, 6.5, 6, 6.5, 6, 4, 9.5, 4]],
          ['belt', [6, 6.5], 'f2'],
          ['belt', 'f1', 'o1', 1, [11.5, 4, 15, 4, 15, 6.5, 20, 6.5]],
          ['belt', 'f2', [15, 6.5]],
        ],
      ],
      ['copy', 'Pair', 'x2', 9, 7],
      ['copy', 'Pair', 'x3', 9, 11.5],
      ['belt', 'd1', 'x1'],
      ['belt', 'd2', 'x2'],
      ['belt', 'd3', 'x3'],
      ['belt', 'x1', 'b1'],
      ['belt', 'x2', 'b1'],
      ['belt', 'x3', 'b1'],
    ],
  },

  {
    id: 'smaller-outside',
    world: 1,
    title: 'Smaller Outside',
    w: 15,
    h: 8,
    nodes: [['ore', 90, 2.5, 4]],
    bells: [['plate', 60, 12.5, 4]],
    tray: c('drill', 'furnace', 'press', 'box'),
    tiers: [1, 2],
    boxes: true,
    solution: [
      ['put', 'drill', 'd', 2.5, 4],
      [
        'box',
        'Mill',
        'x1',
        7.5,
        4,
        0,
        [
          ['put', 'furnace', 'f1', 7, 2.5],
          ['put', 'furnace', 'f2', 7, 6.5],
          ['put', 'furnace', 'f3', 7, 10.5],
          ['put', 'press', 'p1', 11.5, 2.5],
          ['put', 'press', 'p2', 11.5, 6.5],
          ['put', 'press', 'p3', 11.5, 10.5],
          ['belt', 'i1', 'f2', 2],
          ['belt', [4, 6.5], 'f1', 1, [4, 6.5, 4, 2.5, 6, 2.5]],
          ['belt', [4, 6.5], 'f3', 1, [4, 6.5, 4, 10.5, 6, 10.5]],
          ['belt', 'f1', 'p1'],
          ['belt', 'f2', 'p2'],
          ['belt', 'f3', 'p3'],
          ['belt', 'p2', 'o1', 1],
          ['belt', 'p1', [15.5, 6.5], 1, [12.5, 2.5, 15.5, 2.5, 15.5, 6.5]],
          ['belt', 'p3', [15.5, 6.5], 1, [12.5, 10.5, 15.5, 10.5, 15.5, 6.5]],
        ],
      ],
      ['belt', 'd', 'x1', 2],
      ['belt', 'x1', 'b1', 1],
    ],
  },

  {
    id: 'bellows',
    world: 1,
    title: 'Bellows',
    w: 21,
    h: 13,
    nodes: [
      ['ore', 30, 3, 3.5],
      ['cuore', 30, 3, 9.5],
    ],
    bells: [['bellows', 10, 18, 6.5]],
    tray: c('drill', 'furnace', 'press', 'mill', 'bench:bellows', 'box'),
    tiers: [1, 2],
    boxes: true,
    solution: [
      ['put', 'drill', 'd1', 3, 3.5],
      ['put', 'drill', 'd2', 3, 9.5],
      ['put', 'furnace', 'f1', 6.5, 3.5],
      ['put', 'furnace', 'f2', 6.5, 9.5],
      ['put', 'press', 'p', 10, 3.5],
      ['put', 'mill', 'm', 10, 9.5],
      ['put', 'bench', 'a', 14, 6.5, 0, 'bellows'],
      ['belt', 'd1', 'f1'],
      ['belt', 'd2', 'f2'],
      ['belt', 'f1', 'p'],
      ['belt', 'f2', 'm'],
      ['belt', 'p', 'a'],
      ['belt', 'm', 'a'],
      ['belt', 'a', 'b1'],
    ],
  },

  {
    id: 'organ',
    world: 1,
    title: 'The Organ',
    w: 29,
    h: 17,
    nodes: [
      ['ore', 90, 3, 5],
      ['cuore', 60, 3, 13],
    ],
    bells: [
      ['plate', 20, 26, 3],
      ['bellows', 20, 26, 10.5],
    ],
    tray: c('drill', 'furnace', 'press', 'mill', 'bench:bellows', 'box'),
    tiers: [1, 2, 3],
    boxes: true,
    solution: [
      ['put', 'drill', 'd1', 3, 5],
      ['put', 'drill', 'd2', 3, 13],
      ['put', 'furnace', 'f1', 8, 2.5],
      ['put', 'furnace', 'f2', 8, 5.5],
      ['put', 'furnace', 'f3', 8, 8.5],
      ['put', 'furnace', 'f4', 8, 12],
      ['put', 'furnace', 'f5', 8, 15],
      ['put', 'press', 'p1', 12.5, 2.5, 1],
      ['put', 'press', 'p2', 12.5, 5.5, 1],
      ['put', 'press', 'p3', 12.5, 8.5, 1],
      ['put', 'mill', 'm1', 12.5, 12, 1],
      ['put', 'mill', 'm2', 12.5, 15, 1],
      ['put', 'bench', 'a1', 20, 7, 0, 'bellows'],
      ['put', 'bench', 'a2', 20, 13.5, 0, 'bellows'],
      ['belt', 'd1', 'f2', 2, [4, 5.5, 7, 5.5]],
      ['belt', [5.5, 5.5], 'f1', 1, [5.5, 5.5, 5.5, 2.5, 7, 2.5]],
      ['belt', [5.5, 5.5], 'f3', 1, [5.5, 5.5, 5.5, 8.5, 7, 8.5]],
      ['belt', 'd2', 'f4', 1, [4, 13, 5.5, 13, 5.5, 12, 7, 12]],
      ['belt', [5.5, 13], 'f5', 1, [5.5, 13, 5.5, 15, 7, 15]],
      ['belt', 'f1', 'p1'],
      ['belt', 'f2', 'p2'],
      ['belt', 'f3', 'p3'],
      ['belt', 'f4', 'm1'],
      ['belt', 'f5', 'm2'],
      ['belt', 'p1', 'b1', 1],
      ['belt', 'p2', 'a1', 1, [14, 5.5, 18.5, 5.5]],
      ['belt', 'p3', 'a2', 1, [14, 8.5, 16.5, 8.5, 16.5, 12.5, 18.5, 12.5]],
      ['belt', 'm1', 'a1', 1, [14, 12, 15, 12, 15, 7.5, 18.5, 7.5]],
      ['belt', 'm2', 'a2', 1, [14, 15, 18.5, 15]],
      ['belt', 'a1', 'b2', 1],
      ['belt', 'a2', 'b2', 1],
    ],
  },

  /* ------------------------------------------------------------------ III. Tide */
  {
    id: 'comes-with',
    world: 2,
    title: 'What Comes With It',
    w: 17,
    h: 12,
    nodes: [['sand', 60, 3, 6]],
    bells: [
      ['glass', 40, 14, 3.5],
      ['slag', 20, 14, 8.5],
    ],
    tray: c('drill', 'crucible'),
    tiers: [1],
    solution: [
      ['put', 'drill', 'd', 3, 6],
      ['put', 'crucible', 'c', 8, 6],
      ['belt', 'd', 'c'],
      ['belt', 'c', 'b1'],
      ['belt', 'c', 'b2'],
    ],
  },

  {
    id: 'return',
    world: 2,
    title: 'Return',
    w: 18,
    h: 12,
    nodes: [['sand', 50, 3, 4]],
    bells: [['glass', 40, 15, 4]],
    tray: c('drill', 'crucible', 'tumbler'),
    tiers: [1, 2],
    solution: [
      ['put', 'drill', 'd', 3, 4],
      ['put', 'crucible', 'c', 9.5, 4],
      ['put', 'tumbler', 't', 8, 8.5],
      ['belt', 'd', 'c', 1],
      ['belt', 'c', 'b1'],
      ['belt', 'c', 't', 1, [9.5, 5.5, 9.5, 7, 10.5, 8.5, 9, 8.5]],
      ['belt', 't', [5.5, 4], 1, [7, 8.5, 5.5, 8.5, 5.5, 4]],
    ],
  },

  {
    id: 'thirds',
    world: 2,
    title: 'Thirds',
    w: 17,
    h: 12,
    nodes: [['sand', 60, 3, 6]],
    bells: [
      ['sand', 40, 14, 3.5, 1],
      ['sand', 20, 14, 8.5, 1],
    ],
    tray: c('drill'),
    tiers: [1, 2],
    law: 'Each bell takes one belt.',
    solution: [
      ['put', 'drill', 'd', 3, 6],
      ['belt', 'd', 'b1', 1, [4, 6, 7, 6, 10, 6, 10, 3.5, 12.5, 3.5]],
      ['belt', [7, 6], 'b2', 1, [7, 6, 7, 8.5, 12.5, 8.5]],
      ['belt', [7, 6], [10, 3.5], 1, [7, 6, 7, 3.5, 10, 3.5]],
    ],
  },

  {
    id: 'fifths',
    world: 2,
    title: 'Fifths',
    w: 21,
    h: 13,
    nodes: [['sand', 50, 3, 6.5]],
    bells: [
      ['sand', 40, 18, 3.5, 1],
      ['sand', 10, 18, 9.5, 1],
    ],
    tray: c('drill'),
    tiers: [1, 2],
    law: 'Each bell takes one belt.',
    solution: [
      ['put', 'drill', 'd', 3, 6.5],
      /* halve it; one half in three, the other half in three; one of the six goes back */
      ['belt', 'd', 'b1', 2, [4, 6.5, 7.5, 6.5, 7.5, 3.5, 16.5, 3.5]],
      ['belt', [7.5, 6.5], 'b2', 1, [7.5, 6.5, 7.5, 9.5, 16.5, 9.5]],
      ['belt', [10, 9.5], [10, 3.5], 1, [10, 9.5, 10, 3.5]],
      ['belt', [10, 9.5], [5.5, 6.5], 1, [10, 9.5, 10, 11.5, 5.5, 11.5, 5.5, 6.5]],
    ],
  },

  {
    id: 'lens',
    world: 2,
    title: 'Lens',
    w: 22,
    h: 14,
    nodes: [
      ['sand', 50, 3, 4],
      ['ore', 30, 3, 11.5],
    ],
    bells: [['lens', 10, 19, 7]],
    tray: c('drill', 'furnace', 'mill', 'crucible', 'tumbler', 'bench:lens', 'box'),
    tiers: [1, 2],
    boxes: true,
    solution: [
      ['put', 'drill', 'd1', 3, 4],
      ['put', 'drill', 'd2', 3, 11.5],
      ['put', 'crucible', 'c', 9.5, 4],
      ['put', 'tumbler', 't', 8, 8],
      ['put', 'furnace', 'f', 6.5, 11.5],
      ['put', 'mill', 'm', 10.5, 11.5, 1],
      ['put', 'bench', 'a', 14.5, 6, 0, 'lens'],
      ['belt', 'd1', 'c'],
      ['belt', 'c', 'a', 1, [11, 4, 12, 4, 13, 4.5]],
      ['belt', 'c', 't', 1, [9.5, 5.5, 9.5, 8, 9, 8]],
      ['belt', 't', [5.5, 4], 1, [7, 8, 5.5, 8, 5.5, 4]],
      ['belt', 'd2', 'f'],
      ['belt', 'f', 'm'],
      ['belt', 'm', 'a'],
      ['belt', 'a', 'b1'],
    ],
  },

  {
    id: 'lighthouse',
    world: 2,
    title: 'The Lighthouse',
    w: 28,
    h: 19,
    nodes: [
      ['sand', 60, 3, 3],
      ['sand', 50, 3, 8],
      ['ore', 60, 3, 16],
    ],
    bells: [
      ['slag', 20, 25, 3],
      ['lens', 20, 25, 11],
    ],
    tray: c('drill', 'furnace', 'mill', 'crucible', 'tumbler', 'bench:lens', 'box'),
    tiers: [1, 2, 3],
    boxes: true,
    solution: [
      ['put', 'drill', 'd1', 3, 3],
      ['put', 'drill', 'd2', 3, 8],
      ['put', 'drill', 'd3', 3, 16],
      ['put', 'crucible', 'c1', 9.5, 3],
      ['put', 'crucible', 'c2', 9.5, 8],
      ['put', 'tumbler', 't', 8, 11.5],
      ['put', 'furnace', 'f1', 8, 14.5],
      ['put', 'furnace', 'f2', 8, 17.5],
      ['put', 'mill', 'm1', 12.5, 14.5, 1],
      ['put', 'mill', 'm2', 12.5, 17.5, 1],
      ['put', 'bench', 'a1', 19, 7, 0, 'lens'],
      ['put', 'bench', 'a2', 19, 14, 0, 'lens'],
      ['belt', 'd1', 'c1'],
      ['belt', 'd2', 'c2'],
      ['belt', 'c1', 'a1', 1, [11, 3.5, 14, 3.5, 14, 6, 17.5, 6]],
      ['belt', 'c1', 'b1', 1, [11, 2.5, 23.5, 2.5]],
      ['belt', 'c2', 'a2', 1, [11, 8, 15.5, 8, 15.5, 13, 17.5, 13]],
      ['belt', 'c2', 't', 1, [9.5, 9.5, 9.5, 11.5, 9, 11.5]],
      ['belt', 't', [5.5, 8], 1, [7, 11.5, 5.5, 11.5, 5.5, 8]],
      ['belt', 'd3', 'f1', 1, [4, 16, 5.5, 16, 5.5, 14.5, 7, 14.5]],
      ['belt', [5.5, 16], 'f2', 1, [5.5, 16, 5.5, 17.5, 7, 17.5]],
      ['belt', 'f1', 'm1'],
      ['belt', 'f2', 'm2'],
      ['belt', 'm1', 'a1', 1, [12.5, 13.5, 12.5, 10.5, 17, 10.5, 17, 8, 17.5, 8]],
      ['belt', 'm2', 'a2', 1, [14, 17.5, 16.5, 17.5, 16.5, 15, 17.5, 15]],
      ['belt', 'a1', 'b2', 1],
      ['belt', 'a2', 'b2', 1],
    ],
  },

  /* ------------------------------------------------------------------ IV. Memory */
  {
    id: 'two-one',
    world: 3,
    title: 'Two to One',
    ...GOLD,
    lamps: [['light', 60, 2, 11]],
    bells: [
      ['light', 40, 6.5, 11, 1],
      ['light', 20, 11, 11, 1],
    ],
    tray: [],
    tiers: [1, 2],
    maxOut: 2,
    law: 'A fork splits in two.',
    solution: [
      ['belt', 'in1', 'b2', 1, [2, 10, 2, 6.5, 4, 6.5, 4, 3, 11, 3, 11, 9.5]],
      ['belt', [4, 6.5], 'b1', 1, [4, 6.5, 4, 8, 6.5, 8, 6.5, 9.5]],
      ['belt', [9, 3], [4, 6.5], 1, [9, 3, 9, 6.5, 4, 6.5]],
    ],
  },

  {
    id: 'three-two-again',
    world: 3,
    title: 'Three to Two, Again',
    ...GOLD,
    lamps: [['light', 50, 2, 11]],
    bells: [
      ['light', 30, 6.5, 11, 1],
      ['light', 20, 11, 11, 1],
    ],
    tray: c('fold:two-one'),
    tiers: [1, 2],
    maxForks: 1,
    law: 'One fork.',
    solution: [['fold', 'two-one', 'x'], ...around(1)],
  },

  {
    id: 'five-three',
    world: 3,
    title: 'Five to Three',
    ...GOLD,
    lamps: [['light', 80, 2, 11]],
    bells: [
      ['light', 50, 6.5, 11, 1],
      ['light', 30, 11, 11, 1],
    ],
    tray: c('fold:three-two-again'),
    tiers: [1, 2],
    maxForks: 1,
    law: 'One fork.',
    solution: [['fold', 'three-two-again', 'x'], ...around(2)],
  },

  {
    id: 'everything',
    world: 3,
    title: 'Everything So Far',
    w: 25,
    h: 16,
    lamps: [
      ['escape', 20, 3, 3, 'The Meadow'],
      ['bellows', 20, 3, 8, 'The Highlands'],
      ['lens', 20, 3, 13, 'The Sea'],
    ],
    bells: [['memory', 20, 22, 8]],
    tray: c('loom'),
    tiers: [1],
    solution: [
      ['put', 'loom', 'm1', 14, 4],
      ['put', 'loom', 'm2', 14, 12],
      ['belt', 'in1', 'm1', 1, [4, 3, 12, 3]],
      ['belt', 'in2', 'm1', 1, [4, 8, 14, 8, 14, 6]],
      ['belt', 'in3', 'm2', 1, [4, 13, 12, 13]],
      ['belt', [14, 8], 'm2', 1, [14, 8, 14, 10]],
      ['belt', [6, 3], 'm2', 1, [6, 3, 6, 11, 12, 11]],
      ['belt', [8, 13], 'm1', 1, [8, 13, 8, 5, 12, 5]],
      ['belt', 'm1', 'b1', 1],
      ['belt', 'm2', 'b1', 1],
    ],
  },

  /* ------------------------------------------------------------------ V. Self */
  {
    id: 'self',
    world: 4,
    title: 'Self',
    ...GOLD,
    lamps: [['light', 100, 2, 11]],
    bells: [
      ['light', 100 / PHI, 6.5, 11, 1],
      ['light', 100 - 100 / PHI, 11, 11, 1],
    ],
    tray: c('fold:five-three', 'self'),
    tiers: [2],
    maxForks: 1,
    law: 'No box may contain itself.',
    solution: [['self', 'x'], ...around(2)],
  },
];

export const WORLDS = [
  { id: 'meadow', name: 'The Meadow', movement: 'Pulse', numeral: 'I' },
  { id: 'highlands', name: 'The Highlands', movement: 'Breath', numeral: 'II' },
  { id: 'sea', name: 'The Sea', movement: 'Tide', numeral: 'III' },
  { id: 'snow', name: 'The Snow', movement: 'Memory', numeral: 'IV' },
  { id: 'void', name: '', movement: 'Self', numeral: 'V' },
];
export const levelById = (id: string) => LEVELS.find((l) => l.id === id)!;
