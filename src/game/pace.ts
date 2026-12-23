/** Keeps an eye on the pace. A machine that cannot keep up gets a picture that is a little less sharp.
    But a browser that is saving the battery draws thirty times a second whatever is asked of it, and a processor that is
    out of breath doesn't care how many pixels there are. A softer picture helps neither of them. So before any sharpness
    is given up, somebody looks at what a picture really costs, and afterwards, at whether it was worth it. */
interface Eyes {
  /** draws a picture and waits for it: milliseconds */
  cost(): number;
  sharp(scale: number): void;
}
export class Pace {
  /** where the picture was found not to be the trouble */
  private fine: unknown = null;
  private slow = 0;
  private times: number[] = [];
  private full: number;
  private scale: number;
  private eyes: Eyes;

  constructor(full: number, eyes: Eyes) {
    this.full = this.scale = full;
    this.eyes = eyes;
  }

  /** a frame took this many seconds, in this place */
  frame(dt: number, place: unknown) {
    this.times.push(dt);
    if (this.times.length <= 90) return;
    this.times.sort((a, b) => a - b);
    const beat = this.times[45] * 1000;
    this.slow = beat > 24 ? this.slow + 1 : 0;
    this.times.length = 0;
    if (this.slow < 2 || this.fine === place) return;
    this.slow = 0;
    const was = this.scale,
      least = this.full * 0.55,
      before = this.eyes.cost();
    if (before > 15 && was > least) {
      this.set(Math.max(least, was * 0.85));
      if (this.eyes.cost() < before * 0.95) return;
      this.set(was);
    } else if (before <= 15 && was < this.full) {
      /* quick enough by now, and still no faster: then it is the browser that keeps this pace. As sharp as fits into it */
      this.set(Math.min(this.full, was * Math.sqrt((beat * 0.85) / before)));
    }
    this.fine = place;
  }
  private set(scale: number) {
    this.scale = scale;
    this.eyes.sharp(scale);
  }
}
