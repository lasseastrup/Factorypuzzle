/* Today's page, and having done it. */

import { DAILY_HINTS, daily, dayName, dayOf } from '../data/daily.ts';
import { alsoKnow } from '../model/level.ts';
import { framed } from '../ui/dom.ts';
import type { Game } from './game.ts';

/** which edition this reader gets: nothing is on it that is not in the part of the book that has been read */
const edition = (g: Game) => (g.S.done.lighthouse || g.ended || g.S.settings.all ? 3 : g.S.done.organ ? 2 : 1),
  did = (g: Game, day: string) => ['', '.1', '.2'].some((e) => g.S.daily['daily-' + day + e]),
  before = (day: string, n: number) => new Date(Date.parse(day + 'T12:00:00Z') - n * 864e5).toISOString().slice(0, 10);
export function today(g: Game, day = dayOf()) {
  /* and the page does not change under anybody's hands if they read on */
  const T = g.S.flags.today,
    ed: number = T?.day === day ? T.ed : edition(g);
  if (T?.day !== day) {
    g.S.flags.today = { day, ed };
    g.store.touch();
  }
  const l = daily(day, ed);
  alsoKnow(l);
  for (const k in g.S.plots) if (k.startsWith('daily-') && k !== l.id) delete g.S.plots[k];
  for (const k in g.S.flags) if (k.startsWith('said.daily-') && k !== 'said.' + l.id) delete g.S.flags[k];
  const m = g.stage.worlds.get('meadow');
  if (g.extra && g.extra.level !== l && m) {
    if (g.slot === 6 && g.worldId === 'meadow') g.drop();
    m.close(6);
  }
  g.extra = { level: l, kind: 'daily', day: dayName(day), brief: dayName(day, 'short'), hint: DAILY_HINTS[l.title] };
  g.director.travel('meadow', 6);
}
/** how many days in a row, counting this one */
export function streak(g: Game, day: string) {
  let n = 0;
  while (did(g, before(day, n))) n++;
  return n;
}
const dayIn = (g: Game) => g.extra!.level.id.slice(6, 16);
const COUNT = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
export function running(g: Game) {
  const n = streak(g, dayIn(g));
  return n > 1 ? `${COUNT[n] || n} days running. Another one tomorrow.` : 'There will be another one tomorrow.';
}
/** something to send to a friend */
export async function copyDay(g: Game) {
  const d = g.S.daily[g.extra!.level.id];
  if (!d) return;
  const n = streak(g, dayIn(g)),
    t = `Ratio, ${g.extra!.day}\n${g.extra!.level.title}\n${d.jewels.map((j) => (j ? '\u25c6' : '\u25c7')).join(' ')}  ${d.best.machines} machines, ${Math.round(d.best.belt * 10) / 10} m of belt${n > 1 ? `\n${n} days running` : ''}${/* inside somebody else's page the address is of no use to anybody */ framed ? '' : '\n' + location.href.split('#')[0].split('?')[0]}`;
  try {
    await navigator.clipboard.writeText(t);
    g.ui.toast('Copied. The answer is not in it.');
  } catch {
    g.ui.toast('This browser will not let go of it.', true);
  }
}
