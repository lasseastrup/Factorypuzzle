import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../src/data/levels.ts';
import { openLevel, replay, score, verdict, solved, par } from '../src/model/level.ts';
import { MACHINES, PHI } from '../src/sim/defs.ts';
import { solvePlot } from '../src/sim/flatten.ts';
import { Transport, litMarks } from '../src/sim/transport.ts';
import { forkCount } from '../src/model/edit.ts';

const allowed = (L: any, type: string) =>
  type === 'junction' || type === 'termIn' || type === 'termOut' || L.tray.some((c: any) => c.type === type);

describe('every level can be finished', () => {
  for (const L of LEVELS)
    test(L.title, () => {
      const { plot } = solved(L.id);
      const v = verdict(plot);
      assert.ok(v.ok, v.bells.map((b) => `${b.got}/${b.want}`).join(' '));
      /* flat out, and exactly enough */
      for (const b of v.bells) assert.ok(Math.abs(b.got - b.want) < 2e-3, `${b.got} for ${b.want}`);
      const visit = (p: any) => {
        for (const e of p.ents) {
          if (e.def && !e.self && !e.def.golden) visit(e.def);
          if (MACHINES[e.type as keyof typeof MACHINES].kind === 'machine') assert.ok(e.f > 0.9999, `${e.id} at ${e.f}`);
          if (!e.fixed && e.type !== 'box') assert.ok(allowed(L, e.type), e.type);
        }
      };
      visit(plot);
      /* with what the page allows */
      for (const l of plot.links) assert.ok(L.tiers.includes(l.tier!), `belt tier ${l.tier}`);
      if (L.maxForks != null) assert.ok(forkCount(plot) <= L.maxForks);
      assert.equal(
        plot.links.some((l) => l.wrong),
        false,
      );
      assert.ok(par(L.id).belt > 0);
    });
});

describe('every shape closes, on the real floor', () => {
  for (const L of LEVELS.filter((x) => x.id !== 'self'))
    test(L.title, () => {
      const { plot } = replay(openLevel(L), L.solution);
      const tr = new Transport();
      tr.load(solvePlot(plot).flat);
      const bells = plot.ents.filter((e) => e.type === 'bell');
      let at = -1;
      for (let i = 0; i < 60 * 240 && at < 0; i++) {
        tr.step(1 / 60);
        tr.events.length = 0;
        if (bells.every((b) => litMarks(b, tr.t) >= Math.round(b.rate! / 5))) at = tr.t;
      }
      assert.ok(at > 0 && at < 150, `closed at ${at}`);
    });
});

test('the ratios of the fourth movement, and where they lead', () => {
  const r = ['two-one', 'three-two-again', 'five-three', 'self'].map((id) => {
    const v = verdict(solved(id).plot);
    return v.bells[0].got / v.bells[1].got;
  });
  assert.ok(Math.abs(r[0] - 2) < 1e-4 && Math.abs(r[1] - 1.5) < 1e-4 && Math.abs(r[2] - 5 / 3) < 1e-4);
  assert.ok(Math.abs(r[3] - PHI) < 1e-5, `${r[3]}`);
});
test('the last page cannot be finished without breaking the law', () => {
  const L = LEVELS.find((l) => l.id === 'self')!;
  const honest = replay(openLevel(L), [['fold', 'five-three', 'x'], ...L.solution.slice(1)]).plot;
  const v = verdict(honest);
  assert.equal(v.ok, false);
  assert.ok(Math.abs(v.bells[0].got / v.bells[1].got - 8 / 5) < 1e-4, 'eight to five: close, and close is not a ratio');
});
test('pars are stable', () => {
  assert.deepEqual(score(solved('escapement').plot), par('escapement'));
});
