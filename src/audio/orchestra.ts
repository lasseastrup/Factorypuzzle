import { Silence, type Sound } from './sound.ts';
import type { Settings } from '../game/save.ts';
export function make(_s: Settings): Sound { return new Silence(); }
