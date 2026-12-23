/* The Manual, speaking. One voice, one thing at a time. */
import { SCRIPT, lineId, readTime } from '../story/script.ts';
import { Flow } from './flow.ts';
import type { Game } from './game.ts';

export class Story {
  g: Game;
  private talk: Flow | null = null;
  speaking: string | null = null;
  quietFor = 0;
  private barkAt = -40;
  constructor(g: Game) {
    this.g = g;
  }
  /** Say a run of lines. Resolves when it is over, or never, if something else was said instead. */
  async tell(
    key: string,
    o: {
      gap?: number;
      lead?: number;
      cls?: string | ((i: number) => string);
      flow?: Flow;
      hold?: boolean;
      onLine?: (i: number) => void;
    } = {},
  ): Promise<void> {
    const lines = SCRIPT[key];
    if (!lines) return;
    this.stop();
    const f = o.flow || (this.talk = new Flow());
    this.speaking = key;
    this.g.sound.preload([key]);
    await f.wait(o.lead ?? 0.25);
    for (let i = 0; i < lines.length; i++) {
      if (f.skipping) break;
      const t = lines[i],
        d = this.g.sound.voice(lineId(key, i)) ?? readTime(t);
      o.onLine?.(i);
      this.g.ui.say(t, (typeof o.cls === 'function' ? o.cls(i) : o.cls) ?? this.style());
      await f.wait(d + (o.gap ?? 0.45));
    }
    if (f.skipping) this.g.sound.hush();
    if (!o.hold || f.skipping) this.g.ui.say(null);
    this.speaking = null;
    this.quietFor = 0;
  }
  /** something said in passing, if there is room for it */
  bark(key: string, once = true) {
    if (this.speaking || this.g.cine || this.g.clock - this.barkAt < 25) return;
    if (once && !this.g.store.once(key)) return;
    this.barkAt = this.g.clock;
    void this.tell(key);
  }
  stop() {
    if (this.talk) {
      this.talk.kill();
      this.talk = null;
    }
    if (this.speaking) {
      this.g.sound.hush();
      this.g.ui.say(null);
    }
    this.speaking = null;
  }
  step(dt: number) {
    this.talk?.step(dt);
    if (!this.speaking) this.quietFor += dt;
  }
  hurry() {
    if (this.talk && this.speaking) {
      this.talk.skip();
      return true;
    }
    return false;
  }
  private style() {
    return this.g.cine ? 's1' : '';
  }
}
