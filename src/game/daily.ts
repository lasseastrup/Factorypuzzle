/* Today's page, and having done it. */

import { DAILY_HINTS, daily, dayName, dayOf } from '../data/daily.ts';
import { alsoKnow } from '../model/level.ts';
import type { Game } from './game.ts';

const id = (day: string) => 'daily-' + day, before = (day: string, n: number) => new Date(Date.parse(day + 'T12:00:00Z') - n * 864e5).toISOString().slice(0, 10);
export function today(g: Game, day = dayOf()) {
  const l = daily(day); alsoKnow(l); for (const k in g.S.plots) if (k.startsWith('daily-') && k !== l.id) delete g.S.plots[k]; for (const k in g.S.flags) if (k.startsWith('said.daily-') && k !== 'said.' + l.id) delete g.S.flags[k];
  const m = g.stage.worlds.get('meadow'); if (g.extra && g.extra.level !== l && m) { if (g.slot === 6 && g.worldId === 'meadow') g.drop(); m.close(6); }
  g.extra = { level: l, kind: 'daily', day: dayName(day), hint: DAILY_HINTS[l.title] }; g.director.travel('meadow', 6);
}
/** how many days in a row, counting this one */
export function streak(g: Game, day: string) { let n = 0; while (g.S.daily[id(before(day, n))]) n++; return n; }
const dayIn = (g: Game) => g.extra!.level.id.slice(6);
const COUNT = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
export function running(g: Game) { const n = streak(g, dayIn(g)); return n > 1 ? `${COUNT[n] || n} days running. Another one tomorrow.` : 'There will be another one tomorrow.'; }
/** something to send to a friend */
export async function copyDay(g: Game) {
  const d = g.S.daily[g.extra!.level.id]; if (!d) return; const n = streak(g, dayIn(g)), t = `Ratio, ${g.extra!.day}\n${g.extra!.level.title}\n${d.jewels.map((j) => (j ? '\u25c6' : '\u25c7')).join(' ')}  ${d.best.machines} machines, ${Math.round(d.best.belt * 10) / 10} m of belt${n > 1 ? `\n${n} days running` : ''}\n${location.href.split('#')[0].split('?')[0]}`;
  try { await navigator.clipboard.writeText(t); g.ui.toast('Copied. The answer is not in it.'); } catch { g.ui.toast('This browser will not let go of it.', true); }
}
