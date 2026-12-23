/* What is remembered between visits. If the browser will not keep anything, the game still plays. */

import type { Score } from '../model/level.ts';

export interface Settings { quality: string; music: number; sound: number; voice: number; subs: 'on' | 'large' | 'boxed' | 'off'; calm: boolean; scale: number; all: boolean; rates: boolean }
export interface Done { at: number; jewels: [boolean, boolean, boolean]; best: Score; edits: number; undos: number }
export interface SaveData { v: 2; done: Record<string, Done>; plots: Record<string, any>; won: Record<string, any>; designs: Record<string, any>; flags: Record<string, any>; settings: Settings; last: string | null; daily: Record<string, Done> }
const KEY = 'ratio.v2';
const fresh = (): SaveData => ({ v: 2, done: {}, plots: {}, won: {}, designs: {}, flags: {}, settings: { quality: 'auto', music: 0.8, sound: 0.8, voice: 1, subs: 'on', calm: false, scale: 1, all: false, rates: false }, last: null, daily: {} });

export class Store {
  data: SaveData = fresh(); private dirty = 0; readonly off: boolean;
  constructor(off = false) {
    this.off = off; if (off) return;
    try { const s = localStorage.getItem(KEY); if (s) this.read(s); } catch { /* start again */ }
    /* only what has changed is written: the game may be open in another tab, further along than this one */
    addEventListener('pagehide', () => { if (this.dirty) this.flush(); }); addEventListener('visibilitychange', () => { if (document.hidden && this.dirty) this.flush(); });
    addEventListener('storage', (e: StorageEvent) => { if (e.key !== KEY || !e.newValue || this.dirty) return; try { this.read(e.newValue); } catch { /* not for us */ } });
  }
  private read(s: string) { const o = JSON.parse(s), f = fresh(); if (o && o.v === 2) this.data = { ...f, ...o, settings: { ...f.settings, ...(o.settings || {}) } }; }
  touch() { if (!this.dirty && !this.off) this.dirty = window.setTimeout(() => this.flush(), 700); }
  flush() { if (this.off) return; clearTimeout(this.dirty); this.dirty = 0; try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* full, or forbidden */ } }
  wipe() { const s = this.data.settings; this.data = fresh(); this.data.settings = { ...s, all: false }; this.flush(); }
  flag(k: string): boolean { return !!this.data.flags[k]; }
  /** true the first time only */
  once(k: string): boolean { if (this.data.flags[k]) return false; this.data.flags[k] = 1; this.touch(); return true; }
}
