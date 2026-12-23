/* The music is arithmetic too, so it can be checked. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { HARMONY, HOME, SLOT, STEPS, STRAND, chordAt, tune, under, voicing } from '../src/audio/score.ts';

test('sixteen chords, and a note for every half second of every strand', () => {
  assert.equal(HARMONY.length * SLOT, STEPS);
  for (const h of HOME) assert.equal(h.bass.length, 16);
  for (const s of STRAND) {
    assert.equal(s.length, STEPS);
    s.forEach((m, i) => assert.ok(m >= 64 && m <= 86, `step ${i}: ${m}`));
  }
});
test('only seven notes are used, in every world', () => {
  const D = new Set([2, 4, 6, 7, 9, 11, 1]);
  for (const s of STRAND) for (const m of s) assert.ok(D.has(m % 12));
  for (let w = 0; w < 5; w++) for (let i = 0; i < STEPS; i++) for (const p of chordAt(w, i).pcs) assert.ok(D.has(p));
});
test('at any quota in the game, a bell mostly lands on the chord', () => {
  for (const [k, s] of STRAND.entries())
    for (const rate of [10, 15, 20, 30, 40, 60, 90, 120]) {
      const every = 120 / rate;
      let hit = 0,
        n = 0;
      for (let q = 0; q < STEPS; q += every) {
        const i = Math.floor(q + 1e-6);
        n++;
        if (chordAt(0, i).core.includes(s[i] % 12)) hit++;
      }
      assert.ok(hit / n >= (every > 2 ? 0.9 : every === 2 ? 0.8 : 0.66), `strand ${k} at ${rate}: ${hit}/${n}`);
    }
});
test('a bell never has to leap more than an octave', () => {
  for (const [k, s] of STRAND.entries())
    for (const every of [1, 2, 3, 4, 6])
      for (let i = 0; i < STEPS; i += every)
        assert.ok(Math.abs(s[i] - s[(i + every) % STEPS]) <= 12, `strand ${k} every ${every} at ${i}`);
});
test('the four strands can be played together', () => {
  let rub = 0,
    n = 0;
  for (let i = 0; i < STEPS; i++)
    for (let a = 0; a < 4; a++)
      for (let b = a + 1; b < 4; b++) {
        const d = Math.abs(STRAND[a][i] - STRAND[b][i]) % 12;
        n++;
        if (d === 1 || d === 11) {
          rub++;
          assert.ok(i % 2 === 1 || i % SLOT !== 0, `strands ${a} and ${b} grate on the downbeat at ${i}`);
        }
        if (d === 6) assert.notEqual(i % SLOT, 0, `tritone at ${i}`);
      }
  assert.ok(rub / n < 0.02, `${rub} of ${n}`);
});
test('harmony is underneath, and voices move as little as they can', () => {
  for (let i = 0; i < STEPS; i += SLOT) {
    const c = chordAt(0, i),
      m = tune(0, i),
      u = under(m, c.core, 1);
    assert.ok(u < m && m - u <= 9 && c.core.includes(u % 12));
    const v = voicing(c.pcs, [57, 62, 66, 69, 74]);
    assert.equal(new Set(v).size, 5);
    v.forEach((q, j) => assert.ok(Math.abs(q - [57, 62, 66, 69, 74][j]) <= 4));
  }
});
