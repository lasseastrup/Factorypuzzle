/* Items, machines and belts. All rates are per minute and multiples of 5, so that every
   balanced period is a whole number of twelfths of a second (docs/design.md §2, §7). */

export type ItemId =
  | 'ore'
  | 'ingot'
  | 'plate'
  | 'rod'
  | 'screw'
  | 'escape'
  | 'cuore'
  | 'cuingot'
  | 'pipe'
  | 'bellows'
  | 'sand'
  | 'glass'
  | 'slag'
  | 'lens'
  | 'light'
  | 'memory';

export interface ItemDef {
  name: string;
  plural: string;
  short: string;
  color: number;
}

export const ITEMS: Record<ItemId, ItemDef> = {
  ore: { name: 'Iron Ore', plural: 'iron ore', short: 'ORE', color: 0x9a7560 },
  ingot: { name: 'Iron Ingot', plural: 'ingots', short: 'ING', color: 0xc9d3dc },
  plate: { name: 'Plate', plural: 'plates', short: 'PLT', color: 0x7fb0d6 },
  rod: { name: 'Rod', plural: 'rods', short: 'ROD', color: 0xd9bf83 },
  screw: { name: 'Screw', plural: 'screws', short: 'SCR', color: 0x6f8cf0 },
  escape: { name: 'Escapement', plural: 'escapements', short: 'ESC', color: 0xf0c45a },
  cuore: { name: 'Copper Ore', plural: 'copper ore', short: 'CUO', color: 0x5fa08c },
  cuingot: { name: 'Copper Ingot', plural: 'copper ingots', short: 'CUI', color: 0xe08a5c },
  pipe: { name: 'Pipe', plural: 'pipes', short: 'PIP', color: 0xf0a071 },
  bellows: { name: 'Bellows', plural: 'bellows', short: 'BEL', color: 0xb5593f },
  sand: { name: 'Sand', plural: 'sand', short: 'SND', color: 0xe9d6a6 },
  glass: { name: 'Glass', plural: 'glass', short: 'GLS', color: 0x9fe6df },
  slag: { name: 'Slag', plural: 'slag', short: 'SLG', color: 0x6a5f73 },
  lens: { name: 'Lens', plural: 'lenses', short: 'LNS', color: 0x8fd0ff },
  light: { name: 'Light', plural: 'light', short: 'LUX', color: 0xffe2a0 },
  memory: { name: 'Memory', plural: 'memories', short: 'MEM', color: 0xc9a2ff },
};

export type MachineType =
  | 'drill'
  | 'furnace'
  | 'press'
  | 'mill'
  | 'lathe'
  | 'bench'
  | 'crucible'
  | 'tumbler'
  | 'loom'
  | 'box'
  | 'bell'
  | 'source'
  | 'junction'
  | 'termIn'
  | 'termOut';

export type Kind = 'drill' | 'machine' | 'box' | 'bell' | 'source' | 'junction' | 'term';

export type Rates = Partial<Record<ItemId, number>>;
export interface Recipe {
  id: string;
  label: string;
  in: Rates;
  out: Rates;
}

export interface MachineDef {
  name: string;
  kind: Kind;
  w: number;
  h: number;
  cost: number;
  recipes: Recipe[];
  /** the recipe follows from what arrives, so the player is never asked */
  auto?: boolean;
  blurb: string;
}

const R = (id: string, label: string, i: Rates, o: Rates): Recipe => ({ id, label, in: i, out: o });

export const MACHINES: Record<MachineType, MachineDef> = {
  drill: { name: 'Drill', kind: 'drill', w: 2, h: 2, cost: 1, recipes: [], blurb: 'Goes on a seam. Takes what the seam gives.' },
  furnace: {
    name: 'Furnace',
    kind: 'machine',
    w: 2,
    h: 2,
    cost: 1,
    auto: true,
    recipes: [R('ingot', 'Iron Ingot', { ore: 30 }, { ingot: 30 }), R('cuingot', 'Copper Ingot', { cuore: 30 }, { cuingot: 30 })],
    blurb: 'One ore in, one ingot out. Still hot when it leaves.',
  },
  press: {
    name: 'Press',
    kind: 'machine',
    w: 2,
    h: 3,
    cost: 1,
    auto: true,
    recipes: [R('plate', 'Plate', { ingot: 30 }, { plate: 20 })],
    blurb: 'Three ingots become two plates.',
  },
  mill: {
    name: 'Mill',
    kind: 'machine',
    w: 2,
    h: 3,
    cost: 1,
    auto: true,
    recipes: [R('rod', 'Rod', { ingot: 30 }, { rod: 30 }), R('pipe', 'Pipe', { cuingot: 30 }, { pipe: 60 })],
    blurb: 'Draws metal long. Iron into rods, copper into twice as many pipes.',
  },
  lathe: {
    name: 'Lathe',
    kind: 'machine',
    w: 2,
    h: 2,
    cost: 1,
    auto: true,
    recipes: [R('screw', 'Screw', { rod: 30 }, { screw: 90 })],
    blurb: 'One rod, three screws. Ninety a minute, flat out.',
  },
  bench: {
    name: 'Assembler',
    kind: 'machine',
    w: 3,
    h: 4,
    cost: 1,
    recipes: [
      R('escape', 'Escapement', { plate: 20, screw: 90 }, { escape: 10 }),
      R('bellows', 'Bellows', { plate: 20, pipe: 60 }, { bellows: 10 }),
      R('lens', 'Lens', { glass: 40, rod: 30 }, { lens: 10 }),
    ],
    blurb: 'Two arms, two ingredients, one thing.',
  },
  crucible: {
    name: 'Crucible',
    kind: 'machine',
    w: 3,
    h: 3,
    cost: 1,
    auto: true,
    recipes: [R('glass', 'Glass', { sand: 60 }, { glass: 40, slag: 20 })],
    blurb: 'Glass, and something else. Stops if either has nowhere to go.',
  },
  tumbler: {
    name: 'Tumbler',
    kind: 'machine',
    w: 2,
    h: 2,
    cost: 1,
    auto: true,
    recipes: [R('sand', 'Sand', { slag: 20 }, { sand: 10 })],
    blurb: 'Grinds slag back to sand. Half of it, anyway.',
  },
  loom: {
    name: 'Loom',
    kind: 'machine',
    w: 4,
    h: 4,
    cost: 1,
    recipes: [R('memory', 'Memory', { escape: 10, bellows: 10, lens: 10 }, { memory: 10 })],
    blurb: 'A pulse, a breath and a way of seeing.',
  },
  box: { name: 'Box', kind: 'box', w: 5, h: 3, cost: 0, recipes: [], blurb: 'A small plot. You can go in.' },
  bell: { name: 'Bell', kind: 'bell', w: 3, h: 3, cost: 0, recipes: [], blurb: 'Give it what it asks for, in time.' },
  source: { name: 'Lamp', kind: 'source', w: 2, h: 2, cost: 0, recipes: [], blurb: 'It gives what it gives.' },
  junction: {
    name: 'Fork',
    kind: 'junction',
    w: 0.5,
    h: 0.5,
    cost: 0,
    recipes: [],
    blurb: 'Divides evenly. It is all it knows.',
  },
  termIn: { name: 'Way in', kind: 'term', w: 1, h: 1, cost: 0, recipes: [], blurb: 'A port on the outside of this box.' },
  termOut: { name: 'Way out', kind: 'term', w: 1, h: 1, cost: 0, recipes: [], blurb: 'A port on the outside of this box.' },
};

/* A tier is faster as well as denser, so tiers can be told apart at partial load. (v0.9 §5.2) */
export interface BeltTier {
  id: 1 | 2 | 3;
  name: string;
  cap: number;
  speed: number;
  color: number;
}
export const BELTS: BeltTier[] = [
  { id: 1, name: 'Mk1', cap: 60, speed: 1.5, color: 0x9aa0a6 },
  { id: 2, name: 'Mk2', cap: 120, speed: 2.25, color: 0x5fa3c7 },
  { id: 3, name: 'Mk3', cap: 240, speed: 3.0, color: 0xd9a552 },
];
export const tierOf = (id: number): BeltTier => BELTS.find((b) => b.id === id) || BELTS[0];

/** One turn of a dial. Also one musical phrase. */
export const TURN = 12;
/** marks a rate leaves on a dial in one turn */
export const marksPerTurn = (rate: number) => Math.round((rate * TURN) / 60);

export const recipeOf = (type: MachineType, id: string | null | undefined): Recipe | null =>
  MACHINES[type].recipes.find((r) => r.id === id) || null;

export const PHI = (1 + Math.sqrt(5)) / 2;

/** How big a box is outside, from how big it is inside. Golden boxes fill the golden slot. */
export const BOX_IN = { w: 21, h: 13 };
export const boxSize = (def: { golden?: boolean } | null | undefined) =>
  def && def.golden ? { w: 13, h: 8 } : { w: MACHINES.box.w, h: MACHINES.box.h };
