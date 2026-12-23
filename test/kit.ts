/* A tiny notation for wiring up plots without caring where anything stands.
     wire({ d: 'drill:ore:30', f: 'furnace', b: 'bell:ingot:30' }, 'd-f-b')
   `a=b` is Mk2, `a#b` is Mk3, `a.1-b.2` names ports. */
import type { HEnt, HLink, HPlot } from '../src/sim/flatten.ts';
import { BELTS, type ItemId } from '../src/sim/defs.ts';

export function wire(ents: Record<string, string | Partial<HEnt>>, chains: string, len = 6): HPlot {
  const p: HPlot = { ents: [], links: [], w: 21, h: 13 };
  for (const [id, s] of Object.entries(ents)) {
    if (typeof s !== 'string') {
      p.ents.push({ id, recipe: null, ...s } as HEnt);
      continue;
    }
    const [type, a, b] = s.split(':');
    const e: any = { id, type, recipe: null };
    if (type === 'drill' || type === 'source' || type === 'bell') {
      e.item = a as ItemId;
      e.rate = +b;
    } else if (type === 'termIn' || type === 'termOut') e.index = +(a || 0);
    else if (a) e.recipe = a;
    p.ents.push(e);
  }
  let n = 0;
  for (const chain of chains.trim().split(/\s+/)) {
    const parts = chain.split(/([-=#])/);
    for (let i = 0; i + 2 < parts.length; i += 2) {
      const [from, fp] = parts[i].split('.'),
        [to, tp] = parts[i + 2].split('.');
      const tier = parts[i + 1] === '-' ? 1 : parts[i + 1] === '=' ? 2 : 3;
      const l: HLink = {
        id: 'l' + n++,
        from,
        to,
        fromPort: +(fp || 0),
        toPort: +(tp || 0),
        tier,
        cap: BELTS[tier - 1].cap,
        length: len,
      };
      for (const x of [from, to]) if (!p.ents.find((e) => e.id === x)) p.ents.push({ id: x, type: 'junction' } as HEnt);
      p.links.push(l);
    }
  }
  return p;
}
export const ent = (p: HPlot, id: string) => p.ents.find((e) => e.id === id)!;
export const link = (p: HPlot, from: string, to: string) => p.links.find((l) => l.from === from && l.to === to)!;

/** The recursive wiring of movements IV and V. `inner` is what stands in the gap. */
export function golden(rate: number, qa: number, qb: number, inner: Partial<HEnt> | null, tier = 3): HPlot {
  const c = tier === 1 ? '-' : tier === 2 ? '=' : '#';
  const p = inner
    ? wire(
        { s: `source:light:${rate}`, a: `bell:light:${qa}`, b: `bell:light:${qb}`, x: { type: 'box', ...inner } as any },
        `s${c}j j${c}a j${c}x.0 x.0${c}b x.1${c}j`,
      )
    : wire({ s: `source:light:${rate}`, a: `bell:light:${qa}`, b: `bell:light:${qb}` }, `s${c}j j${c}a j${c}k k${c}b k${c}j`);
  /* bells order: A then B */
  ent(p, 'a').index = 0;
  ent(p, 'b').index = 1;
  p.golden = true;
  return p;
}
