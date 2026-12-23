/* Someone has sent us a page. The whole of it is in the link; nothing is fetched, and nothing in it is
   trusted (model/pack.ts). It is laid out in the meadow, running, and it is a copy: it can be played with. */

import { LEVELS } from '../data/levels.ts';
import { fromCode } from '../model/pack.ts';
import { solvePlot } from '../sim/flatten.ts';
import { DAILY_HINTS, daily } from '../data/daily.ts';
import { HINTS } from '../data/hints.ts';
import { alsoKnow } from '../model/level.ts';
import { Desk } from './desk.ts';
import type { Game } from './game.ts';
import { ATELIER } from './game.ts';

export async function visit(g: Game): Promise<boolean> {
  const m = /[#&]p=([\w-]+)/.exec(location.hash);
  if (!m) return false;
  history.replaceState(null, '', location.pathname + location.search);
  const o = await fromCode(m[1]),
    id = typeof o?.l === 'string' ? o.l : '',
    L =
      LEVELS.find((l) => l.id === id) ||
      (id === ATELIER.id
        ? ATELIER
        : /^daily-\d{4}-\d\d-\d\d(\.[12])?$/.test(id) && Date.parse(id.slice(6, 16))
          ? tryDaily(id.slice(6, 16), +id.slice(17) || 3)
          : null),
    p = o && L ? Desk.load(L, o.p) : null;
  if (!L || !p || p.w !== L.w || p.h !== L.h) {
    setTimeout(() => g.ui.toast('That link has lost something on the way.', true, 6000), 1200);
    return false;
  }
  solvePlot(p);
  const V = { ...L, id: 'visit', world: 0 };
  alsoKnow(V);
  g.extra = {
    level: V,
    kind: 'visit',
    day: 'Somebody else\u2019s page',
    hint: HINTS[L.id] || DAILY_HINTS[L.title] || '',
    of: L.id,
    plot: p,
  };
  g.worldId = 'meadow';
  g.ui.world('meadow');
  g.stage.enter('meadow');
  g.above('meadow', 0.01);
  g.stage.cut({ ...g.stage.to, dist: 90 });
  for (let i = 0; i < 40 * 12; i++) {
    for (const w of g.stage.worlds.values()) w.simulate(1 / 12, -1, () => {});
    g.clock += 1 / 12;
  }
  g.take(6, true, 1.1);
  g.world.wake(6);
  setTimeout(
    () => g.ui.toast('Somebody folded this page into a link. It is a copy. Do what you like with it.', false, 7000),
    1800,
  );
  return true;
}
function tryDaily(day: string, edition: number) {
  try {
    return daily(day, edition);
  } catch {
    return null;
  }
}
