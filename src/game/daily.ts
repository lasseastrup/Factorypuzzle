import type { Game } from './game.ts';
export async function today(g: Game) { g.ui.toast('Not yet.'); }
export function done(g: Game) { void g; }
