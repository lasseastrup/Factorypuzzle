/* Hands. Tap to choose, drag from a machine to draw a belt, hold to pick something up, drag the ground
   to move about. There is nothing to switch between: what a gesture means depends only on what is under
   it when it starts. */

import * as THREE from 'three';
import { BELT_Y, nearest } from '../model/path.ts';
import { boxPorts, footprint, snap, type Ent } from '../model/types.ts';
import { ITEMS, MACHINES, type ItemId } from '../sim/defs.ts';
import { spot, type Attempt, type Handle } from '../model/edit.ts';
import { clamp } from '../render/land.ts';
import { fmt } from '../ui/ui.ts';
import type { TrayCard } from './desk.ts';
import type { Game } from './game.ts';

interface Ptr {
  id: number;
  x: number;
  y: number;
  x0: number;
  y0: number;
  t: number;
  touch: boolean;
}
export interface Hit {
  ent: string | null;
  link: string | null;
  port?: number;
  x: number;
  z: number;
  ppm: number;
}
type Mode = 'none' | 'press' | 'pan' | 'belt' | 'move' | 'lift' | 'carry' | 'pinch' | 'orbit' | 'dead';
const TALL: Partial<Record<string, number>> = {
  box: 0.55,
  junction: 0.5,
  source: 1.1,
  termIn: 0.8,
  termOut: 0.8,
  crucible: 1.9,
  loom: 2.3,
  bench: 1.5,
};
/** how much of its footprint a thing fills, up to what height. A bell is a plate with something small standing on it, and whatever
    runs behind it can be seen and should be had. */
const shape = (t: string): [number, number][] =>
  t === 'bell'
    ? [
        [1, 0.3],
        [0.34, 1.3],
      ]
    : [[1, TALL[t] ?? 2]];
const STEP = 0.4;
/** steps outward, nearest first */
const AROUND = Array.from({ length: 81 }, (_, i) => [((i % 9) - 4) * 0.5, (Math.floor(i / 9) - 4) * 0.5])
  .filter(([a, b]) => (a || b) && Math.hypot(a, b) < 2.05)
  .sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]));

export class Hands {
  g: Game;
  mode: Mode = 'none';
  private p = new Map<number, Ptr>();
  private lead: Ptr | null = null;
  private hit: Hit | null = null;
  private dirty = false;
  private mouse: { x: number; y: number; over: boolean } = { x: 0, y: 0, over: false };
  private last = { x: 0, y: 0, d: 0 };
  /** the loose end of the belt being drawn */
  wire: { x: number; z: number; ok: boolean } | null = null;
  private from: Handle | null = null;
  private stroke: number[] = [];
  private plan: Attempt | null = null;
  private loose = false;
  private why = '';
  private hush = '';
  private pulled = false;
  private off = { x: 0, z: 0 };
  private moving: string | null = null;
  private ghostKey = '';
  private card: TrayCard | null = null;
  private keys = new Set<string>();
  private tapAt = { t: -9, x: 0, y: 0, id: '' };
  private fan: { from: Handle; x: number; z: number; stroke: number[] } | null = null;
  private t = 0;

  constructor(g: Game) {
    this.g = g;
    const c = g.canvas,
      on = (t: EventTarget, k: string, f: (e: any) => void, o?: any) => t.addEventListener(k, f, o);
    on(c, 'pointerdown', (e) => this.down(e));
    on(window, 'pointermove', (e) => this.drag(e));
    on(window, 'pointerup', (e) => this.up(e));
    on(window, 'pointercancel', (e) => this.lost(e));
    on(
      c,
      'wheel',
      (e: WheelEvent) => {
        e.preventDefault();
        g.sound.unlock();
        const d = e.deltaY * (e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? 300 : 1) * (e.ctrlKey ? 4 : 1);
        g.zoom(Math.exp(clamp(d, -160, 160) * 0.0017), e.clientX, e.clientY);
      },
      { passive: false },
    );
    on(c, 'contextmenu', (e) => e.preventDefault());
    on(window, 'blur', () => this.cancel(true));
    on(window, 'keydown', (e) => this.key(e));
    on(window, 'keyup', (e) => {
      const k = e.key.toLowerCase();
      this.keys.delete(k);
      if (k === '=' || k === '+') {
        this.keys.delete('=');
        this.keys.delete('+');
      }
    });
    on(document, 'pointerleave', () => {
      this.mouse.over = false;
    });
    /* the card that comes up with the first of two clicks must not catch the second */
    let deaf = false;
    on(
      g.ui.tagEl,
      'pointerdown',
      (e: PointerEvent) => {
        deaf = this.t - this.tapAt.t < 0.42 && Math.hypot(e.clientX - this.tapAt.x, e.clientY - this.tapAt.y) < 16;
        if (deaf) this.open(this.tapAt.id);
      },
      true,
    );
    on(
      g.ui.tagEl,
      'click',
      (e) => {
        if (deaf) {
          e.stopPropagation();
          e.preventDefault();
        }
        deaf = false;
      },
      true,
    );
    /* two fingers on a trackpad are a wheel to everyone but Safari, which has events of its own for them. A phone
       sends those as well, on top of the touches, and the touches have been dealt with */
    let spread = 1;
    on(document, 'gesturestart', (e) => {
      e.preventDefault();
      spread = 1;
    });
    on(document, 'gesturechange', (e) => {
      e.preventDefault();
      if (this.p.size || e.target !== c || !(e.scale > 0)) return;
      g.zoom(spread / e.scale, e.clientX, e.clientY);
      spread = e.scale;
    });
  }
  get busy() {
    return this.mode === 'belt' || this.mode === 'move' || this.mode === 'carry' || !!this.fan;
  }

  /* ------------------------------------------------------------------------ what is under there */

  /** `wide`: how much further to reach, in metres. The end of a belt would like to be joined to something, and not
      to the machine it has just left (`but`), which may well be standing in front of it. */
  at(px: number, py: number, touch = false, wide = 0, but = ''): Hit {
    const g = this.g,
      d = g.desk,
      v = g.view,
      none: Hit = { ent: null, link: null, x: 0, z: 0, ppm: 20 };
    if (!d || !v) return none;
    const M = d.path.length ? v.frameOf(d.path) : v.M,
      inv = M.clone().invert(),
      k = new THREE.Vector3().setFromMatrixColumn(M, 0).length(),
      r = g.stage.ray(px, py),
      o = r.origin.clone().applyMatrix4(inv),
      q = r.direction.clone().transformDirection(inv);
    if (q.y > -0.02) return none;
    const at = (y: number) => {
        const t = (y - o.y) / q.y;
        return [o.x + q.x * t, o.z + q.z * t];
      },
      [x, z] = at(BELT_Y),
      ppm =
        (g.stage.cssH /
          (2 * Math.tan((g.stage.cam.fov * Math.PI) / 360) * r.origin.distanceTo(new THREE.Vector3(x, 0, z).applyMatrix4(M)))) *
        k,
      slack = (touch ? 20 : 9) / ppm;
    let best = Infinity,
      ent: Ent | null = null;
    const p = d.plot;
    for (const e of p.ents) {
      if (e.type === 'junction' || e.id === but) continue;
      const f = footprint(e);
      for (const [k, H] of shape(e.type)) {
        let t0 = 0,
          t1 = 1e9;
        for (const [a, b, lo, hi] of [
          [o.x, q.x, e.x - (f.w / 2) * k, e.x + (f.w / 2) * k],
          [o.y, q.y, 0, H],
          [o.z, q.z, e.z - (f.h / 2) * k, e.z + (f.h / 2) * k],
        ]) {
          if (Math.abs(b) < 1e-9) {
            if (a < lo || a > hi) t1 = -1;
            continue;
          }
          const u = (lo - a) / b,
            w = (hi - a) / b;
          t0 = Math.max(t0, Math.min(u, w));
          t1 = Math.min(t1, Math.max(u, w));
        }
        if (t1 >= t0 && t0 < best) {
          best = t0;
          ent = e;
        }
      }
    }
    if (!ent) {
      let n = Math.max(0.55, slack * 1.5) + wide;
      for (const e of p.ents)
        if (e.type === 'junction') {
          const s = Math.hypot(e.x - x, e.z - z);
          if (s < n) {
            n = s;
            ent = e;
          }
        }
    }
    let link: string | null = null;
    if (!ent) {
      let n = Math.max(0.42, slack) + wide * 0.75;
      for (const l of p.links) {
        const s = nearest(l.path, x, z).d;
        if (s < n) {
          n = s;
          link = l.id;
        }
      }
    }
    if (!ent && !link) {
      let n = Math.max(slack, wide);
      for (const e of p.ents) {
        const f = footprint(e),
          s = Math.hypot(Math.max(0, Math.abs(x - e.x) - f.w / 2), Math.max(0, Math.abs(z - e.z) - f.h / 2));
        if (s < n) {
          n = s;
          ent = e;
        }
      }
    }
    const h: Hit = { ent: ent?.id || null, link, x, z, ppm };
    if (ent?.type === 'box') {
      const ports = boxPorts(ent, p);
      let n = Infinity;
      for (const u of ports) {
        const s = Math.hypot(u.x - x, u.z - z);
        if (s < n) {
          n = s;
          h.port = u.index;
        }
      }
      if (ports.filter((u) => u.way === 'out').length < 2 && ports.filter((u) => u.way === 'in').length < 2) h.port = undefined;
    }
    return h;
  }
  /** where on the plot, at the level things stand on */
  private floor(px: number, py: number): [number, number] | null {
    const g = this.g,
      d = g.desk,
      v = g.view;
    if (!d || !v) return null;
    const inv = (d.path.length ? v.frameOf(d.path) : v.M).clone().invert(),
      r = g.stage.ray(px, py),
      o = r.origin.clone().applyMatrix4(inv),
      q = r.direction.clone().transformDirection(inv);
    if (q.y > -0.02) return null;
    const t = (0.3 - o.y) / q.y;
    return [o.x + q.x * t, o.z + q.z * t];
  }
  private handle(h: Hit): Handle {
    return h.ent
      ? { k: 'ent', id: h.ent, port: h.port }
      : h.link
        ? { k: 'link', id: h.link, x: h.x, z: h.z }
        : { k: 'point', x: h.x, z: h.z };
  }
  private movable(id: string | null) {
    const e = id && this.g.desk?.ent(id);
    return !!e && !e.fixed && e.type !== 'junction' && !this.g.desk!.sealed && !(e.self || e.def?.golden);
  }

  /* ------------------------------------------------------------------------ pointers */

  private down(e: PointerEvent) {
    const g = this.g;
    g.sound.unlock();
    (document.activeElement as HTMLElement)?.blur?.();
    if (g.ui.titleOpen) return;
    if (g.ui.fanOpen || this.fan) {
      this.closeFan();
      return;
    }
    if (g.cine) {
      g.director.tapped();
      return;
    }
    /* it has been read, and now it would only be in the way */
    g.ui.info(null);
    const q: Ptr = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      x0: e.clientX,
      y0: e.clientY,
      t: this.t,
      touch: e.pointerType !== 'mouse',
    };
    if (e.pointerType === 'mouse') this.p.clear();
    this.p.set(q.id, q);
    try {
      g.canvas.setPointerCapture(e.pointerId);
    } catch {
      /* it left already */
    }
    if (this.p.size === 2) {
      this.abandon();
      this.mode = 'pinch';
      this.rest();
      return;
    }
    if (this.p.size > 2) {
      this.rest();
      return;
    }
    this.lead = q;
    if (e.button === 1 || e.button === 2) {
      this.mode = 'orbit';
      return;
    }
    this.mode = 'press';
    this.hit = g.desk ? this.at(q.x, q.y, q.touch) : null;
    if (g.armed && q.touch) {
      this.mode = 'carry';
      this.card = g.armed;
      this.pulled = false;
      this.dirty = true;
    }
  }
  /** a card has been taken hold of */
  lift(c: TrayCard, e: PointerEvent) {
    const g = this.g;
    if (g.cine) return;
    this.abandon();
    this.p.clear();
    const q: Ptr = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      x0: e.clientX,
      y0: e.clientY,
      t: this.t,
      touch: e.pointerType !== 'mouse',
    };
    this.p.set(q.id, q);
    this.lead = q;
    this.card = c;
    this.mode = 'lift';
  }
  private rest() {
    const a = [...this.p.values()];
    this.last = {
      x: a.reduce((s, q) => s + q.x, 0) / a.length,
      y: a.reduce((s, q) => s + q.y, 0) / a.length,
      d: a.length > 1 ? Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) : 0,
    };
  }

  private drag(e: PointerEvent) {
    const g = this.g,
      q = this.p.get(e.pointerId);
    if (e.pointerType === 'mouse') {
      this.mouse = { x: e.clientX, y: e.clientY, over: e.target === g.canvas };
      this.dirty = true;
    }
    if (!q || !Number.isFinite(e.clientX + e.clientY)) return;
    const lx = q.x,
      ly = q.y;
    q.x = e.clientX;
    q.y = e.clientY;
    if (this.mode === 'pinch') {
      const was = { ...this.last };
      this.rest();
      if (was.d > 4 && this.last.d > 4) g.zoom(clamp(was.d / this.last.d, 0.7, 1.4), this.last.x, this.last.y);
      g.pan(was.x, was.y, this.last.x, this.last.y);
      return;
    }
    if (q !== this.lead) return;
    const far = Math.hypot(q.x - q.x0, q.y - q.y0);
    if (this.mode === 'orbit') {
      g.orbit(q.x - lx, q.y - ly);
      return;
    }
    if (this.mode === 'lift' && far > 10) {
      if (this.card!.left === 0) {
        g.arm(this.card);
        this.mode = 'dead';
        return;
      }
      this.mode = 'carry';
      this.pulled = true;
      if (g.armed?.key !== this.card!.key) g.arm(this.card);
      g.ui.info(null);
    }
    if (this.mode === 'press' && far > (q.touch ? 10 : 5)) this.begin(q);
    if (this.mode === 'pan') g.pan(lx, ly, q.x, q.y);
    this.dirty = true;
  }
  private begin(q: Ptr) {
    const g = this.g,
      h = this.hit,
      d = g.desk;
    this.mode = 'pan';
    if (!d || !h || g.armed || d.sealed) return;
    if (h.ent && g.select === h.ent && this.movable(h.ent)) return this.grab(h.ent, q);
    if (!h.ent && !h.link) return;
    this.mode = 'belt';
    this.from = this.handle(h);
    this.stroke = [h.x, h.z];
    this.plan = null;
    this.loose = false;
    this.why = '';
    g.pick(null);
    g.sound.ui('draw');
  }
  private grab(id: string, q: Ptr) {
    const g = this.g,
      e = g.desk!.ent(id)!,
      f = this.floor(q.x0, q.y0) || [e.x, e.z];
    this.mode = 'move';
    this.moving = id;
    g.rot = 0;
    this.off = { x: e.x - f[0], z: e.z - f[1] };
    this.dirty = true;
    g.pick(null);
    g.sound.ui('lift');
    navigator.vibrate?.(12);
  }

  private up(e: PointerEvent) {
    const q = this.p.get(e.pointerId);
    if (!q) return;
    this.p.delete(e.pointerId);
    if (Number.isFinite(e.clientX)) {
      q.x = e.clientX;
      q.y = e.clientY;
    }
    const g = this.g;
    if (this.mode === 'pinch') {
      if (this.p.size === 1) {
        this.mode = 'pan';
        this.lead = [...this.p.values()][0];
      } else if (!this.p.size) this.mode = 'none';
      else this.rest();
      return;
    }
    if (q !== this.lead) return;
    const m = this.mode;
    if (m === 'belt' || m === 'move' || m === 'carry') {
      this.dirty = true;
      this.follow();
    }
    this.mode = 'none';
    this.lead = null;
    if (m === 'press') this.tap(q, e);
    else if (m === 'lift') g.arm(g.armed?.key === this.card!.key ? null : this.card);
    else if (m === 'belt') this.endBelt(q);
    else if (m === 'move') this.endMove(q);
    else if (m === 'carry') {
      const over = document.elementFromPoint(q.x, q.y) === g.canvas,
        tap = q.touch && Math.hypot(q.x - q.x0, q.y - q.y0) < 10;
      if (tap) this.ghost(q.x, q.y);
      if (over || this.plan) this.set(this.plan, e.shiftKey);
      else {
        g.unarm();
        g.desk?.forget();
      }
      /* what was pulled out of the tray and would not go has gone back to it; what was chosen there can be tried again somewhere else */
      if (this.pulled && g.armed && !e.shiftKey) g.unarm();
      g.ui.note(null);
    }
    this.wire = null;
    this.hit = null;
  }
  private lost(e: PointerEvent) {
    if (this.p.has(e.pointerId)) this.cancel();
  }
  /** nothing is known yet about where the thing in hand would go */
  renew() {
    this.ghostKey = '';
    this.why = '';
    this.plan = null;
  }
  /** drop everything where it was */
  cancel(blur = false) {
    this.abandon();
    this.p.clear();
    this.mode = 'none';
    this.lead = null;
    if (blur) {
      this.keys.clear();
      this.mouse.over = false;
    }
  }
  /** in or out of a box, by wheel or by key, with something still in hand: it belongs to where it came from */
  elsewhere() {
    if (this.busy || this.mode === 'press' || this.mode === 'lift') this.cancel();
  }
  private abandon() {
    const g = this.g;
    if (this.busy || this.mode === 'lift') {
      g.desk?.forget();
      /* a second finger, to come nearer: what was chosen in the tray stays chosen, and only what was pulled out of it goes back */
      if (this.mode === 'carry' && this.pulled) g.unarm();
    }
    this.closeFan();
    this.wire = null;
    this.plan = null;
    this.moving = null;
    this.from = null;
    g.ghosts = [];
    g.skip = null;
    this.ghostKey = '';
    g.ui.note(null);
  }

  private tap(q: Ptr, e: PointerEvent) {
    const g = this.g,
      d = g.desk;
    if (!d) {
      this.tapWorld(q);
      return;
    }
    if (g.armed) {
      this.ghost(q.x, q.y);
      this.set(this.plan, e.shiftKey);
      return;
    }
    const h = this.at(q.x, q.y, q.touch),
      id = h.ent || h.link,
      twice = id && this.tapAt.id === id && this.t - this.tapAt.t < 0.42;
    this.tapAt = { t: this.t, x: q.x, y: q.y, id: id || '' };
    if (twice && this.open(id)) return;
    if (!id && !d.path.length && this.offPage(h)) {
      g.leavePage();
      return;
    }
    g.pick(id && g.select === id && !twice ? null : id);
  }
  /** go into a box, if it is one */
  private open(id: string) {
    const b = this.g.desk?.ent(id);
    if (b?.type !== 'box' || !(b.def || b.self)) return false;
    this.g.enterBox(b.id);
    return true;
  }
  private offPage(h: Hit) {
    const p = this.g.desk!.plot;
    return h.x < -6 || h.z < -6 || h.x > p.w + 6 || h.z > p.h + 6;
  }
  private tapWorld(q: Ptr) {
    const g = this.g,
      w = g.world,
      p = g.stage.ground(q.x, q.y, 0.5),
      D = w.def.dome;
    if (D && g.overGlass(q.x, q.y, 1.25)) {
      if (g.mayEnter(D.world)) g.director.stepIn();
      else g.ui.toast(g.worldId === 'meadow' ? 'It is dark in there.' : '');
      return;
    }
    if (!p) return;
    if (w.fox && Math.hypot(w.fox.x - p.x, w.fox.z - p.z) < 2.6) {
      g.director.fox();
      return;
    }
    w.slots.forEach((s, i) => {
      if (s.view && s.goal >= 1 && Math.abs(p.x - s.x) < s.w / 2 + 2 && Math.abs(p.z - s.z) < s.h / 2 + 2.4) g.go(i);
    });
  }

  /* ------------------------------------------------------------------------ once a frame */

  step(dt: number) {
    this.t += dt;
    const g = this.g,
      q = this.lead;
    if (this.mode === 'press' && q && this.t - q.t > 0.36 && this.hit?.ent && !g.armed && this.movable(this.hit.ent))
      this.grab(this.hit.ent, q);
    if (this.mode === 'belt' || this.mode === 'move' || this.mode === 'carry') {
      if (this.dirty) this.follow();
      return;
    }
    const px = innerHeight * dt * 0.9;
    let kx = 0,
      ky = 0;
    for (const [k, x, y] of [
      ['arrowleft', 1, 0],
      ['a', 1, 0],
      ['arrowright', -1, 0],
      ['d', -1, 0],
      ['arrowup', 0, 1],
      ['w', 0, 1],
      ['arrowdown', 0, -1],
      ['s', 0, -1],
    ] as const)
      if (this.keys.has(k)) {
        kx += x;
        ky += y;
      }
    if (kx || ky) {
      const cx = innerWidth / 2,
        cy = innerHeight / 2;
      g.pan(cx, cy, cx + kx * px, cy + ky * px);
    }
    if (this.keys.has('+') || this.keys.has('=')) g.zoom(Math.exp(-dt * 1.4), innerWidth / 2, innerHeight / 2);
    if (this.keys.has('-')) g.zoom(Math.exp(dt * 1.4), innerWidth / 2, innerHeight / 2);
    if (this.mode !== 'none' && this.mode !== 'press') return;
    if (!g.desk) {
      if (this.dirty && this.mouse.over) {
        const w = g.world,
          p = g.stage.ground(this.mouse.x, this.mouse.y, 0.5);
        g.canvas.style.cursor =
          !g.cine &&
          ((p && w.slots.some((s) => s.view && Math.abs(p.x - s.x) < s.w / 2 + 2 && Math.abs(p.z - s.z) < s.h / 2 + 2)) ||
            (g.mayEnter(w.def.dome?.world || '') && g.overGlass(this.mouse.x, this.mouse.y, 1.25)))
            ? 'pointer'
            : '';
        this.dirty = false;
      }
      return;
    }
    if (g.armed && this.mouse.over) {
      this.ghost(this.mouse.x, this.mouse.y);
      g.canvas.style.cursor = 'none';
      return;
    }
    if (this.dirty && this.mode === 'none') {
      this.dirty = false;
      if (this.mouse.over && !this.fan && !g.cine) {
        const h = this.at(this.mouse.x, this.mouse.y),
          was = g.hover;
        g.hover = h.ent || h.link;
        if (g.hover && g.hover !== was) g.sound.ui('hover');
        g.canvas.style.cursor = g.hover ? (g.select === g.hover && this.movable(h.ent) ? 'grab' : 'crosshair') : '';
      } else {
        g.hover = null;
        g.canvas.style.cursor = '';
      }
    }
  }
  private follow() {
    const q = this.lead!;
    this.dirty = false;
    if (this.mode === 'belt') this.lay(q);
    else if (this.mode === 'move') this.shift(q);
    else {
      const y = q.y - (q.touch ? 54 : 0);
      this.ghost(q.x, y);
    }
  }
  /** the belt, as it would be if let go of now */
  private lay(q: Ptr) {
    const g = this.g,
      d = g.desk!,
      n = this.stroke.length,
      hand = q.touch ? 1.3 : 1;
    let h = this.at(q.x, q.y, q.touch, 0.4);
    /* what it is wanted for may be standing behind the machine it comes from */
    if (this.from!.k === 'ent' && h.ent === (this.from as any).id && Math.hypot(h.x - this.stroke[0], h.z - this.stroke[1]) > 1) {
      const b = this.at(q.x, q.y, q.touch, 0.4, h.ent!);
      if ((b.ent || b.link) && d.connect(this.from!, this.handle(b), g.tier, [...this.stroke, b.x, b.z], hand).ok) h = b;
    }
    if (Math.hypot(h.x - this.stroke[n - 2], h.z - this.stroke[n - 1]) > STEP) this.stroke.push(h.x, h.z);
    const p = d.plot,
      f = this.from!;
    let to = this.handle(h);
    if (to.k === 'ent' && f.k === 'ent' && to.id === f.id) to = { k: 'point', x: h.x, z: h.z };
    if (to.k === 'link' && f.k === 'link' && to.id === f.id && Math.hypot(to.x - f.x, to.z - f.z) < 1.2)
      to = { k: 'point', x: h.x, z: h.z };
    const pt: Handle = { k: 'point', x: clamp(h.x, 0.5, p.w - 0.5), z: clamp(h.z, 0.5, p.h - 0.5) };
    let a: Attempt;
    this.why = '';
    if (to.k === 'point') to = pt;
    const s = [...this.stroke, h.x, h.z];
    a = d.consider(() => d.connect(f, to, g.tier, s, hand));
    this.loose = to.k === 'point';
    if (!a.ok) {
      this.why =
        this.loose && Math.hypot(h.x - this.stroke[0], h.z - this.stroke[1]) < 3.4 ? '' /* it has hardly set out */ : a.why || '';
      if (!this.loose) {
        if (this.why) d.consider(() => d.connect(f, pt, g.tier, s, hand));
        else d.forget();
      }
      this.plan = null;
    } else this.plan = this.loose ? null : a;
    this.hush = a.ok ? '' : a.hush || '';
    this.wire = { x: h.x, z: h.z, ok: !this.why };
    const flow = this.plan?.link?.flow || 0,
      item = this.plan?.link?.item;
    g.ui.note(
      this.why || (this.plan ? (flow > 0.05 ? `${fmt(flow)} ${ITEMS[item as ItemId]?.plural || ''} a minute` : null) : null),
      q.x,
      q.y - (q.touch ? 58 : 26),
      !!this.why,
    );
    g.canvas.style.cursor = 'crosshair';
  }
  private endBelt(q: Ptr) {
    const g = this.g,
      d = g.desk!;
    g.ui.note(null);
    if (this.plan) {
      const a = this.plan;
      d.commit(a, 'connect');
      g.sound.ui('connect', a.link ? g.panOf({ x: this.stroke[0], z: this.stroke[1] }) : 0);
      if (a.crossings) g.story.bark('bark.cross');
      this.from = null;
      return;
    }
    const n = this.stroke.length;
    if (this.loose && !this.why && Math.hypot(this.stroke[0] - this.stroke[n - 2], this.stroke[1] - this.stroke[n - 1]) > 1.2) {
      const cards = d.wanted(this.from!);
      if (cards.length) {
        const h = this.at(q.x, q.y);
        this.fan = { from: this.from!, x: h.x, z: h.z, stroke: this.stroke.slice() };
        g.ui.fan(cards.slice(0, 8), q.x, q.y);
        g.sound.ui('open');
        this.from = null;
        return;
      }
    }
    d.forget();
    if (this.why || this.hush) g.no(this.why || this.hush);
    else g.sound.ui('undo');
    this.from = null;
  }
  /** a machine picked from the ones offered at the end of a belt */
  fanned(c: TrayCard) {
    const f = this.fan;
    this.fan = null;
    this.g.desk?.forget();
    if (f) this.g.answer(f.from, c, f.x, f.z, f.stroke);
  }
  private closeFan() {
    if (this.fan) {
      this.fan = null;
      this.g.desk?.forget();
    }
    this.g.ui.closeFan();
  }

  private shift(q: Ptr) {
    const g = this.g,
      d = g.desk!,
      id = this.moving!,
      e = d.ent(id),
      f = this.floor(q.x, q.y - (q.touch ? 30 : 0));
    if (!e || !f) return;
    const x = f[0] + this.off.x,
      z = f[1] + this.off.z,
      key = `${snap(x)},${snap(z)},${g.rot}`;
    if (key === this.ghostKey) return;
    this.ghostKey = key;
    const a = this.near((X, Z) => d.consider(() => d.move(id, X, Z, (e.rot + g.rot) % 4)), x, z);
    this.plan = a.ok ? a : null;
    this.why = a.why || '';
    const at = a.ok ? a.ent! : { ...e, x: snap(x), z: snap(z), rot: (e.rot + g.rot) % 4 };
    g.skip = id;
    g.ghosts = [
      { type: e.type, x: at.x, z: at.z, rot: at.rot, item: e.recipe as ItemId, def: e.def as any, self: e.self, ok: a.ok },
    ];
    g.ui.note(this.why || null, q.x, q.y - 40, true);
    g.canvas.style.cursor = 'grabbing';
  }
  private endMove(q: Ptr) {
    const g = this.g,
      d = g.desk!,
      e = d.ent(this.moving!),
      a = this.plan;
    g.ui.note(null);
    this.ghostKey = '';
    this.moving = null;
    this.plan = null;
    const r = g.rot;
    g.rot = 0;
    g.ghosts = [];
    g.skip = null;
    if (!e) {
      d.forget();
      return;
    }
    if (document.elementFromPoint(q.x, q.y)?.closest('.foot')) {
      d.forget();
      if (d.remove(e.id).ok) g.sound.ui('remove');
      return;
    }
    if (a && (a.ent!.x !== e.x || a.ent!.z !== e.z || r)) {
      if (d.commit(a, 'move')) {
        g.thud(a.ent!);
        g.S.flags.moved = 1;
      }
      g.sound.ui('place', g.panOf(a.ent!));
    } else {
      d.forget();
      if (!a) g.no(this.why);
    }
  }
  /** the machine in hand, where it would go */
  /** if it will not quite go there, then the nearest place that it will */
  private near(put: (x: number, z: number) => Attempt, x: number, z: number): Attempt {
    const a = put(x, z),
      e = a.ent,
      k = e && MACHINES[e.type].kind;
    if (a.ok || !e || k === 'drill' || k === 'term' || e.self || e.def?.golden || /^There are/.test(a.why || '')) return a;
    const p = this.g.desk!.plot;
    for (const [i, j] of AROUND) {
      const X = snap(x) + i,
        Z = snap(z) + j;
      if (spot(p, { ...e, x: X, z: Z })) continue;
      const b = put(X, Z);
      if (b.ok) return b;
    }
    return put(x, z);
  }
  private ghost(px: number, py: number) {
    const g = this.g,
      d = g.desk,
      c = g.armed;
    if (!d || !c) return;
    const f = this.floor(px, py);
    if (!f) return;
    const key = `${c.key},${snap(f[0])},${snap(f[1])},${g.rot},${d.edits},${d.path.length}`;
    if (key === this.ghostKey) {
      this.say(px, py);
      return;
    }
    this.ghostKey = key;
    const put = (x: number, z: number) => d.consider(() => d.place(d.args(c, x, z, g.rot))),
      a = this.near(put, f[0], f[1]),
      p = d.plot,
      on = f[0] > -1 && f[1] > -1 && f[0] < p.w + 1 && f[1] < p.h + 1;
    this.plan = a.ok ? a : null;
    this.why = on ? a.why || '' : '';
    const e = a.ent!;
    g.skip = a.ok ? e.id : null;
    g.ghosts = e
      ? [
          {
            type: e.type,
            x: a.ok ? e.x : snap(e.x),
            z: a.ok ? e.z : snap(e.z),
            rot: e.rot,
            item: e.recipe as ItemId,
            def: e.def as any,
            self: e.self,
            ok: a.ok,
          },
        ]
      : [];
    this.say(px, py);
  }
  private say(px: number, py: number) {
    this.g.ui.note(this.why || null, px, py - 46, true);
  }
  private set(a: Attempt | null, again: boolean) {
    const g = this.g,
      c = g.armed;
    this.ghostKey = '';
    g.ui.note(null);
    this.plan = null;
    if (!c) return;
    if (a?.ok) {
      g.ghosts = [];
      g.skip = null;
      g.putDown(a);
      const next = g.desk?.cards().find((q) => q.key === c.key);
      if (!again || !next || next.left === 0) g.unarm();
      else g.armed = next;
    } else {
      g.desk?.forget();
      g.ghosts = [];
      g.skip = null;
      g.no(this.why);
    }
  }

  /* ------------------------------------------------------------------------ keys */

  private key(e: KeyboardEvent) {
    const g = this.g,
      t = e.target as HTMLElement;
    const k = e.key.toLowerCase();
    /* writing is writing, but Esc is always Esc; and a slider only wants to be slid */
    if (
      t.matches?.('input, textarea') &&
      k !== 'escape' &&
      (!t.matches('[type=range]') || /^(arrow|home|end|page| |tab)/.test(k))
    )
      return;
    const cmd = e.ctrlKey || e.metaKey;
    if (this.busy && k !== 'escape' && (k !== 'r' || cmd)) return;
    if (cmd) {
      if (g.cine || g.ui.sheetOpen || g.ui.titleOpen) return;
      if (k === 'z') {
        e.preventDefault();
        g.ask(e.shiftKey ? 'redo' : 'undo');
      } else if (k === 'y') {
        e.preventDefault();
        g.ask('redo');
      }
      return;
    }
    if (k === 'escape') {
      e.preventDefault();
      if (g.ui.sheetOpen) g.ui.closeSheet();
      else if (g.photo) g.director.photo(false);
      else if (this.busy) this.cancel();
      else if (g.armed) g.unarm();
      else if (g.select) g.pick(null);
      else if (!g.ui.titleOpen) g.back();
      return;
    }
    if (g.ui.sheetOpen || g.ui.titleOpen || e.altKey) return;
    if (g.cine) {
      if (k === ' ' || k === 'enter') {
        e.preventDefault();
        if (!e.repeat) g.ask('skip');
      }
      return;
    }
    if ((k === ' ' || k === 'enter') && t.matches?.('button, [role=button]')) return;
    if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'w', 'a', 's', 'd', '+', '=', '-'].includes(k)) {
      this.keys.add(k);
      if (k.startsWith('arrow')) e.preventDefault();
      return;
    }
    if (e.repeat) return;
    const d = g.desk;
    if (/^[1-9]$/.test(k) && d && !d.sealed) {
      const c = g.tray()[+k - 1];
      if (c) g.arm(g.armed?.key === c.key ? null : c);
      return;
    }
    switch (k) {
      case 'r':
        if (g.armed || this.mode === 'move') {
          g.rot = (g.rot + 1) % 4;
          this.ghostKey = '';
          this.dirty = true;
          g.sound.ui('turn');
        } else if (g.select) g.act('turn');
        else if (g.hover && d?.ent(g.hover)) {
          g.pick(g.hover);
          g.act('turn');
        }
        break;
      case 'delete':
      case 'backspace':
      case 'x':
        if (g.select || g.hover) {
          if (!g.select) g.pick(g.hover);
          g.act('bin');
        }
        break;
      case 'c':
        if (g.select || g.hover) {
          if (!g.select) g.pick(g.hover);
          g.act('copy');
        }
        break;
      case 'e':
      case 'enter': {
        const b = d && (g.select || g.hover);
        if (b && d!.ent(b)?.type === 'box') g.enterBox(b);
        else if (g.ui.wonOpen) g.ask('next');
        else if (!d) {
          const cur = g.current(),
            i = cur ? g.levelsOf(g.worldId).indexOf(cur) : -1;
          if (i >= 0) g.go(i);
        }
        break;
      }
      case 'f':
      case ' ':
        e.preventDefault();
        if (d) g.ask('wind');
        break;
      case 'v':
        g.ask('rates');
        break;
      case 'h':
        g.ask('hint');
        break;
      case 'q':
        if (d && d.level.tiers.length > 1) {
          const T = d.level.tiers;
          g.ask('tier', T[(T.indexOf(g.tier) + 1) % T.length]);
        }
        break;
      case 'p':
        g.director.photo(!g.photo);
        break;
      case 'm':
        g.director.mute();
        break;
    }
  }
}
