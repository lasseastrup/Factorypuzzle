/* What the rest of the game may ask of the sound. */
import type { SimEvent } from '../sim/transport.ts';
import type { PlotView } from '../render/factory.ts';
export interface Mood {
  world: string;
  dist: number;
  health: number;
  closing: number;
  glory: number;
  title: number;
  night: number;
  speed: number;
  clock: number;
  level: string | null;
  paused: boolean;
  /** how much of this world is awake, 0..1 */
  life: number;
  /** the escapement has been built, and can be heard */
  ticks: boolean;
}
export interface Sound {
  ready: boolean;
  unlock(): void;
  frame(dt: number, m: Mood): void;
  /** things about to happen in a factory; `near` 0..1, `pan` -1..1 */
  hear(events: SimEvent[], v: PlotView, near: number, pan: number, clock: number): void;
  ui(name: string, k?: number): void;
  /** speak a line; how long it will take, or null if there is no recording to hand */
  voice(id: string): number | null;
  hush(): void;
  levels(music: number, sound: number, voice: number): void;
  preload(keys: string[]): void;
  scene(name: string, k?: number): void;
}
export class Silence implements Sound {
  ready = false;
  unlock() {}
  frame() {}
  hear() {}
  ui() {}
  voice() {
    return null;
  }
  hush() {}
  levels() {}
  preload() {}
  scene() {}
}
