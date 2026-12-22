/* Someone has sent us a page. */
import type { Game } from './game.ts';
export async function visit(g: Game): Promise<boolean> { void g; return false; }
