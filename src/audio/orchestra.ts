/* The orchestra, and whoever is conducting it.

   The factory plays itself: every stroke a machine makes and every thing that lands on a bell is a note,
   announced a moment before it happens so that it can be exactly in time. What note it is comes from the
   score. Around that there are players who only join in when things are going well.

   It will play into a live output, or into an offline one for making films, where time is whatever it is
   told. Nothing asks the context what time it is except now(). */

import type { MachineType } from '../sim/defs.ts';
import type { SimEvent } from '../sim/transport.ts';
import type { PlotView } from '../render/factory.ts';
import type { Settings } from '../game/save.ts';
import { SCRIPT, lineId } from '../story/script.ts';
import { build, list, type Tone } from './bank.ts';
import code from './bank.worker.ts?worker';
import { SLOT, STEP, STEPS, chordAt, stepAt, tone, tune, under, voicing, type Chord } from './score.ts';
import type { Mood, Sound } from './sound.ts';

declare const __VOICE__: Record<string, number>;
export const VOICE: Record<string, number> = typeof __VOICE__ === 'undefined' ? {} : __VOICE__;
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v)),
  smooth = (a: number, b: number, v: number) => {
    const t = clamp((v - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
const HOMES = ['meadow', 'highlands', 'sea', 'snow', 'void'];

/* ------------------------------------------------------------------------------- where everyone sits */

type Bus = 'mach' | 'mus' | 'ui' | 'amb';
/** loudness, how much of the room, and which way out */
const SEAT: Record<string, [number, number, Bus]> = {
  bell: [0.3, 0.55, 'mach'],
  church: [0.42, 0.6, 'mach'],
  vibes: [0.27, 0.6, 'mach'],
  celesta: [0.26, 0.6, 'mach'],
  light: [0.3, 0.85, 'mach'],
  low: [0.34, 0.12, 'mach'],
  bar: [0.2, 0.25, 'mach'],
  anvil: [0.11, 0.5, 'mach'],
  pluck: [0.32, 0.35, 'mach'],
  vglass: [0.22, 0.7, 'mach'],
  rain: [0.15, 0.6, 'mach'],
  vchoir: [0.22, 0.8, 'mach'],
  breath: [0.14, 0.4, 'mach'],
  thump: [0.32, 0.12, 'mach'],
  wood: [0.18, 0.3, 'mach'],
  mtick: [0.11, 0.3, 'mach'],
  warm: [0.105, 0.4, 'mus'],
  strings: [0.2, 0.6, 'mus'],
  choir: [0.13, 0.75, 'mus'],
  aah: [0.12, 0.8, 'mus'],
  reed: [0.09, 0.5, 'mus'],
  glass: [0.075, 0.8, 'mus'],
  flute: [0.5, 0.65, 'mus'],
  cello: [0.42, 0.6, 'mus'],
  harp: [0.28, 0.5, 'mus'],
  pizz: [0.36, 0.3, 'mus'],
  piano: [0.34, 0.5, 'mus'],
  bass: [0.27, 0.06, 'mus'],
  frame: [0.38, 0.3, 'mus'],
  boom: [0.5, 0.4, 'mus'],
  shaker: [0.17, 0.3, 'mus'],
  brush: [0.16, 0.4, 'mus'],
  tick: [0.12, 0.35, 'mus'],
  shine: [0.13, 0.6, 'mus'],
  swell: [0.1, 0.4, 'mus'],
  glassting: [0.15, 0.8, 'mus'],
  mbell: [0.24, 0.6, 'mus'],
  ui: [0.3, 0.12, 'ui'],
  uisoft: [0.12, 0.2, 'ui'],
  uinote: [0.16, 0.45, 'ui'],
  amb: [0.3, 0.05, 'amb'],
  birds: [0.045, 0.5, 'amb'],
};
const BELLS = ['bell', 'church', 'vibes', 'celesta', 'light'],
  MILLS = ['pluck', 'pluck', 'vibes', 'piano', 'light'],
  LEADS = ['flute', 'reed', 'glass', 'cello', 'flute'];
/** players who hold notes, and where in the chord each of them sits */
const HELD: Record<string, number[]> = {
  warm: [50, 57, 62, 66],
  reed: [50, 57, 62, 69],
  glass: [74, 81, 85],
  choir: [57, 62, 66, 69],
  strings: [57, 62, 69, 74, 78],
  aah: [62, 66, 69, 74],
};
type Part =
  | 'warm'
  | 'reed'
  | 'glass'
  | 'choir'
  | 'strings'
  | 'aah'
  | 'bass'
  | 'harp'
  | 'lead'
  | 'perc'
  | 'tick'
  | 's0'
  | 's1'
  | 's2'
  | 's3';
const PARTS: Part[] = [
  'warm',
  'reed',
  'glass',
  'choir',
  'strings',
  'aah',
  'bass',
  'harp',
  'lead',
  'perc',
  'tick',
  's0',
  's1',
  's2',
  's3',
];
const AIR: Record<string, [string, number][]> = {
  meadow: [
    ['wind', 0.44],
    ['brook', 0.3],
  ],
  highlands: [['moor', 0.34]],
  sea: [
    ['surf', 0.46],
    ['wind', 0.1],
  ],
  snow: [
    ['still', 0.5],
    ['wind', 0.16],
  ],
  void: [],
};
/** how well the Manual can be heard: it is a recording that gets newer */
const PHONO: Record<string, [number, number, number, number]> = {
  meadow: [300, 3300, 0.16, 0.05],
  highlands: [210, 4800, 0.09, 0.07],
  sea: [140, 7500, 0.045, 0.09],
  snow: [95, 11000, 0.018, 0.14],
  void: [60, 17000, 0, 0.2],
};

interface Loaded {
  buf: AudioBuffer;
  midi: number;
  loop: boolean;
}
interface Hit {
  pan?: number;
  len?: number;
  atk?: number;
  rel?: number;
  as?: string;
  rate?: number;
  vib?: number;
  wet?: number;
}
interface Line {
  src: AudioBufferSourceNode;
  g: GainNode;
  midi: number;
}

export function make(S: Settings, off?: BaseAudioContext): Sound {
  return new Orchestra(S, off);
}

export class Orchestra implements Sound {
  ctx: BaseAudioContext;
  live: boolean;
  private top = 20000;
  ready = false;
  S: Settings;
  private T = 0;
  private tones = new Map<string, Loaded[]>();
  private asked = new Set<string>();
  private line: string[] = [];
  private worker: Worker | null = null;
  private out: GainNode;
  private rev: GainNode;
  private rooms: { c: ConvolverNode; g: GainNode }[] = [];
  private roomOn = 0;
  private room = '';
  private bus: Record<Bus, { dry: GainNode; wet: GainNode; lp: BiquadFilterNode }> = {} as any;
  private seat = new Map<string, { dry: GainNode; wet: GainNode }>();
  private knobs = new WeakMap<AudioParam, number>();
  private P: Record<Part, number> = {} as any;
  private held: Record<string, (Line | null)[]> = {};
  private hg: Record<string, GainNode> = {};
  private airs = new Map<string, { g: GainNode }>();
  private anchor = 0;
  private clock = 0;
  private speed = 1;
  private next = 0;
  private mood: Mood | null = null;
  private home = 0;
  private density = 0;
  private people = new WeakMap<object, { j: number; n: number }>();
  private pages = new WeakMap<object, number>();
  private pageN = 0;
  private vin: BiquadFilterNode;
  private vlp: BiquadFilterNode;
  private vgain: GainNode;
  private vwet: GainNode;
  private crack: GainNode;
  private lines = new Map<string, Promise<AudioBuffer | null>>();
  private said = new Map<string, AudioBuffer>();
  private talk: string | null = null;
  private talkTill = -1;
  private mouth: { stop: () => void } | null = null;
  private duck = 1;
  private late = false;
  private fin = -1;
  private finAt = 0;
  private tutti = 0;
  private drained = 0;
  private open = 1;
  private windG: GainNode | null = null;
  private birdAt = 3;
  private knock = 0;
  private rush = 0;

  constructor(S: Settings, off?: BaseAudioContext) {
    this.S = S;
    this.live = !off;
    const c = (this.ctx = off || new (window.AudioContext || (window as any).webkitAudioContext)({ latencyHint: 'interactive' }));
    this.top = c.sampleRate * 0.49;
    const G = (v = 1, to?: AudioNode) => {
      const g = c.createGain();
      g.gain.value = v;
      if (to) g.connect(to);
      return g;
    };
    const lim = c.createDynamicsCompressor();
    lim.threshold.value = -9;
    lim.knee.value = 9;
    lim.ratio.value = 9;
    lim.attack.value = 0.004;
    lim.release.value = 0.2;
    const last = c.createWaveShaper(),
      lc = new Float32Array(2049);
    for (let i = 0; i < 2049; i++) {
      const x = (i / 1024 - 1) * 1.4,
        a = Math.abs(x);
      lc[i] = Math.sign(x) * (a < 0.75 ? a : 0.75 + 0.22 * Math.tanh((a - 0.75) / 0.22));
    }
    last.curve = lc;
    const lg = G(1 / 1.4, last);
    lim.connect(lg);
    last.connect(c.destination);
    const air = c.createBiquadFilter(),
      sub = c.createBiquadFilter();
    air.type = 'highshelf';
    air.frequency.value = 3200;
    air.gain.value = 4.5;
    sub.type = 'highpass';
    sub.frequency.value = 34;
    sub.connect(air);
    air.connect(lim);
    this.out = G(0.8, sub);
    this.rev = G(1);
    for (let i = 0; i < 2; i++) {
      const cv = c.createConvolver();
      cv.normalize = false;
      const g = G(0, this.out);
      this.rev.connect(cv);
      cv.connect(g);
      this.rooms.push({ c: cv, g });
    }
    for (const b of ['mach', 'mus', 'ui', 'amb'] as Bus[]) {
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = Math.min(20000, this.top);
      lp.Q.value = 0.3;
      lp.connect(this.out);
      this.bus[b] = { lp, dry: G(0, lp), wet: G(0, this.rev) };
    }
    for (const p of PARTS) this.P[p] = 0;
    for (const h in HELD) {
      this.hg[h] = G(0, this.at(h).dry);
      this.hg[h].connect(this.at(h).wet);
      this.held[h] = HELD[h].map(() => null);
    }
    /* the horn of the phonograph */
    this.vin = c.createBiquadFilter();
    this.vin.type = 'highpass';
    this.vin.frequency.value = 300;
    this.vlp = c.createBiquadFilter();
    this.vlp.type = 'lowpass';
    this.vlp.frequency.value = 3300;
    this.vlp.Q.value = 0.9;
    const sh = c.createWaveShaper(),
      cv = new Float32Array(1025);
    for (let i = 0; i < 1025; i++) {
      const x = i / 512 - 1;
      cv[i] = Math.tanh(x * 1.5) / Math.tanh(1.5);
    }
    sh.curve = cv;
    this.vgain = G(1, this.out);
    this.vwet = G(0.05, this.rev);
    this.vin.connect(this.vlp);
    this.vlp.connect(sh);
    sh.connect(this.vgain);
    sh.connect(this.vwet);
    this.crack = G(0, this.vgain);
    this.levels(S.music, S.sound, S.voice);
    this.need([this.hall('meadow'), ...'warm harp bell bass low bar breath'.split(' ')], true);
    this.need(
      'click paper latch wood thump knock leaf pop whoosh wind brook bird anvil pluck flute strings tick tock rumble shine swell celesta'.split(
        ' ',
      ),
    );
    this.crackle();
  }
  now() {
    return this.live ? (this.ctx as AudioContext).currentTime : this.T;
  }
  private get awake() {
    return !this.live || this.ctx.state === 'running';
  }
  unlock() {
    if (!this.live) {
      this.ready = true;
      return;
    }
    const c = this.ctx as AudioContext,
      wake = () => {
        if (c.state === 'running' || document.hidden) return;
        /* the answer may be "not yet" */
        c.resume()
          .then(() => (this.ready = true))
          .catch(() => {});
      };
    wake();
    if (!this.late) {
      this.late = true;
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) void c.suspend();
        else wake();
      });
      /* a phone call takes the sound away, and only a finger that is being lifted may ask for it back. One that is put down may not */
      for (const k of ['pointerup', 'touchend', 'keydown']) addEventListener(k, wake, true);
    }
  }
  levels(m: number, s: number, v: number) {
    const f = (x: number) => x * x * 1.4;
    this.lv = { mus: f(m), mach: f(s), ui: f(s), amb: f(s) };
    this.vlv = v * v * 0.95;
  }
  private lv: Record<Bus, number> = { mus: 1, mach: 1, ui: 1, amb: 1 };
  private vlv = 1;

  /* ------------------------------------------------------------------------ fetching instruments */

  /** make sure these are being made */
  need(names: string[], first = false) {
    const add: string[] = [];
    for (const n of names) {
      const L = n.includes(':') ? [n] : list(n);
      for (const id of L)
        if (!this.asked.has(id)) {
          this.asked.add(id);
          add.push(id);
        }
    }
    if (first) this.line.unshift(...add);
    else this.line.push(...add);
    this.pump();
  }
  private pumping = false;
  private pump() {
    if (this.pumping || !this.line.length) return;
    this.pumping = true;
    if (!this.live) {
      while (this.line.length) {
        const id = this.line.shift()!;
        this.keep(id, build(id));
      }
      this.pumping = false;
      return;
    }
    const slow = () => {
      const id = this.line.shift();
      if (id) {
        this.keep(id, build(id));
        setTimeout(slow, 30);
      } else this.pumping = false;
    };
    if (!this.worker) {
      try {
        this.worker = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
        this.worker.onmessage = (e) => {
          const { id, t } = e.data;
          if (t) this.keep(id, t);
          const n = this.line.shift();
          if (n) this.worker!.postMessage(n);
          else this.pumping = false;
        };
        this.worker.onerror = (e) => {
          e.preventDefault();
          this.worker = null;
          slow();
        };
      } catch {
        slow();
        return;
      }
    }
    this.worker.postMessage(this.line.shift()!);
  }
  private keep(id: string, t: Tone) {
    const b = this.ctx.createBuffer(t.ch.length, t.ch[0].length, t.sr);
    t.ch.forEach((c, i) => b.copyToChannel(c as any, i));
    const [name, s] = id.split(':');
    if (name === 'room') {
      this.tones.set(id, [{ buf: b, midi: 0, loop: false }]);
      if (id === this.hall(this.room)) this.enterRoom(this.room, true);
      return;
    }
    const L = this.tones.get(name) || [];
    L.push({
      buf: b,
      midi: ['low', 'frame', 'boom', 'bird'].includes(name) ? (name === 'bird' ? +s : 38) : t.midi,
      loop: !!t.loop,
    });
    this.tones.set(name, L);
  }
  private pickTone(name: string, m: number) {
    const L = this.tones.get(name);
    if (!L) return null;
    let b = L[0];
    for (const t of L) if (Math.abs(t.midi - m) < Math.abs(b.midi - m)) b = t;
    return b;
  }

  /* ------------------------------------------------------------------------ playing a note */

  private at(name: string) {
    let s = this.seat.get(name);
    if (!s) {
      const [g, w, b] = SEAT[name] || SEAT.ui,
        c = this.ctx,
        dry = c.createGain(),
        wet = c.createGain();
      dry.gain.value = g;
      wet.gain.value = g * w;
      dry.connect(this.bus[b].dry);
      wet.connect(this.bus[b].wet);
      this.seat.set(name, (s = { dry, wet }));
    }
    return s;
  }
  /** one note. Samples that loop are held for `len`; the others ring. */
  hit(name: string, m: number, when: number, v = 1, o: Hit = {}): Line | null {
    if (v < 0.004 || !this.awake) return null;
    let t = this.pickTone(name, m);
    if (!t) {
      if (!this.asked.has(list(name)[0])) this.need([name]);
      if (this.live || !(t = this.pickTone(name, m))) return null;
    }
    const c = this.ctx,
      src = c.createBufferSource(),
      g = c.createGain(),
      s = this.at(o.as || (SEAT[name] ? name : 'ui')),
      rate = (o.rate ?? 1) * (m && t.midi && name !== 'bird' ? 2 ** ((m - t.midi) / 12) : 1);
    when = Math.max(when, this.now() + 0.001);
    src.buffer = t.buf;
    src.playbackRate.value = rate;
    const len = o.len ?? (t.loop ? 1 : t.buf.duration / rate),
      rel = o.rel ?? (t.loop ? 0.5 : 0.08);
    g.gain.value = 0;
    if (t.loop) {
      src.loop = true;
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(v, when + (o.atk ?? 0.06));
      src.start(when, Math.random() * t.buf.duration);
      if (len < 1e5) {
        g.gain.setTargetAtTime(0, when + Math.max(len, o.atk ?? 0.06), rel / 3);
        src.stop(when + len + rel * 2.2);
      }
    } else {
      g.gain.setValueAtTime(v, when);
      src.start(when);
      if (o.len != null) {
        g.gain.setTargetAtTime(0, when + len, rel / 3);
        src.stop(when + len + rel * 2.2);
      }
    }
    if (o.vib) {
      const l = c.createOscillator(),
        a = c.createGain();
      l.frequency.value = 4.9 + Math.random() * 0.5;
      a.gain.setValueAtTime(0, when);
      a.gain.linearRampToValueAtTime(o.vib * rate, when + 0.5);
      l.connect(a);
      a.connect(src.playbackRate);
      l.start(when);
      l.stop(when + len + rel * 2.2);
    }
    src.connect(g);
    let end: AudioNode = g;
    if (o.pan) {
      const p = c.createStereoPanner();
      p.pan.value = clamp(o.pan, -1, 1);
      g.connect(p);
      end = p;
    }
    end.connect(s.dry);
    end.connect(s.wet);
    src.onended = () => {
      end.disconnect();
      g.disconnect();
    };
    return { src, g, midi: m };
  }
  private knob(p: AudioParam, v: number, tau = 0.12) {
    const was = this.knobs.get(p);
    if (was != null && Math.abs(was - v) <= Math.max(0.002, Math.abs(was) * 0.012)) return;
    this.knobs.set(p, v);
    p.setTargetAtTime(v, this.now(), tau);
  }
  private when(t: number) {
    return Math.max(this.now() + 0.002, this.anchor + (t - this.clock) / this.speed + 0.03);
  }

  /* ------------------------------------------------------------------------ what the factory does */

  hear(events: SimEvent[], v: PlotView, near: number, pan: number, _clock: number) {
    if (!this.awake || !this.mood) return;
    const fast = this.speed > 1.5;
    for (const e of events) {
      if (e.k === 'eat') continue;
      if (e.k === 'drop') {
        if (!fast || Math.random() < 0.5) this.bell(e, v, near * (fast ? 0.5 : 1), pan);
        continue;
      }
      const own = near > 0.95;
      if (!own && (e.k === 'strike' || !['drill', 'mill', 'bench', 'source', 'furnace'].includes(e.ent.type))) continue;
      if (fast && Math.random() > 0.35) continue;
      if (e.k === 'soon') this.stroke(e.ent as any, e.t, v, near * (fast ? 0.4 : 1) * (own ? 1 : 0.55) * (e.deep ? 0.6 : 1), pan);
      else if ((e.ent as any).self) {
        const i = stepAt(e.t);
        this.hit('celesta', tune(this.home, i) + 12, this.when(e.t), 0.16 * near, { pan: 0.2 });
      }
    }
  }
  private who(ent: any, v: PlotView) {
    const key = ent.rt || ent;
    let q = this.people.get(key);
    if (!q) {
      let j = 0;
      for (const e of v.plot.ents) {
        if (e === ent || e.id === ent.id) break;
        if (e.type === ent.type) j++;
      }
      this.people.set(key, (q = { j, n: 0 }));
    }
    return q;
  }
  private bell(e: Extract<SimEvent, { k: 'drop' }>, v: PlotView, near: number, pan: number) {
    const when = this.when(e.land),
      i = stepAt(e.land),
      c = chordAt(this.home, i),
      ent = e.ent as any;
    if (e.extra) {
      this.hit('tock', 0, when, 0.35 * near, { as: 'mtick', pan });
      return;
    }
    const all = v.plot.ents.filter((q) => q.type === 'bell').sort((a, b) => a.rate! - b.rate!),
      n = all.length,
      j = Math.max(
        0,
        all.findIndex((q) => q.id === ent.id),
      );
    /* one page has something from each world on it, and each of them brings its own tune */
    const s =
      this.mood!.level === 'everything' && near > 0.9 ? (e.item === 'escape' ? 0 : e.item === 'bellows' ? 1 : 2) : this.home;
    let m = tune(s, i);
    if (n > 1) {
      if (j === 0) m -= 12;
      else if (j < n - 1) m = under(m, c.core, 1);
    }
    let pg = this.pages.get(v);
    if (pg == null) this.pages.set(v, (pg = this.pageN++));
    if (near < 0.9) m += [0, 12, -12][pg % 3];
    const vel = (i % SLOT === 0 ? 1 : 0.8) * (n > 2 ? 0.8 : 1) * near,
      name = ent.free || this.fin >= 0 ? 'light' : BELLS[this.home];
    this.hit(name, m, when, vel, { pan: clamp(pan + (n > 1 ? (j / (n - 1) - 0.5) * 0.5 : 0), -1, 1) });
  }
  private stroke(ent: any, t: number, v: PlotView, near: number, pan: number) {
    const type = ent.type as MachineType,
      when = this.when(t),
      i = stepAt(t),
      c = chordAt(this.home, i),
      q = this.who(ent, v);
    q.n++;
    this.density += 1;
    const k = near / Math.sqrt(1 + this.density / 7),
      p = clamp(pan + (near > 0.4 ? ((ent.x ?? 10) / Math.max(12, v.plot.w) - 0.5) * 0.9 : 0), -1, 1);
    if (this.fin >= 0) return;
    switch (type) {
      case 'drill':
        this.hit('low', tone([c.bass], 33), when, 0.75 * k, { pan: p * 0.4 });
        this.hit('tock', 0, when, 0.3 * k, { as: 'mtick', pan: p });
        break;
      case 'furnace':
        this.hit('bar', tone(c.core, 45, (q.j + (q.n & 1)) % 3), when, 0.8 * k, { pan: p });
        this.hit('breath', 0, when - 0.1, 0.5 * k, { pan: p, rate: 0.9 + 0.1 * (q.j % 3) });
        break;
      case 'press':
        this.hit('thump', 0, when, 0.65 * k, { pan: p });
        this.hit('anvil', tone(c.core, 69, q.j % 3), when, 0.9 * k, { pan: p });
        break;
      case 'mill':
        this.hit(MILLS[this.home], tone(c.pcs, 62, (q.j + q.n) % 4), when, (MILLS[this.home] === 'pluck' ? 0.75 : 0.35) * k, {
          pan: p,
          as: 'pluck',
        });
        break;
      case 'lathe':
        this.hit('celesta', tone(c.core, 86, (q.j + q.n) % 3), when, 0.2 * k, { pan: p });
        this.hit('shaker', 0, when, 0.8 * k, { as: 'mtick', pan: p });
        break;
      case 'crucible':
        this.hit('glass', tone(c.core, 74, (q.j + q.n) % 3), when - 0.12, 0.7 * k, {
          pan: p,
          as: 'vglass',
          atk: 0.35,
          len: 1.1,
          rel: 1.4,
        });
        break;
      case 'tumbler':
        this.hit('rain', 0, when, 0.9 * k, { pan: p });
        break;
      case 'bench':
        for (let a = 0; a < 5; a++)
          this.hit('harp', tone(c.core, 57, a), when + a * 0.042, 0.62 * k * (1 - a * 0.06), {
            pan: p + (a - 2) * 0.08,
            as: 'pluck',
          });
        this.hit('wood', 0, when, 0.7 * k, { pan: p });
        this.hit('bar', tone([c.bass], 45), when, 0.6 * k, { pan: p });
        break;
      case 'loom':
        for (let a = 0; a < 4; a++)
          this.hit('choir', tone(c.core, 57, a), when - 0.2 + a * 0.05, 0.55 * k, {
            pan: p + (a - 1.5) * 0.12,
            as: 'vchoir',
            atk: 0.3,
            len: 1.1,
            rel: 1.7,
          });
        for (let a = 0; a < 3; a++)
          this.hit('celesta', tone(c.core, 81, (a + q.n) % 4), when + a * 0.0625, 0.26 * k, { pan: p + a * 0.1 });
        this.hit('low', tone([c.bass], 33), when, 0.5 * k, { pan: p * 0.4 });
        break;
      case 'source':
        this.hit('choir', tone(c.core, 62, (q.j + q.n) % 3), when - 0.08, 0.3 * k, {
          pan: p,
          as: 'vchoir',
          atk: 0.16,
          len: 0.3,
          rel: 0.9,
        });
        break;
    }
  }

  /* ------------------------------------------------------------------------ everybody else */

  private beat(n: number, when: number) {
    const i = ((n % STEPS) + STEPS) % STEPS,
      k = i % SLOT,
      bar = (i / SLOT) | 0,
      c = chordAt(this.home, i),
      P = this.P,
      r = Math.random,
      h = () => (r() - 0.5) * 0.012;
    if (k === 0) this.change(c, bar, when);
    if (P.bass > 0.03) {
      if (k === 0) this.hit('bass', tone([c.bass], 33), when, 0.95 * P.bass, { len: 2.75, rel: 0.4 });
      else if (k === 4 && P.bass > 0.45)
        this.hit('bass', tone([c.bass], 33) + (bar % 2 ? 12 : 7 * +c.core.includes((c.bass + 7) % 12)), when, 0.5 * P.bass, {
          len: 0.7,
          rel: 0.3,
        });
      if (this.home === 0 && P.perc > 0.2 && (k === 0 || k === 3)) this.hit('pizz', tone([c.bass], 45), when, 0.5 * P.perc, {});
    }
    if (P.harp > 0.03) {
      const a = [0, 2, 4, 5, 3, 1][k] + (bar % 2),
        m = tone(c.pcs, 57, a);
      this.hit('harp', m, when + h(), P.harp * (k === 0 ? 0.95 : 0.55 + 0.2 * r()), { pan: (a - 3) * 0.17 });
      if (this.rush > 0.05) this.hit('harp', tone(c.pcs, 69, a), when + 0.25, this.rush * 0.7, { pan: (3 - a) * 0.17 });
    }
    if (P.tick > 0.02)
      this.hit(i % 2 ? 'tock' : 'tick', 0, when, P.tick * (k === 0 ? 1 : 0.7), { as: 'tick', pan: i % 2 ? 0.12 : -0.12 });
    if (P.perc > 0.04) {
      const q = P.perc;
      if (this.home <= 1 || this.tutti || this.fin > 5) {
        if (k === 0) this.hit('frame', 38, when, 0.9 * q);
        if (k === 3) this.hit('frame', 43, when, 0.42 * q, { pan: 0.15 });
        if (k === 5 && bar % 2) this.hit('frame', 45, when, 0.3 * q, { pan: 0.2 });
        if (k % 3) this.hit('shaker', 0, when + h(), (k % 3 === 2 ? 0.8 : 0.5) * q, { pan: -0.3 });
      } else if (this.home === 2) {
        if (k === 0 || k === 3) this.hit('brush', 0, when - 0.04, (k ? 0.6 : 1) * q, { pan: k ? 0.3 : -0.3 });
        if (k === 0) this.hit('low', 38, when, 0.35 * q);
      } else if (k === 0 || (k === 1 && bar % 2 === 0)) this.hit('low', k ? 40 : 38, when, (k ? 0.3 : 0.5) * q);
    }
    this.strand(0, i, when, P.s0);
    this.strand(1, i, when, P.s1);
    this.strand(2, i, when, P.s2);
    this.strand(3, i, when, P.s3);
    if (P.lead > 0.04) this.lead(LEADS[this.home], this.home, i, when, P.lead);
  }
  /** a tune, sung: repeated notes are joined, and it breathes at the end of a bar */
  private lead(name: string, s: number, i: number, when: number, v: number, up = 0) {
    const m = tune(s, i);
    if (i % SLOT && tune(s, i - 1) === m) return;
    let n = 1;
    while (n < SLOT && (i + n) % SLOT && tune(s, i + n) === m) n++;
    const low = name === 'cello' || (name === 'reed' && up === 0) ? -12 : 0;
    this.hit(name, m + low + up, when + 0.004, v * (i % SLOT === 0 ? 1 : 0.86) * ({ glass: 1.6, reed: 1.5 }[name] || 1), {
      atk: name === 'cello' ? 0.12 : 0.07,
      len: n * STEP + ((i + n) % 24 ? 0.04 : -0.12),
      rel: 0.34,
      vib: name === 'reed' ? 0 : 0.0045,
      pan: 0.1,
      as: name === 'glass' || name === 'reed' ? 'flute' : name,
    });
  }
  private strand(s: number, i: number, when: number, v: number) {
    if (v < 0.04) return;
    const m = tune(s, i),
      k = i % SLOT,
      a = k === 0 ? 1 : k % 2 ? 0.62 : 0.8;
    if (s === 0) {
      this.hit('bell', m + 12, when, v * a * 0.8, { as: 'mbell', pan: -0.25 });
      if (k % 2 === 0) this.hit('pizz', m - 12, when, v * 0.6, { pan: -0.15 });
    } else if (s === 1) this.lead('reed', 1, i, when, v * 0.9);
    else if (s === 2) {
      this.hit('harp', m, when, v * a * 0.9, { pan: 0.35 });
      if (k % 2 === 0) this.hit('vibes', m + 12, when, v * a * 0.35, { as: 'mbell', pan: 0.4 });
    } else {
      this.hit('piano', m, when, v * a, { pan: -0.05 });
      if (k === 0) this.hit('celesta', m + 12, when, v * 0.5, { as: 'mbell', pan: 0.1 });
    }
  }
  /** a new chord: everybody who is holding a note finds the nearest one in it */
  private change(c: Chord, bar: number, when: number) {
    for (const h in HELD) {
      const on = this.P[h as Part] > 0.015,
        V = this.held[h];
      if (!on) {
        V.forEach((l, j) => {
          if (l) {
            this.letGo(l, when, 1);
            V[j] = null;
          }
        });
        continue;
      }
      if (!this.tones.has(h)) {
        this.need([h]);
        continue;
      }
      const seats = HELD[h],
        notes = voicing(c.pcs, seats);
      if (h === 'warm') notes[0] = tone([c.bass], 45);
      notes.forEach((m, j) => {
        const l = V[j];
        if (l && l.midi === m) return;
        if (l) this.letGo(l, when, 1.5);
        const seat = this.hit(h, m, when - 0.05, 1, {
          atk: h === 'strings' ? 0.7 : 1.1,
          len: 1e6,
          pan: (j / (notes.length - 1) - 0.5) * 0.7,
          as: 'null',
        });
        V[j] = seat && this.reseat(seat, h, (j / (notes.length - 1) - 0.5) * 0.7);
      });
      if (h === 'reed') {
        /* in, out */
        const g = this.hg[h].gain,
          v = this.P.reed;
        g.setTargetAtTime(v * (bar % 2 ? 0.95 : 1), when, 0.5);
        g.setTargetAtTime(v * (bar % 2 ? 0.2 : 0.8), when + (bar % 2 ? 0.9 : 2), 0.8);
        this.knobs.set(g, -1);
      }
    }
  }
  private reseat(l: Line, h: string, pan: number): Line {
    l.g.disconnect();
    const p = this.ctx.createStereoPanner();
    p.pan.value = pan;
    l.g.connect(p);
    p.connect(this.hg[h]);
    l.src.onended = () => {
      p.disconnect();
    };
    return l;
  }
  private letGo(l: Line, when: number, rel: number) {
    const t = Math.max(when, this.now());
    l.g.gain.cancelScheduledValues(t);
    l.g.gain.setTargetAtTime(0, t, rel / 3);
    l.src.stop(t + rel * 2.4);
  }

  frame(dt: number, m: Mood) {
    if (!this.live) this.T += dt;
    this.mood = m;
    this.home = Math.max(0, HOMES.indexOf(m.world));
    if (!this.awake) return;
    const t = this.now();
    /* the picture's clock and the sound card's are not the same clock; lean gently from one towards the other */
    this.anchor += dt;
    const e = t - this.anchor;
    if (Math.abs(e) > 0.12) this.anchor = t;
    else this.anchor += e * 0.05;
    if (Math.abs(m.clock - this.clock) > 1.5) this.next = Math.ceil(m.clock / STEP);
    this.clock = m.clock;
    this.speed = Math.max(0.2, m.speed);
    this.density *= Math.exp(-dt);
    if (this.room !== m.world) this.enterRoom(m.world);
    this.targets(dt, m);
    /* when the clock is wound on, the music is not: it keeps its own pace, and skims */
    const skim = this.speed > 1.3 ? Math.max(2, Math.round(this.speed)) : 1;
    for (let g = 0; this.next * STEP < m.clock + 0.16 * this.speed && g < 40; g++, this.next++)
      if (this.next % skim === 0) this.beat(this.next, this.when(this.next * STEP));
    /* birds, once there is something for them to sit in */
    if (m.world === 'meadow' && (this.birdAt -= dt) < 0) {
      this.birdAt = 0.5 + (Math.random() * 5) / (0.25 + m.life);
      if (Math.random() < 0.15 + m.life)
        this.hit('bird', Math.floor(Math.random() * 8), t, (0.3 + 0.7 * Math.random()) * (1 - 0.6 * smooth(90, 170, m.dist)), {
          as: 'birds',
          pan: Math.random() * 1.8 - 0.9,
          rate: 0.85 + Math.random() * 0.3,
        });
    }
    if (this.fin === 7 && t + 0.05 > this.knock) {
      /* a roll, that does not know how long it has */
      const u = Math.min(1, (t - this.finAt) / 9);
      this.hit('low', 38 + (u > 0.6 ? 2 : 0), this.knock + 0.05, 0.1 + 0.5 * u * u, { pan: Math.sin(this.knock * 9) * 0.3 });
      this.knock += 0.25 - 0.13 * u;
    }
    if (this.fin >= 0 && this.fin < 7 && t > this.finAt + 3 && t > this.knock) {
      this.knock = t + (this.fin > 1 ? 1.5 : 3);
      if (this.fin < 6) {
        this.hit('low', 33, t, 0.6, {});
        this.hit('low', 31, t + 0.26, 0.35, {});
      }
    }
  }
  private targets(dt: number, m: Mood) {
    const page = !!m.level,
      g = m.glory,
      h = m.health,
      c = m.closing,
      k = this.home,
      far = smooth(120, 175, m.dist),
      Q: Record<Part, number> = {
        warm: 0,
        reed: 0,
        glass: 0,
        choir: 0,
        strings: 0,
        aah: 0,
        bass: 0,
        harp: 0,
        lead: 0,
        perc: 0,
        tick: 0,
        s0: 0,
        s1: 0,
        s2: 0,
        s3: 0,
      };
    const body = page ? 0.62 + 0.28 * h : 0.6 + 0.3 * m.life;
    Q.warm = body * (k === 3 ? 0.8 : k === 4 ? 0.55 : 1);
    Q.reed = k === 1 ? body * 0.85 : 0;
    Q.glass = k === 2 ? body * 0.8 : k === 4 ? 0.5 : 0;
    Q.choir = k === 3 ? body * 0.8 : k === 4 ? 0.35 + 0.35 * c : 0;
    if (page) {
      Q.bass = 0.7 * smooth(0.2, 0.75, h) + 0.3 * g;
      Q.harp = 0.16 + 0.32 * smooth(0.3, 1, c) + 0.3 * g;
      Q.strings = 0.12 * c + 0.88 * g;
      Q.lead = k === 4 ? 0 : 0.95 * g;
      Q.perc = 0.28 * smooth(0.5, 1, c) + 0.72 * g;
    } else {
      Q.bass = 0.3 + 0.3 * m.life;
      Q.harp = 0.3 + 0.35 * m.life;
      Q.strings = 0.35 * m.life * m.life;
      Q.perc = 0.3 * m.life;
    }
    if (m.title) {
      Q.harp = 0.55;
      Q.bass = 0.5;
      Q.lead = m.life > 0.9 ? 0.5 : 0.25;
      Q.strings = 0.4;
    }
    Q.tick = m.ticks && k !== 4 ? (page ? 0.75 : 0.35) : 0;
    if (this.tutti > 0) {
      this.tutti -= dt;
      const a = Math.min(1, this.tutti / 6);
      Object.assign(Q, {
        warm: 0.7,
        strings: 0.8 * a,
        bass: 0.85 * a,
        harp: 0.3,
        perc: 0.7 * a,
        lead: 0.75 * a,
        s0: 0.55 * a,
        s1: 0.6 * a,
        s2: 0.5 * a,
        s3: 0.6 * a,
        choir: 0.5 * a,
        tick: 0.3,
      });
    }
    if (this.fin >= 0) {
      const f = this.fin;
      for (const p of PARTS) Q[p] = 0;
      if (f >= 1) {
        Q.choir = 0.5;
        Q.warm = 0.3;
      }
      if (f >= 2) {
        Q.s0 = 0.75;
        Q.perc = 0.35;
      }
      if (f >= 3) {
        Q.s1 = 0.8;
        Q.reed = 0.35;
      }
      if (f >= 4) {
        Q.s2 = 0.75;
        Q.glass = 0.5;
      }
      if (f >= 5) {
        Q.s3 = 0.9;
        Q.bass = 0.7;
        Q.choir = 0.7;
      }
      if (f >= 6) {
        Q.strings = 0.85;
        Q.lead = 0.65;
        Q.perc = 0.75;
        Q.bass = 0.9;
      }
      if (f >= 7) {
        Q.strings = 1;
        Q.aah = 0.9;
        Q.harp = 1;
        Q.perc = 1;
      }
      if (f >= 8) for (const p of PARTS) Q[p] = 0;
    }
    const dead = this.drained > 0 ? 0 : 1;
    for (const p of PARTS) {
      const to = Q[p] * dead,
        v = this.P[p];
      this.P[p] =
        v + (to - v) * Math.min(1, dt * (this.fin >= 8 ? 14 : this.fin === 0 ? 1.8 : this.drained ? 0.9 : to > v ? 0.8 : 1.1));
    }
    if (this.drained > 0) this.drained = Math.max(0, this.drained - dt);
    this.rush += ((this.fin === 7 ? 1 : 0) - this.rush) * Math.min(1, dt * 0.8);
    for (const h2 in HELD) if (h2 !== 'reed' || this.P.reed < 0.02) this.knob(this.hg[h2].gain, this.P[h2 as Part], 0.25);
    /* make room for whoever is speaking */
    const talking = this.now() < this.talkTill;
    this.duck += ((talking ? 0.5 : 1) - this.duck) * Math.min(1, dt * (talking ? 6 : 1.6));
    this.open += ((this.drained > 0 ? 0.05 : 1) - this.open) * Math.min(1, dt * 0.9);
    const cut = Math.min(this.top, 400 + 19000 * this.open ** 2 * (1 - 0.86 * far));
    const L = this.lv;
    this.knob(this.bus.mus.dry.gain, L.mus * this.duck);
    this.knob(this.bus.mus.wet.gain, L.mus * this.duck);
    this.knob(this.bus.mach.dry.gain, L.mach * (0.25 + 0.75 * this.duck) * (1 - 0.45 * far));
    this.knob(this.bus.mach.wet.gain, L.mach * (0.25 + 0.75 * this.duck));
    this.knob(this.bus.ui.dry.gain, L.ui);
    this.knob(this.bus.ui.wet.gain, L.ui);
    this.knob(this.bus.amb.dry.gain, L.amb * this.duck);
    this.knob(this.bus.amb.wet.gain, L.amb * this.duck);
    this.knob(this.bus.mus.lp.frequency, cut, 0.3);
    this.knob(this.bus.mach.lp.frequency, cut, 0.3);
    this.knob(this.vgain.gain, this.vlv * 1.15);
    const ph = PHONO[this.fin > 0 || this.after ? 'void' : m.world] || PHONO.meadow;
    this.knob(this.vin.frequency, ph[0], 0.5);
    this.knob(this.vlp.frequency, Math.min(this.top, ph[1]), 0.5);
    this.knob(this.crack.gain, talking ? ph[2] : 0, talking ? 0.05 : 0.3);
    this.knob(this.vwet.gain, this.vlv * ph[3], 0.5);
    /* weather */
    const near = 1 - 0.75 * smooth(60, 170, m.dist),
      W = this.fin >= 0 ? (this.fin === 4 ? { surf: 0.5 } : {}) : Object.fromEntries(AIR[m.world] || []);
    for (const [n, a] of Object.entries(W))
      if (a && !this.airs.has(n)) {
        if (!this.tones.has(n)) {
          this.need([n]);
          continue;
        }
        const c2 = this.ctx,
          s = c2.createBufferSource(),
          g2 = c2.createGain();
        g2.gain.value = 0;
        s.buffer = this.tones.get(n)![0].buf;
        s.loop = true;
        s.connect(g2);
        g2.connect(this.at('amb').dry);
        g2.connect(this.at('amb').wet);
        s.start(this.now(), Math.random() * 5);
        this.airs.set(n, { g: g2 });
      }
    for (const [n, a] of this.airs) this.knob(a.g.gain, ((W as any)[n] || 0) * near, 0.7);
  }
  after = false;
  private enterRoom(world: string, again = false) {
    this.room = world;
    const extra: Record<string, string> = {
      meadow: 'flute strings',
      highlands: 'church reed moor frame shaker',
      sea: 'vibes glass surf brush rain',
      snow: 'celesta choir still piano cello',
      void: 'light choir glass celesta',
    };
    this.need([this.hall(world), ...(extra[world] || '').split(' ')], true);
    const T = this.tones.get(this.hall(world));
    if (!T) return;
    if (!again && this.roomName === world) return;
    this.roomName = world;
    this.roomOn = 1 - this.roomOn;
    const on = this.rooms[this.roomOn],
      offR = this.rooms[1 - this.roomOn];
    on.c.buffer = T[0].buf;
    this.knobs.delete(on.g.gain);
    this.knobs.delete(offR.g.gain);
    this.knob(on.g.gain, world === 'void' ? 0.75 : 0.6, 0.5);
    this.knob(offR.g.gain, 0, 0.9);
  }
  private roomName = '';
  private hall(world: string) {
    return `room:${world}@${this.ctx.sampleRate}`;
  }

  /* ------------------------------------------------------------------------ things that happen once */

  ui(name: string, k = 0) {
    if (!this.awake) return;
    const t = this.now() + 0.004,
      c = chordAt(this.home, stepAt(this.clock)),
      U = (n: string, v: number, o: Hit = {}) => this.hit(n, 0, t, v, { as: 'ui', ...o }),
      N = (m: number, v: number, at = 0, n = 'pluck') => this.hit(n, m, t + at, v, { as: 'uinote' });
    switch (name) {
      case 'lift':
        U('paper', 0.32, { rate: 1.2 });
        U('click', 0.12);
        break;
      case 'pick':
        U('click', 0.32);
        N(tone(c.core, 74), 0.28);
        break;
      case 'hover':
        U('click', 0.05, { rate: 1.3 });
        break;
      case 'place':
        U('wood', 0.75, { pan: k * 0.6 });
        U('thump', 0.6, { pan: k * 0.6 });
        N(tone(c.core, 57), 0.5);
        N(tone(c.core, 57, 2), 0.4, 0.05);
        break;
      case 'box':
        U('latch', 0.6, { pan: k * 0.6 });
        U('knock', 0.8, { pan: k * 0.6 });
        N(tone(c.core, 50), 0.6, 0.03, 'harp');
        break;
      case 'draw':
        U('click', 0.16, { rate: 0.8 });
        N(tone(c.core, 69), 0.2);
        break;
      case 'connect':
        U('latch', 0.7, { pan: k * 0.6 });
        N(tone(c.core, 62), 0.5, 0.05);
        N(tone(c.core, 62, 1), 0.5, 0.12);
        break;
      case 'remove':
        U('pop', 0.3, { rate: 0.8 });
        U('paper', 0.25);
        break;
      case 'undo':
        U('paper', 0.18, { rate: 1.4 });
        N(tone(c.core, 69, 1), 0.3);
        N(tone(c.core, 69), 0.3, 0.07);
        break;
      case 'redo':
        U('paper', 0.18, { rate: 1.4 });
        N(tone(c.core, 69), 0.3);
        N(tone(c.core, 69, 1), 0.3, 0.07);
        break;
      case 'no':
        U('knock', 0.6);
        break;
      case 'tick':
        U('click', 0.35, { rate: 0.85 + 0.12 * k });
        break;
      case 'turn':
        U('ratchet', 0.4, { len: 0.16, rel: 0.05 });
        U('click', 0.25);
        break;
      case 'hint':
        N(tone(c.core, 74, 1), 0.5, 0, 'celesta');
        N(tone(c.core, 74, 2), 0.5, 0.11, 'celesta');
        break;
      case 'page':
        U('leaf', 0.75);
        break;
      case 'in':
        U('leaf', 0.4, { rate: 1.1 });
        break;
      case 'out':
        U('leaf', 0.32, { rate: 0.85 });
        break;
      case 'open':
        U('paper', 0.45, { rate: 0.85 });
        break;
      case 'enter':
        U('latch', 0.4);
        U('whoosh', 0.3, { rate: 1.5 });
        break;
      case 'leave':
        U('whoosh', 0.24, { rate: 1.3 });
        U('click', 0.2);
        break;
      case 'shutter':
        U('shutter', 0.8);
        break;
      case 'fox':
        U('yip', 0.13, { pan: 0.3 });
        break;
    }
  }
  private gliss(name: string, from: number, n: number, gap: number, v: number, at = 0, down = false) {
    const c = chordAt(this.home, stepAt(this.clock)),
      t = this.now() + 0.01 + at;
    for (let i = 0; i < n; i++)
      this.hit(
        name,
        tone(c.pcs, from, down ? n - 1 - i : i),
        t + i * gap * (1 - 0.25 * (i / n)),
        v * (0.55 + 0.45 * Math.sin((i / n) * Math.PI)),
        { pan: (i / n - 0.5) * 0.9, as: name === 'bell' || name === 'celesta' || name === 'light' ? 'mbell' : name },
      );
  }
  private stack(name: string, notes: number[], v: number, len: number, atk: number, rel: number, at = 0) {
    notes.forEach((m, i) =>
      this.hit(name, m, this.now() + 0.01 + at, v, { len, atk, rel, pan: (i / Math.max(1, notes.length - 1) - 0.5) * 0.8 }),
    );
  }
  scene(name: string, k = 0) {
    if (!this.awake) return;
    const t = this.now() + 0.01,
      c = chordAt(this.home, stepAt(this.clock));
    switch (name) {
      case 'begin':
        this.gliss('harp', 57, 11, 0.055, 0.7);
        this.hit('whoosh', 0, t, 0.5, { as: 'ui', rate: 0.8 });
        break;
      case 'drain':
        this.drained = 13;
        this.gliss('bell', 69, 8, 0.42, 0.5, 0.2, true);
        this.hit('rumble', 0, t, 0.35, { as: 'ui', rate: 0.6 });
        break;
      case 'rise':
        this.drained = Math.min(this.drained, 1.2);
        this.hit('rumble', 0, t, 0.85, { as: 'ui' });
        this.gliss('harp', 50, 9, 0.11, 0.4, 1.3);
        this.hit('latch', 0, t + 2.3, 0.5, { as: 'ui' });
        this.hit('thump', 0, t + 2.32, 0.7, { as: 'ui' });
        break;
      case 'won':
        this.hit('boom', 38, t, 0.4);
        this.hit('shine', 0, t, 0.6);
        this.gliss('harp', 57, 14, 0.05, 0.75, 0.05);
        break;
      case 'jewels':
        for (let i = 0; i < k; i++) {
          this.hit('celesta', tone(c.core, 86, i), t + 0.35 + i * 0.18, 0.7, { as: 'mbell' });
          this.hit('click', 0, t + 0.35 + i * 0.18, 0.3, { as: 'ui' });
        }
        break;
      case 'world':
        this.hit('boom', 38, t, 0.6);
        this.hit('shine', 0, t, 0.8);
        this.stack('strings', voicing(c.core, [50, 57, 62, 66, 69, 74]), 0.7, 3, 0.6, 3);
        this.gliss('bell', 74, 12, 0.09, 0.6, 0.2);
        break;
      case 'out':
        this.hit('swell', 0, t + 1, 0.9, { rate: 0.7 });
        this.hit('whoosh', 0, t, 0.5, { as: 'ui', rate: 0.32 });
        break;
      case 'in':
        this.hit('whoosh', 0, t, 0.6, { as: 'ui', rate: 0.5 });
        break;
      case 'cross':
        this.hit('glassting', 0, t, 0.85);
        this.hit('glassting', 0, t + 0.02, 0.4, { rate: 0.5 });
        this.hit('boom', 38, t, 0.35);
        break;
      case 'ah': {
        const d = chordAt(k, 0);
        this.need(['aah', 'choir']);
        this.stack(this.tones.has('aah') ? 'aah' : 'warm', voicing(d.pcs, [50, 57, 62, 66, 69, 74]), 0.75, 4.5, 1.8, 5);
        this.hit('bass', tone([d.bass], 28), t, 0.9);
        this.hit('shine', 0, t + 0.6, 0.35);
        break;
      }
      case 'card':
        this.stack('choir', [50, 57, 62, 64], 0.8, 6, 2.5, 4);
        this.hit('light', 81, t + 1, 0.6, { as: 'mbell' });
        this.hit('light', 74, t + 1.9, 0.5, { as: 'mbell' });
        break;
      case 'fin':
        this.fin = 0;
        this.finAt = this.now();
        this.need([
          'aah',
          'choir',
          'reed',
          'harp',
          'vibes',
          'piano',
          'surf',
          'strings',
          'flute',
          'frame',
          'celesta',
          'pizz',
          'bell',
          'boom',
          'cello',
        ]);
        this.hit('boom', 33, t, 0.7);
        this.hit('glassting', 0, t, 0.5, { rate: 0.5 });
        break;
      case 'fin.i':
        this.fin = 1;
        this.stack('choir', [50, 57, 62], 0.5, 3, 2, 4);
        break;
      case 'fin.pulse':
        this.fin = 2;
        this.after = true;
        break;
      case 'fin.breath':
        this.fin = 3;
        break;
      case 'fin.sea':
        this.fin = 4;
        break;
      case 'fin.build':
        this.fin = 5;
        break;
      case 'fin.was':
        this.fin = 6;
        this.hit('swell', 0, t, 0.6);
        break;
      case 'fin.rush':
        this.fin = 7;
        this.finAt = this.now();
        this.knock = this.now();
        break;
      case 'fin.you':
        this.fin = 8;
        this.hit('boom', 38, t, 1);
        this.hit('shine', 0, t, 1);
        this.stack('aah', [50, 57, 62, 66, 69, 74, 78], 0.95, 3.2, 0.12, 6);
        this.stack('strings', [38, 50, 57, 62, 69, 74, 81], 0.95, 2.6, 0.08, 6);
        this.hit('bass', 38, t, 1);
        [62, 74, 81, 86, 90].forEach((m, i) => this.hit('bell', m, t + i * 0.012, 0.9, { as: 'mbell' }));
        break;
      case 'home':
        this.fin = -1;
        this.after = true;
        this.open = 0.4;
        break;
      case 'title':
        this.tutti = 64;
        this.hit('swell', 0, t, 0.5);
        break;
      case 'wind':
        if (k) {
          if (!this.windG) {
            const l = this.hit('ratchet', 0, t, 0.32, { as: 'ui', len: 1e6, atk: 0.2 });
            if (l) {
              this.windG = l.g;
              (l.g as any).line = l;
            }
          }
        } else if (this.windG) {
          this.letGo((this.windG as any).line, t, 0.2);
          this.windG = null;
          this.hit('click', 0, t + 0.05, 0.4, { as: 'ui' });
        }
        break;
    }
  }

  /* ------------------------------------------------------------------------ the Manual */

  private crackle() {
    this.need(['crackle']);
    const go = () => {
      const T = this.tones.get('crackle');
      if (!T) {
        if (this.live) setTimeout(go, 500);
        return;
      }
      const s = this.ctx.createBufferSource();
      s.buffer = T[0].buf;
      s.loop = true;
      s.connect(this.crack);
      s.start(0);
    };
    go();
  }
  load(id: string): Promise<AudioBuffer | null> {
    let p = this.lines.get(id);
    if (!p) {
      p = fetch(`assets/voice/${id}.mp3`)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .then((b) => (b ? this.ctx.decodeAudioData(b) : null))
        .then((b) => {
          if (b) this.said.set(id, b);
          return b;
        })
        .catch(() => null);
      this.lines.set(id, p);
      if (this.live && this.lines.size > 30) {
        const old = this.lines.keys().next().value!;
        this.lines.delete(old);
        this.said.delete(old);
      }
    }
    return p;
  }
  preload(keys: string[]) {
    if (this.live && location.protocol === 'file:') return;
    for (const k of keys)
      (SCRIPT[k] || []).forEach((_, i) => {
        const id = lineId(k, i);
        if (VOICE[id]) void this.load(id);
      });
  }
  voice(id: string): number | null {
    const d = VOICE[id];
    if (!d) return null;
    this.hush();
    this.talk = id;
    this.talkTill = this.now() + d;
    if (!this.awake || !this.vlv) return d;
    const plain = () => {
      const a = new Audio(`assets/voice/${id}.mp3`);
      a.volume = clamp(this.vlv / 0.95);
      void a.play().catch(() => {});
      this.mouth = { stop: () => a.pause() };
    };
    if (this.live && location.protocol === 'file:') {
      plain();
      return d;
    }
    const got = this.said.get(id);
    if (got) {
      this.speak(got, this.now() + 0.01);
      return d;
    }
    const asked = this.now();
    void this.load(id).then((b) => {
      if (this.talk !== id) return;
      if (!b) return;
      const late = this.now() - asked;
      if (late > 2.5) return;
      this.speak(b, this.now() + 0.01);
      this.talkTill = this.now() + d;
    });
    return d;
  }
  speak(b: AudioBuffer, when: number) {
    const s = this.ctx.createBufferSource(),
      g = this.ctx.createGain();
    s.buffer = b;
    g.gain.value = 1;
    s.connect(g);
    g.connect(this.vin);
    s.start(when);
    this.mouth = {
      stop: () => {
        const t = this.now();
        g.gain.setTargetAtTime(0, t, 0.03);
        try {
          s.stop(t + 0.2);
        } catch {
          /* already */
        }
      },
    };
  }
  hush() {
    this.talk = null;
    this.talkTill = -1;
    this.mouth?.stop();
    this.mouth = null;
  }
}
