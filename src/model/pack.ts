/* Plots, small enough to save or put in a link, and back again.

   A link can be written by anybody, so nothing in one is trusted: every field is checked, every number is
   bounded, and anything that does not hold together is left out. */

import { BELTS, ITEMS, MACHINES, recipeOf, type ItemId, type MachineType } from '../sim/defs.ts';
import { buildPath, relevel } from './path.ts';
import { entById, type Ent, type Link, type Plot } from './types.ts';

type J = any;
const r2 = (v: number) => Math.round(v * 1000) / 1000;

export function pack(p: Plot): J {
  const o: J = { w: p.w, h: p.h, s: p.seq };
  if (p.name) o.n = p.name;
  if (p.golden) o.g = 1;
  if (p.slot) o.o = [p.slot.x, p.slot.z, p.slot.rot];
  if (p.nodes.length) o.m = p.nodes.map((n) => [n.id, n.item, n.rate, n.x, n.z]);
  if (p.rocks.length) o.r = p.rocks.map((r) => [r.x, r.z, r.w, r.h, r.look]);
  o.e = p.ents.map((e) => {
    const q: J = { i: e.id, t: e.type, x: e.x, z: e.z };
    if (e.rot) q.r = e.rot;
    if (e.recipe) q.c = e.recipe;
    if (e.item) q.a = e.item;
    if (e.rate != null) q.q = r2(e.rate * 1e4) / 1e4 === e.rate ? e.rate : e.rate;
    if (e.index != null) q.k = e.index;
    if (e.fixed) q.f = 1;
    if (e.node) q.o = e.node;
    if (e.inMax) q.b = e.inMax;
    if (e.wall != null) q.l = e.wall;
    if (e.name) q.n = e.name;
    if (e.design) q.d = e.design;
    if (e.self) q.s = 1;
    if (e.free) q.u = 1;
    if (e.def && !e.self) q.p = pack(e.def);
    return q;
  });
  o.l = p.links.map((l) => [l.id, l.from, l.to, l.fromPort || 0, l.toPort || 0, l.tier || 1, l.seq, l.way]);
  return o;
}

const num = (v: any, a: number, b: number, d: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d;
const str = (v: any, n: number) => (typeof v === 'string' ? v.slice(0, n) : '');
const has = (o: object, k: any) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);

export function unpack(o: J, depth = 0): Plot | null {
  if (
    !o ||
    typeof o !== 'object' ||
    depth > 9 ||
    !Array.isArray(o.e) ||
    !Array.isArray(o.l) ||
    o.e.length > 400 ||
    o.l.length > 600
  )
    return null;
  const p: Plot = {
    w: num(o.w, 4, 80, 21),
    h: num(o.h, 4, 60, 13),
    seq: Math.floor(num(o.s, 1, 1e6, 100)),
    ents: [],
    links: [],
    nodes: [],
    rocks: [],
  };
  if (o.n) p.name = str(o.n, 40);
  if (o.g) p.golden = true;
  if (Array.isArray(o.o))
    p.slot = { x: num(o.o[0], 0, 80, 17), z: num(o.o[1], 0, 60, 6.5), rot: Math.floor(num(o.o[2], 0, 3, 3)) };
  for (const n of Array.isArray(o.m) ? o.m.slice(0, 60) : [])
    if (Array.isArray(n) && has(ITEMS, n[1]))
      p.nodes.push({
        id: str(n[0], 12),
        item: n[1],
        rate: num(n[2], 5, 960, 30),
        x: num(n[3], 0, 80, 3),
        z: num(n[4], 0, 60, 3),
      });
  for (const r of Array.isArray(o.r) ? o.r.slice(0, 60) : [])
    if (Array.isArray(r))
      p.rocks.push({
        x: num(r[0], 0, 80, 1),
        z: num(r[1], 0, 60, 1),
        w: num(r[2], 0.5, 20, 1),
        h: num(r[3], 0.5, 20, 1),
        look: ['rock', 'tree', 'water', 'ruin'].includes(r[4]) ? r[4] : 'rock',
      });
  const ids = new Set<string>();
  for (const q of o.e) {
    if (!q || typeof q !== 'object' || !has(MACHINES, q.t)) continue;
    const id = str(q.i, 12);
    if (!id || ids.has(id)) continue;
    const type = q.t as MachineType,
      e: Ent = { id, type, x: num(q.x, 0, 80, 1), z: num(q.z, 0, 60, 1), rot: Math.floor(num(q.r, 0, 3, 0)), recipe: null };
    if (q.c && recipeOf(type, str(q.c, 12))) e.recipe = str(q.c, 12);
    if (has(ITEMS, q.a)) e.item = q.a as ItemId;
    if (q.q != null) e.rate = num(q.q, 0, 960, 30);
    if (q.k != null) e.index = Math.floor(num(q.k, 0, 20, 0));
    if (q.f) e.fixed = true;
    if (q.o) e.node = str(q.o, 12);
    if (q.b) e.inMax = Math.floor(num(q.b, 1, 8, 3));
    if (q.l != null) e.wall = Math.floor(num(q.l, 0, 3, 0));
    if (q.n) e.name = str(q.n, 40);
    if (q.d) e.design = str(q.d, 40);
    if (q.u) e.free = true;
    if (type === 'box') {
      if (q.s) {
        if (depth || p.ents.some((x) => x.self)) continue;
        e.self = true;
      } else {
        const d = unpack(q.p, depth + 1);
        if (!d) continue;
        e.def = d;
      }
    }
    if ((type === 'bell' || type === 'source' || type === 'drill') && !e.item) continue;
    ids.add(id);
    p.ents.push(e);
  }
  for (const l of o.l) {
    if (
      !Array.isArray(l) ||
      !Array.isArray(l[7]) ||
      l[7].length < 4 ||
      l[7].length > 400 ||
      l[7].length % 2 ||
      l[7].some((v: any) => typeof v !== 'number' || !Number.isFinite(v) || v < -2 || v > Math.max(p.w, p.h) + 2)
    )
      continue;
    const id = str(l[0], 12),
      from = str(l[1], 12),
      to = str(l[2], 12);
    if (
      !id ||
      ids.has(id) ||
      !entById(p, from) ||
      !entById(p, to) ||
      (from === to && entById(p, from)!.type !== 'junction') /* a ring is what is left of a loop once its way out has gone */
    )
      continue;
    const tier = Math.floor(num(l[5], 1, 3, 1)),
      path = buildPath(l[7]);
    if (!(path.len > 0 && path.len < 400)) continue;
    ids.add(id);
    p.links.push({
      id,
      from,
      to,
      fromPort: Math.floor(num(l[3], 0, 9, 0)),
      toPort: Math.floor(num(l[4], 0, 9, 0)),
      tier,
      cap: BELTS[tier - 1].cap,
      seq: num(l[6], 0, 1e6, 0),
      way: l[7].slice(),
      path,
      length: path.len,
    } as Link);
  }
  relevel(p.links);
  return p;
}

/* ------------------------------------------------------------------------------- links */

const b64 = (u: Uint8Array) => {
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64 = (s: string) => {
  const t = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  const u = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i);
  return u;
};
async function through(u: Uint8Array, s: CompressionStream | DecompressionStream, limit = 2e6): Promise<Uint8Array> {
  const w = s.writable.getWriter();
  void w.write(u as any).catch(() => {});
  void w.close().catch(() => {});
  const r = s.readable.getReader(),
    parts: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await r.read();
    if (done) break;
    n += value.length;
    if (n > limit) {
      void r.cancel();
      throw new Error('too large');
    }
    parts.push(value);
  }
  const out = new Uint8Array(n);
  let k = 0;
  for (const p of parts) {
    out.set(p, k);
    k += p.length;
  }
  return out;
}
export async function toCode(o: J): Promise<string> {
  return b64(await through(new TextEncoder().encode(JSON.stringify(o)), new CompressionStream('deflate-raw')));
}
export async function fromCode(s: string): Promise<J | null> {
  try {
    if (s.length > 200000) return null;
    return JSON.parse(new TextDecoder().decode(await through(unb64(s), new DecompressionStream('deflate-raw'))));
  } catch {
    return null;
  }
}
