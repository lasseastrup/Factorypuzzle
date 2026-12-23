/* Scenes, written as ordinary code that waits. Time is the game's, not the clock's, so a scene plays the
   same in a trailer being rendered one frame a second as it does live. */

export class Flow {
  now = 0;
  dead = false;
  skipping = false;
  private w: { t: number; f?: () => boolean; r: () => void }[] = [];
  wait(s: number): Promise<void> {
    if (this.dead) return new Promise(() => {});
    if (this.skipping || s <= 0) return Promise.resolve();
    return new Promise((r) => this.w.push({ t: this.now + s, r }));
  }
  /** until something is so, or for so long at most */
  until(f: () => boolean, max = Infinity): Promise<void> {
    if (this.dead) return new Promise(() => {});
    if (f()) return Promise.resolve();
    return new Promise((r) => this.w.push({ t: this.now + max, f, r }));
  }
  step(dt: number) {
    this.now += dt;
    for (let i = this.w.length - 1; i >= 0; i--) {
      const q = this.w[i];
      if (this.now >= q.t || (q.f ? q.f() : this.skipping)) {
        this.w.splice(i, 1);
        /* hurrying ends where something had to happen */
        if (q.f) this.skipping = false;
        q.r();
      }
    }
  }
  /** hurry through everything that is only a matter of time */
  skip() {
    this.skipping = true;
  }
  kill() {
    this.dead = true;
    this.w = [];
  }
}
