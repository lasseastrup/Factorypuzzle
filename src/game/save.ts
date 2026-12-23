/* What is remembered between visits. If the browser will not keep anything, the game still plays. */

import type { Score } from '../model/level.ts';

export interface Settings {
  quality: string;
  music: number;
  sound: number;
  voice: number;
  subs: 'on' | 'large' | 'boxed' | 'off';
  calm: boolean;
  scale: number;
  all: boolean;
  rates: boolean;
}
export interface Done {
  at: number;
  jewels: [boolean, boolean, boolean];
  best: Score;
  edits: number;
  undos: number;
}
export interface SaveData {
  v: 2;
  done: Record<string, Done>;
  plots: Record<string, any>;
  won: Record<string, any>;
  designs: Record<string, any>;
  flags: Record<string, any>;
  settings: Settings;
  last: string | null;
  daily: Record<string, Done>;
}
const KEY = 'ratio.v2';
const fresh = (): SaveData => ({
  v: 2,
  done: {},
  plots: {},
  won: {},
  designs: {},
  flags: {},
  settings: { quality: 'auto', music: 0.8, sound: 0.8, voice: 1, subs: 'on', calm: false, scale: 1, all: false, rates: false },
  last: null,
  daily: {},
});

/* Some browsers keep nothing: private windows, strict settings, a frame in somebody else's page. How finely to draw is
   then written in the address, which is the one thing that is always still there when the page is loaded again. */
export const drawn = (): string | null => /^#draw-(\w+)$/.exec(location.hash)?.[1] || null;
export function reopen(store: Store, how: string | null, asked = false) {
  const kept = store.flush(),
    note = kept || !how ? '' : 'draw-' + how;
  /* it has been opened again once already, and nobody remembers why: that could go on for ever */
  if (!kept && !asked && (performance.getEntriesByType('navigation')[0] as any)?.type === 'reload') return;
  if (location.hash.slice(1) !== note) location.hash = note;
  location.reload();
}

export class Store {
  data: SaveData = fresh();
  private dirty = 0;
  readonly off: boolean;
  constructor(off = false) {
    this.off = off;
    if (off) return;
    try {
      const s = localStorage.getItem(KEY);
      if (s) this.read(s);
    } catch {
      /* start again */
    }
    /* only what has changed is written: the game may be open in another tab, further along than this one */
    addEventListener('pagehide', () => {
      if (this.dirty) this.flush();
    });
    addEventListener('visibilitychange', () => {
      if (document.hidden && this.dirty) this.flush();
    });
    addEventListener('storage', (e: StorageEvent) => {
      if (e.key !== KEY || !e.newValue || this.dirty) return;
      try {
        this.read(e.newValue);
      } catch {
        /* not for us */
      }
    });
  }
  private read(s: string) {
    const o = JSON.parse(s),
      f = fresh();
    if (o && o.v === 2) this.data = { ...f, ...o, settings: { ...f.settings, ...(o.settings || {}) } };
  }
  touch() {
    if (!this.dirty && !this.off) this.dirty = window.setTimeout(() => this.flush(), 700);
  }
  /** whether it could be written down */
  flush(): boolean {
    if (this.off) return false;
    clearTimeout(this.dirty);
    this.dirty = 0;
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
      return true;
    } catch {
      /* full, or forbidden */
      return false;
    }
  }
  /** will anything be here the next time? */
  get keeps(): boolean {
    try {
      localStorage.setItem(KEY + '?', '1');
      localStorage.removeItem(KEY + '?');
      return true;
    } catch {
      return false;
    }
  }
  wipe() {
    const s = this.data.settings;
    this.data = fresh();
    this.data.settings = { ...s, all: false };
    this.flush();
  }
  flag(k: string): boolean {
    return !!this.data.flags[k];
  }
  /** true the first time only */
  once(k: string): boolean {
    if (this.data.flags[k]) return false;
    this.data.flags[k] = 1;
    this.touch();
    return true;
  }
}
