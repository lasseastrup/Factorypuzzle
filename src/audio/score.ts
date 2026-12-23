/* One piece of music, forty-eight seconds long, that is also five pieces of music.

   Every world uses the same seven notes and the same sixteen chords, three seconds each. What changes is
   which note is home, which strand of the tune is on top, and who is playing. The four strands were
   written against each other, so that at the end they can all be played at once. They have never met.

   A strand has a note for every half second. A bell plays whichever note it lands on. So a slow bell
   picks out the bones of a tune and a quick one fills it in, and any two bells, whatever their quotas,
   are playing the same tune at different magnifications. */

const PC: Record<string, number> = { C: 0, 'C#': 1, D: 2, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, B: 11 };
const midi = (s: string) => PC[s.slice(0, -1)] + 12 * (+s.slice(-1) + 1);
const line = (s: string) =>
  s
    .trim()
    .split(/[\s|]+/)
    .map(midi);
const pcs = (s: string) => s.split(' ').map((q) => PC[q]);

export const STEP = 0.5,
  STEPS = 96,
  SLOT = 6;
/** what the harmony is made of, whoever is at home */
const TRIAD: Record<string, number[]> = {
  D: pcs('D F# A'),
  G: pcs('G B D'),
  Em: pcs('E G B'),
  A: pcs('A C# E'),
  Bm: pcs('B D F#'),
  A7: pcs('A C# E G'),
};
export const HARMONY = 'D G Em A  Bm G D A  D G Em A  G A Bm A7'.split(/\s+/);

/** home, and what is added to each chord there */
interface Home {
  bass: string[];
  add: Record<string, string>;
}
export const HOME: Home[] = [
  /* Ionian: D */
  {
    bass: 'D B E A B G F# A D G E A G G B A'.split(' '),
    add: { D: 'E', G: 'A', Em: 'D', A: 'B', Bm: 'A', A7: '' },
  },
  /* Dorian: E */
  {
    bass: 'B E E A B E D A B E E A E A B E'.split(' '),
    add: { D: 'B', G: 'E', Em: 'D', A: 'G', Bm: 'A', A7: 'E' },
  },
  /* Lydian: G */
  {
    bass: 'G G E A G G G A G G E G G G E A'.split(' '),
    add: { D: 'E', G: 'F#', Em: 'F#', A: 'B', Bm: 'A', A7: 'B' },
  },
  /* Aeolian: B */
  {
    bass: 'B G E F# B G D F# B G E F# G A B E'.split(' '),
    add: { D: 'B', G: 'F#', Em: 'D', A: 'F#', Bm: 'C#', A7: '' },
  },
  /* nowhere: D held under everything */
  {
    bass: 'D D D D D D D D D D D D D D D D'.split(' '),
    add: { D: 'E', G: 'A', Em: 'F#', A: 'B', Bm: 'E', A7: '' },
  },
];

export const STRAND: number[][] = [
  /* the pulse */
  line(`
    A4 D5 E5 F#5 F#5 E5 | D5 B4 D5 G5 F#5 D5 | E5 G5 F#5 B4 B4 D5 | C#5 D5 C#5 E5 A4 B4 |
    D5 C#5 D5 F#5 F#5 G5 | G5 A5 B5 G5 A5 G5 | A5 B5 A5 F#5 F#5 D5 | E5 F#5 E5 C#5 B4 C#5 |
    A4 D5 F#5 A5 A5 F#5 | D5 G5 B5 B5 A5 F#5 | G5 F#5 E5 G5 E5 D5 | E5 D5 C#5 C#5 E5 C#5 |
    B5 A5 G5 D5 D5 E5 | E5 C#5 E5 A5 A5 G5 | F#5 E5 D5 D5 F#5 E5 | E5 D5 C#5 C#5 C#5 E5`),
  /* the breath */
  line(`
    F#4 A4 A4 D5 A4 F#4 | G4 B4 D5 D5 D5 B4 | E5 D5 B4 B4 G4 B4 | A4 C#5 E5 C#5 A4 B4 |
    B4 D5 F#5 F#5 D5 B4 | G4 B4 D5 B4 D5 E5 | F#5 E5 D5 D5 A4 B4 | C#5 B4 A4 C#5 E5 C#5 |
    A4 D5 F#5 D5 A4 F#4 | B4 D5 G5 G5 D5 B4 | G5 F#5 E5 E5 B4 G4 | A4 B4 C#5 E5 C#5 A4 |
    B4 D5 G5 D5 B4 G4 | C#5 E5 A5 E5 C#5 E5 | D5 F#5 B5 F#5 D5 B4 | E5 D5 C#5 E5 C#5 A4`),
  /* the tide */
  line(`
    D5 A4 F#5 A5 F#5 A5 | B5 A5 G5 D5 G5 D5 | E5 G5 B5 G5 B5 G5 | A5 E5 C#5 E5 C#5 A4 |
    B4 D5 F#5 B5 F#5 D5 | G5 B5 D6 B5 D6 B5 | A5 F#5 D5 F#5 D5 A4 | E5 C#5 A4 C#5 E5 A5 |
    D5 F#5 A5 D6 A5 F#5 | B5 D6 B5 G5 B5 G5 | G5 E5 B4 E5 G5 B5 | A5 C#6 A5 E5 A5 E5 |
    D6 B5 G5 B5 G5 D5 | E5 A5 C#6 A5 C#6 A5 | B5 F#5 D5 F#5 B5 F#5 | G5 E5 C#5 E5 A4 C#5`),
  /* the memory */
  line(`
    F#5 F#5 F#5 D5 D5 E5 | D5 D5 D5 B4 B4 D5 | G5 G5 E5 E5 E5 D5 | E5 E5 C#5 C#5 A4 C#5 |
    D5 D5 D5 F#5 F#5 E5 | B5 B5 G5 G5 G5 A5 | A5 A5 A5 F#5 F#5 G5 | E5 E5 E5 C#5 E5 D5 |
    A5 A5 F#5 F#5 D5 F#5 | G5 G5 D5 D5 B4 D5 | E5 E5 E5 G5 G5 F#5 | C#5 C#5 E5 E5 A5 G5 |
    B5 B5 B5 G5 D5 G5 | A5 A5 A5 E5 C#5 E5 | F#5 F#5 F#5 D5 B4 D5 | E5 E5 C#5 C#5 G5 E5`),
];

export const stepAt = (t: number) => {
  const n = Math.floor(t / STEP + 1e-3);
  return ((n % STEPS) + STEPS) % STEPS;
};
export const tune = (k: number, step: number) => STRAND[k === 4 ? 0 : k][((step % STEPS) + STEPS) % STEPS];
export interface Chord {
  pcs: number[];
  core: number[];
  bass: number;
}
export function chordAt(home: number, step: number): Chord {
  const i = Math.floor(step / SLOT) % 16,
    n = HARMONY[i],
    H = HOME[home],
    core = TRIAD[n],
    a = H.add[n];
  return { core, pcs: a ? [...core, ...pcs(a).filter((q) => !core.includes(q))] : core, bass: PC[H.bass[i]] };
}
/** the kth note of a chord at or above a given one */
export function tone(chord: number[], from: number, k = 0): number {
  for (let m = from; ; m++) if (chord.includes(((m % 12) + 12) % 12) && k-- <= 0) return m;
}
/** a harmony note, so many chord notes below */
export function under(note: number, chord: number[], k = 1): number {
  let m = note;
  while (k > 0) {
    m--;
    if (chord.includes(((m % 12) + 12) % 12)) k--;
  }
  return m;
}
/** the nearest way of playing a chord to the way the last one was played */
export function voicing(chord: number[], seats: number[]): number[] {
  const used = new Set<number>();
  return seats.map((c) => {
    for (let d = 0; d < 12; d++)
      for (const m of [c - d, c + d])
        if (chord.includes(((m % 12) + 12) % 12) && !used.has(m)) {
          used.add(m);
          return m;
        }
    return c;
  });
}
