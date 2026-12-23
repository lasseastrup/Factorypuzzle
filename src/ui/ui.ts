/* Everything on the glass between the player and the world. It holds no rules: it is told what is so and
   says what was pressed. */

import { ITEMS, type ItemId } from '../sim/defs.ts';
import type { TrayCard } from '../game/desk.ts';
import { footprint, type Plot } from '../model/types.ts';
import type { Icons } from '../render/icons.ts';
import { framed, h, icon, jewel, set, svg, type Kid } from './dom.ts';
import { aside, over, type Edges } from './aside.ts';

export interface DialInfo {
  item: ItemId;
  want: number;
  free?: boolean;
}
export interface TagInfo {
  id: string;
  title: string;
  pct?: string;
  state?: string;
  bad?: boolean;
  io?: { item: ItemId; got: number; want: number; out?: boolean; low?: boolean; stuck?: boolean }[];
  /** something worth knowing, until it is known */
  tip?: string;
  recipes?: { id: string; label: string; on: boolean }[];
  acts: { k: string; icon: string; label: string; on?: boolean }[];
  tiers?: { list: number[]; on: number };
}
export interface LabelInfo {
  i: number;
  title: string;
  folio: string;
  jewels: [boolean, boolean, boolean] | null;
  next?: boolean;
  lock?: boolean;
}
export interface WonInfo {
  title: string;
  line: string;
  rows: { label: string; got: string; par: string; on: boolean; fresh?: boolean }[];
  next: string | null;
  again?: string;
}
export type Handler = (k: string, v?: any, e?: Event) => void;

const f1 = (v: number) => (Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1));
export const fmt = f1;
/** a box as it would be drawn on paper, for telling one from another */
const COLOURS: Partial<Record<string, string>> = {
  drill: '#b98432',
  furnace: '#a5452e',
  press: '#3f6f9c',
  mill: '#5d8a4c',
  lathe: '#7a5a9a',
  bench: '#c79a3c',
  crucible: '#3b9a93',
  tumbler: '#8a6f55',
  loom: '#a87fd0',
  box: '#d9a044',
};
function schematic(p: Plot): SVGElement {
  const S = (x: number, z: number, w: number, h: number, c: string, r = 0.5) =>
    `<rect x="${x - w / 2}" y="${z - h / 2}" width="${w}" height="${h}" rx="${r}" fill="${c}"/>`;
  let g = `<rect x="-1.1" y="-1.1" width="${p.w + 2.2}" height="${p.h + 2.2}" rx="1.4" fill="#7a4726"/><rect width="${p.w}" height="${p.h}" rx=".5" fill="#efe2c6"/>`;
  for (const l of p.links) {
    let d = '';
    for (let i = 0; i < l.path.n; i += 3) d += `${i ? 'L' : 'M'}${l.path.x[i].toFixed(1)} ${l.path.z[i].toFixed(1)}`;
    g += `<path d="${d}L${l.path.x[l.path.n - 1].toFixed(1)} ${l.path.z[l.path.n - 1].toFixed(1)}" fill="none" stroke="#3a3530" stroke-width=".9" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  for (const e of p.ents) {
    const f = footprint(e);
    g +=
      e.type === 'junction'
        ? `<circle cx="${e.x}" cy="${e.z}" r=".8" fill="#b98432"/>`
        : e.type === 'termIn' || e.type === 'termOut'
          ? `<circle cx="${e.x}" cy="${e.z}" r="1.15" fill="#d9a044" stroke="#7a4726" stroke-width=".4"/>`
          : S(e.x, e.z, f.w, f.h, COLOURS[e.type] || '#777');
  }
  return svg(`-1.6 -1.6 ${p.w + 3.2} ${p.h + 3.2}`, g);
}

export class UI {
  el: HTMLElement;
  icons: Icons;
  on: Handler = () => {};
  /** where the page lies behind the glass, if there is one. The game knows */
  leaf: () => Edges | null = () => null;
  private left: HTMLElement;
  private right: HTMLElement;
  private nm: HTMLElement;
  private dl: HTMLElement;
  private foot: HTMLElement;
  private tray: HTMLElement;
  private belts: HTMLElement;
  private sayEl: HTMLElement;
  private skipEl: HTMLElement;
  private noteEl: HTMLElement;
  private toastEl: HTMLElement;
  tagEl: HTMLElement;
  private labEl: HTMLElement;
  private rateEl: HTMLElement;
  private wonEl: HTMLElement;
  private placard: HTMLElement;
  private titleEl: HTMLElement;
  private fanEl: HTMLElement;
  private handEl: HTMLElement;
  private photoEl: HTMLElement;
  private credEl: HTMLElement;
  private btn: Record<string, HTMLButtonElement> = {};
  private rib = 0;
  private infoEl = h('div.info.num.hide');
  private infoKey = '';
  private infoOf = '';
  private infoT = 0;
  private list: TrayCard[] = [];
  private dials: { box: HTMLElement; got: HTMLElement; ticks: SVGLineElement[]; lit: number; free: boolean }[] = [];
  private seen = new Set<string>();
  private cardEls = new Map<string, HTMLElement>();
  private labs: HTMLElement[] = [];
  private rates: HTMLElement[] = [];
  private toastT = 0;
  private armed: string | null = null;
  private tagKey = '';
  private seat = '';
  private room: Edges | null = null;
  private cardKey = '';
  sheetOpen: HTMLElement | null = null;
  touch = matchMedia('(hover: none)').matches;

  constructor(host: HTMLElement, icons: Icons) {
    this.icons = icons;
    const B = (k: string, ic: string, tip: string, cls = '') =>
      (this.btn[k] = h(
        'button.rb' + cls,
        { onclick: (e: Event) => this.on(k, null, e), 'aria-label': tip, type: 'button' },
        icon(ic),
        h('span.tip', null, tip),
      ) as HTMLButtonElement);
    this.nm = h('div.name.num');
    this.left = h('div.corner.l.hide', null, B('home', 'back', 'Step back'), this.nm);
    this.right = h(
      'div.corner.r.hide',
      null,
      B('undo', 'undo', 'Undo'),
      B('redo', 'redo', 'Redo', '.opt'),
      B('wind', 'wind', 'Wind the clock on'),
      B('rates', 'gauge', 'Show rates', '.opt'),
      B('hint', 'lamp', 'A hint'),
      B('menu', 'gear', 'Everything else'),
    );
    this.dl = h('div.dials.num.hide');
    this.tray = h('div.tray', { role: 'toolbar', 'aria-label': 'Machines' });
    this.belts = h('div.belts.num', { role: 'radiogroup', 'aria-label': 'Belt grade' });
    this.foot = h('div.foot.hide', null, this.tray, this.belts);
    this.sayEl = h('div.say', { 'aria-live': 'polite' });
    this.skipEl = h('button.skip.hide', { onclick: () => this.on('skip') }, 'Skip');
    this.noteEl = h('div.note.hide');
    this.toastEl = h('div.toast.hide', { role: 'status' });
    this.tagEl = h('div.tag.num.hide');
    this.labEl = h('div.hide');
    this.rateEl = h('div.num');
    this.wonEl = h('div.won.num.hide');
    this.placard = h('div.placard.hide');
    this.titleEl = h('div.title.hide');
    this.fanEl = h('div.fan.num.hide');
    this.handEl = h('div.hand.hide', null, icon('hand'));
    this.photoEl = h('div.photo.hide');
    this.credEl = h('div.credits.hide');
    this.labEl.style.cssText = this.rateEl.style.cssText = 'position:absolute;inset:0;pointer-events:none';
    this.el = h('div', { id: 'ui' });
    this.el.append(
      this.labEl,
      this.rateEl,
      this.placard,
      this.left,
      this.right,
      this.dl,
      this.sayEl,
      this.foot,
      this.wonEl,
      this.tagEl,
      this.fanEl,
      this.infoEl,
      this.noteEl,
      this.toastEl,
      this.handEl,
      this.credEl,
      this.titleEl,
      this.photoEl,
      this.skipEl,
    );
    host.append(this.el);
  }
  world(id: string) {
    document.documentElement.dataset.world = id;
  }
  scale(k: number) {
    this.k = k;
    document.documentElement.style.setProperty('--k', String(k));
    if (this.dials.length) this.fitDials();
    if (this.list.length) this.measure();
  }
  private k = 1;
  hud(o: { page?: boolean; menu?: boolean; tray?: boolean; labels?: boolean }) {
    this.left.classList.toggle('hide', !o.page && !o.labels);
    this.dl.classList.toggle('hide', !o.page);
    this.foot.classList.toggle('hide', !o.tray);
    this.labEl.classList.toggle('hide', !o.labels);
    this.right.classList.toggle('hide', !o.menu && !o.page);
    for (const k of ['undo', 'redo', 'wind', 'rates', 'hint']) this.btn[k].style.display = o.page ? '' : 'none';
    this.nm.style.display = o.page ? '' : 'none';
    if (!o.page) {
      this.tag(null);
      this.note(null);
      this.closeFan();
    }
    if (!o.tray) this.info(null);
  }
  btns(o: { undo?: boolean; redo?: boolean; rates?: boolean; wind?: boolean; hint?: boolean; home?: boolean }) {
    if (o.undo != null) this.btn.undo.disabled = !o.undo;
    if (o.redo != null) this.btn.redo.disabled = !o.redo;
    if (o.rates != null) this.btn.rates.classList.toggle('on', o.rates);
    if (o.wind != null) this.btn.wind.classList.toggle('on', o.wind);
    if (o.hint != null) this.btn.hint.classList.toggle('on', o.hint);
    if (o.home != null) this.btn.home.disabled = !o.home;
  }

  nudge(k: string, on: boolean) {
    this.btn[k].classList.toggle('nudge', on);
  }
  /** point at a grade of belt until one is chosen */
  nudgeBelt(t: number) {
    this.wants = t;
    this.belts.querySelectorAll('button').forEach((b) => b.classList.toggle('nudge', b.classList.contains('t' + t)));
  }
  private wants = 0;

  /* ------------------------------------------------------------------------ a page */

  /** what stands in the corner. A narrow screen gets the short way of saying where this is */
  page(folio: string, title: string, law?: string, brief = folio) {
    this.nm.classList.toggle('long', title.length > 12);
    set(
      this.nm,
      h('span.up', null, h('span.full', null, folio), h('span.brief', null, brief)),
      h('b', null, title),
      law ? h('i', null, law) : null,
    );
  }
  setDials(list: DialInfo[]) {
    this.dials = [];
    set(
      this.dl,
      list.map((d) => {
        const n = Math.max(1, Math.round(d.want / 5)),
          R = 24.4,
          few = n <= 36;
        let g = '',
          poly = '';
        if (!d.free) {
          for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2 - Math.PI / 2,
              r0 = few ? 20.6 : 21.6;
            g += `<line x1="${27 + Math.cos(a) * r0}" y1="${27 + Math.sin(a) * r0}" x2="${27 + Math.cos(a) * R}" y2="${27 + Math.sin(a) * R}"/>`;
            const q = 20;
            poly += `${i ? 'L' : 'M'}${27 + Math.cos(a) * q} ${27 + Math.sin(a) * q}`;
          }
        } else
          for (let i = 0; i < 90; i++) {
            const a = i * 2.39996323,
              r = 24.5 * Math.sqrt((i + 0.5) / 90);
            g += `<circle cx="${27 + Math.cos(a) * r}" cy="${27 + Math.sin(a) * r}" r="1" fill="currentColor" opacity=".25"/>`;
          }
        const s = svg('0 0 54 54', `${poly ? `<path class="poly" d="${poly}Z"/>` : ''}${g}`),
          got = h('b'),
          box = h(
            'div.dial',
            { title: ITEMS[d.item].name },
            h('div.face', null, s, h('img', { src: this.icons.item(d.item), alt: '' })),
            h('div.t', null, got, h('small', null, `${ITEMS[d.item].plural} a minute`)),
          );
        this.dials.push({ box, got, ticks: [...s.querySelectorAll('line')] as any, lit: -1, free: !!d.free });
        return box;
      }),
    );
    this.fitDials();
  }
  /** if there is no room for the bells between the name and the buttons, they go underneath */
  fitDials() {
    this.lift();
    if (this.wonOpen) this.el.style.setProperty('--won', this.wonEl.offsetHeight + 'px');
    const w = this.dials.reduce((a, d) => a + (d.free ? 66 + 180 * this.k : 66 + 110 * this.k), 0),
      n = innerWidth,
      side = Math.max(this.nm.offsetWidth + 80, n < 620 ? 0 : 300);
    const low = n >= 620 && w / 2 > n / 2 - side - 10;
    this.dl.classList.toggle('low', low);
    this.nm.classList.toggle('short', low && w / 2 > n / 2 - 250);
  }
  dial(i: number, got: number, want: number, lit: number, ok: boolean) {
    const d = this.dials[i];
    if (!d) return;
    const k = d.free ? got.toFixed(4) : f1(got),
      t = `${k}|${ok}`;
    if (d.got.dataset.k !== t) {
      d.got.dataset.k = t;
      set(d.got, k, h('span', null, ' / ' + (d.free ? want.toFixed(4) : f1(want))));
      d.box.classList.toggle('ok', ok);
    }
    if (d.lit !== lit) {
      d.ticks.forEach((l, j) => l.classList.toggle('lit', j < lit));
      d.box.classList.toggle('shut', d.ticks.length > 0 && lit >= d.ticks.length);
      d.lit = lit;
    }
  }
  cards(list: TrayCard[], tiers: number[], tier: number, force = false) {
    const key = list.map((c) => `${c.key}:${c.left}:${c.count}:${c.unmet}`).join() + '|' + tiers + tier;
    if (key === this.cardKey && !force) return;
    this.cardKey = key;
    let fresh = 0;
    this.list = list;
    this.cardEls.clear();
    set(
      this.tray,
      list.map((c, i) => {
        const isNew = !this.seen.has(c.key);
        this.seen.add(c.key);
        const off = c.left === 0;
        const e = h(
          'button.card' + (off ? '.none' : '') + (isNew ? '.new' : ''),
          {
            type: 'button',
            style: isNew ? `animation-delay:${0.08 * fresh++}s` : '',
            'aria-label': c.name + (c.note ? ', ' + c.note : ''),
            'aria-pressed': this.armed === c.key,
            onpointerenter: (ev: PointerEvent) => {
              if (ev.pointerType === 'mouse' && !ev.buttons) this.info(c, 260);
            },
            onpointerleave: (ev: PointerEvent) => {
              if (ev.pointerType === 'mouse') this.info(null);
            },
            onfocus: (ev: Event) => {
              if ((ev.target as HTMLElement).matches(':focus-visible')) this.info(c);
            },
            /* only its own words go with it, and those of what is held in the hand stay */
            onblur: () => {
              if (this.infoOf === c.key && !(this.touch && this.armed === c.key)) this.info(null);
            },
            onpointerdown: (ev: PointerEvent) => {
              if (ev.button === 0) this.on('card', c, ev);
            },
            onclick: (ev: MouseEvent) => {
              if (ev.detail === 0) this.on('cardkey', c, ev);
            },
          },
          this.ribbon(c),
          c.design && c.def
            ? h('span.sch', null, schematic(c.def))
            : h('img', {
                src:
                  c.self || c.fold
                    ? this.icons.gold()
                    : c.type === 'bench' && c.recipe
                      ? this.icons.machine(c.type, c.recipe)
                      : this.icons.machine(c.type),
                alt: '',
                draggable: 'false',
              }),
          i < 9 ? h('kbd', null, String(i + 1)) : null,
          c.left != null && c.left > 0 && !c.fold && !c.self
            ? h('span.left', null, String(c.left))
            : c.count
              ? h('span.left', null, '×' + c.count)
              : null,
          h('b', null, c.name.length > 13 ? c.name.slice(0, 12) + '…' : c.name),
          c.note ? h('small', null, c.note) : null,
        );
        e.classList.toggle('on', this.armed === c.key);
        this.cardEls.set(c.key, e);
        return e;
      }),
    );
    this.belts.style.display = tiers.length > 1 ? '' : 'none';
    set(
      this.belts,
      tiers.map((t) =>
        h(
          `button.t${t}` + (t === tier ? '.on' : this.wants === t ? '.nudge' : ''),
          {
            type: 'button',
            role: 'radio',
            'aria-checked': t === tier,
            'aria-label': `Belt grade ${t}: up to ${[60, 120, 240][t - 1]} a minute`,
            onclick: () => this.on('tier', t),
          },
          h('i'),
          String([60, 120, 240][t - 1]),
        ),
      ),
    );
    this.measure();
  }
  /** how far the tray reaches up, with whatever is written over the cards that are new */
  private measure() {
    const r = [...this.tray.querySelectorAll('.rib')] as HTMLElement[];
    this.rib = r.length ? Math.max(...r.map((e) => e.offsetHeight)) + 9 : 0;
    this.el.style.setProperty('--rib', this.rib + 'px');
    this.lift();
  }
  private amounts(r: Partial<Record<ItemId, number>>) {
    /* a number stays with its picture, wherever the line is broken */
    return Object.keys(r).map((i) =>
      h(
        'span.am',
        null,
        h('img', { src: this.icons.item(i as ItemId), alt: ITEMS[i as ItemId].name }),
        h('span', null, String(r[i as ItemId])),
      ),
    );
  }
  /** over the card of something that has not been used yet: what it does, in as little as possible */
  private ribbon(c: TrayCard): HTMLElement | null {
    if (!c.unmet || c.left === 0) return null;
    const r = c.does?.[0];
    if (c.share?.length) return h('span.rib', null, c.share.map((s) => s.replace(/(\.\d\d)\d+\u2026?$/, '$1')).join(' + '));
    return r ? h('span.rib', null, this.amounts(r.in), icon('next'), this.amounts(r.out)) : null;
  }
  /** the room beside the page, if this is a phone held sideways */
  private strip(): Edges | null {
    const T = this.tray.getBoundingClientRect(),
      B = this.belts.getBoundingClientRect(),
      R = this.right,
      F = this.foot;
    return aside(
      innerHeight,
      [R.offsetLeft, R.offsetTop, R.offsetLeft + R.offsetWidth, R.offsetTop + R.offsetHeight],
      this.leaf(),
      F.classList.contains('hide')
        ? []
        : ([
            [T.left + 6, T.top + 58, T.right - 6, T.bottom - 4],
            [B.left, B.top, B.right, B.bottom],
          ].filter((q) => q[2] > q[0]) as Edges[]),
      F.offsetTop + F.offsetHeight,
      this.k,
    );
  }
  /** What a machine takes and gives: beside the page if there is room there, or else over its card. Nobody can take a finger
      off a card the way a mouse leaves one, so on a phone it goes when the page is touched, and by itself when it has been
      read, if it is in the way. */
  info(c: TrayCard | null, wait = 0) {
    clearTimeout(this.infoT);
    if (!c) {
      this.infoEl.classList.add('hide');
      this.foot.classList.remove('dim');
      this.el.style.setProperty('--info', '0px');
      this.infoKey = this.infoOf = '';
      return;
    }
    if (wait) {
      this.infoT = window.setTimeout(() => this.info(c), wait);
      return;
    }
    const at = this.cardEls.get(c.key)?.getBoundingClientRect();
    if (!at) return;
    const k = c.key + (c.left ?? '');
    this.infoOf = c.key;
    if (this.infoKey !== k) {
      this.infoKey = k;
      const rows =
        c.type === 'drill'
          ? [h('div.rc', null, 'Whatever the seam gives.')]
          : c.share?.length
            ? [h('div.rc', null, `In at one side. Out again as ${c.share.join(' and ')}.`)]
            : (c.does || []).map((r) =>
                h('div.rc', null, this.amounts(r.in), icon('next'), this.amounts(r.out), h('em', null, 'a minute')),
              );
      set(
        this.infoEl,
        h('h4', null, c.name, c.note ? h('i', null, c.note) : null),
        rows,
        c.blurb && c.type !== 'drill'
          ? h(
              'p',
              null,
              c.type === 'box' && !c.design && !c.share
                ? 'A small plot of its own. Build in it once, and use it as often as you like.'
                : c.blurb,
            )
          : null,
      );
    }
    const E = this.infoEl,
      S = E.style,
      s = this.strip();
    E.classList.remove('hide');
    E.classList.toggle('side', !!s);
    this.foot.classList.toggle('dim', !!s);
    if (s) {
      Object.assign(S, { left: '', right: innerWidth - s[2] + 'px', top: s[1] + 'px', bottom: '', width: s[2] - s[0] + 'px' });
      E.classList.remove('brief');
      E.classList.toggle('brief', E.offsetHeight > s[3] - s[1]);
      this.el.style.setProperty('--info', '0px');
    } else {
      /* over the page it says as little as it can: what has been used before needs no more introduction */
      E.classList.toggle('brief', this.touch && !c.unmet && !!c.does?.length);
      Object.assign(S, { right: '', top: '', width: '', bottom: innerHeight - at.top + 14 + 'px' });
      const w = E.offsetWidth / 2 + 8;
      S.left = Math.max(w, Math.min(innerWidth - w, at.left + at.width / 2)) + 'px';
      this.el.style.setProperty('--info', E.offsetHeight + (c.key === this.armed ? 24 : 12) + 'px');
    }
    if (this.touch) {
      const p = this.leaf(),
        q = E.getBoundingClientRect();
      if (p && over(p, [q.left, q.top, q.right, q.bottom]) > 0)
        this.infoT = window.setTimeout(() => this.info(null), 1900 + E.textContent!.length * 38);
    }
  }
  /** the glass has another shape now, and whatever is open has to find its place again */
  turned() {
    this.seat = '';
    const c = this.infoOf && this.list.find((q) => q.key === this.infoOf);
    if (c) this.info(c);
  }
  /** the words sit just above the tray, however tall it is */
  lift() {
    const p = this.photoEl;
    this.el.style.setProperty('--foot', (p && !p.classList.contains('hide') ? p.offsetHeight : this.foot.offsetHeight) + 'px');
  }
  forgetCards() {
    this.seen.clear();
    this.cardKey = '';
  }
  arm(key: string | null) {
    this.armed = key;
    for (const [k, e] of this.cardEls) {
      e.classList.toggle('on', k === key);
      e.setAttribute('aria-pressed', String(k === key));
    }
    if (this.touch) this.info(key ? this.list.find((c) => c.key === key) || null : null);
  }
  point(key: string | null) {
    for (const [k, e] of this.cardEls) e.classList.toggle('point', k === key);
  }
  cardAt(key: string) {
    return this.cardEls.get(key)?.getBoundingClientRect() || null;
  }
  /** how much of the window the page may use */
  insets() {
    const f = this.foot.getBoundingClientRect(),
      n = innerWidth < 620;
    return {
      top: n ? 72 + Math.max(50, this.dl.offsetHeight) : innerHeight < 520 ? 62 : this.dl.classList.contains('low') ? 142 : 84,
      bottom: Math.max(innerHeight < 520 ? 96 : 134, f.height + 26) + (innerHeight < 520 ? 0 : this.rib),
      side: n ? 8 : 26,
    };
  }

  /* ------------------------------------------------------------------------ small talk */

  /** `at` is the ground the thing stands on, left, right and front, so that its card does not have to stand there too */
  tag(t: TagInfo | null, x = 0, y = 0, at?: [number, number, number]) {
    if (!t) {
      if (this.tagKey && !this.infoOf) this.foot.classList.remove('dim');
      this.tagEl.classList.add('hide');
      this.tagKey = this.seat = '';
      return;
    }
    const key = JSON.stringify(t);
    let other = key !== this.tagKey;
    if (other) {
      this.tagKey = key;
      set(
        this.tagEl,
        h('h4', null, t.title, t.pct ? h('span.pc', null, t.pct) : null),
        t.state ? h('div.st' + (t.bad ? '.bad' : ''), null, t.state) : null,
        t.recipes?.length
          ? h(
              'div.recs',
              null,
              t.recipes.map((r) =>
                h(
                  'button' + (r.on ? '.on' : ''),
                  { type: 'button', onclick: () => this.on('recipe', r.id) },
                  h('img', { src: this.icons.item(r.id as ItemId), alt: '' }),
                  r.label,
                ),
              ),
            )
          : null,
        t.io?.length
          ? h(
              'div.io',
              null,
              t.io.map((r) =>
                h(
                  'div.ln' + (r.low ? '.short' : ''),
                  null,
                  h('img', { src: this.icons.item(r.item), alt: ITEMS[r.item].name }),
                  h(
                    'div',
                    null,
                    h('span', null, ITEMS[r.item].name),
                    h(
                      'div.bar',
                      null,
                      h('i' + (r.low ? '.lo' : ''), { style: `width:${Math.min(100, (r.got / Math.max(1e-6, r.want)) * 100)}%` }),
                    ),
                  ),
                  h(
                    'span' + (r.stuck ? '.stuck' : ''),
                    null,
                    h('em', null, r.out ? '→ ' : ''),
                    f1(r.got),
                    h('em', null, ' / ' + f1(r.want)),
                  ),
                ),
              ),
            )
          : null,
        t.tip ? h('div.tip2', null, t.tip) : null,
        t.tiers
          ? h(
              'div.belts',
              { style: 'box-shadow:none;margin-bottom:8px' },
              t.tiers.list.map((n) =>
                h(
                  `button.t${n}` + (n === t.tiers!.on ? '.on' : ''),
                  { type: 'button', style: 'flex:1', onclick: () => this.on('retier', n) },
                  h('i'),
                  String([60, 120, 240][n - 1]),
                ),
              ),
            )
          : null,
        t.acts.length
          ? h(
              'div.acts',
              null,
              t.acts.map((a) =>
                h(
                  'button' + (a.k === 'bin' ? '.del' : ''),
                  { type: 'button', onclick: () => this.on('act', a.k) },
                  icon(a.icon),
                  a.label,
                ),
              ),
            )
          : null,
      );
    }
    this.tagEl.classList.remove('hide');
    /* on a phone held sideways it has a place of its own beside the page, unless what it is about is standing there. The
       place is measured when it opens, and again when the glass is turned, but not while the page is being moved about */
    const C = this.tagEl.classList;
    if (this.seat !== t.id) {
      other = true;
      this.seat = t.id;
      this.room = this.strip();
      this.foot.classList.toggle('dim', !!this.room);
      C.toggle('low', !!this.room);
      C.remove('tight');
      this.tagEl.style.width = this.room ? this.room[2] - this.room[0] + 'px' : '';
    }
    const S = this.room,
      [a, b] = at || [x - 24, x + 24],
      side = !!S && (b < S[0] || a > S[2]);
    if (S && other && this.tagEl.offsetHeight > S[3] - S[1]) C.add('tight');
    C.toggle('side', side);
    this.tagEl.style.right = side ? innerWidth - S![2] + 'px' : '';
    if (side) {
      this.tagEl.style.left = '';
      this.tagEl.style.top = S![1] + 'px';
      return;
    }
    const w = this.tagEl.offsetWidth,
      hh = this.tagEl.offsetHeight,
      D = this.dl.getBoundingClientRect(),
      /* nor over the dials, which are what it is all about */
      roof = Math.max(70, D.right > x - w / 2 && D.left < x + w / 2 ? D.bottom + 8 : 0),
      below = y - hh < roof,
      sill = Math.min(innerHeight, this.foot.getBoundingClientRect().top) - 8;
    this.tagEl.classList.toggle('below', below);
    let top = below ? Math.min(innerHeight - hh - 8, y + 60) : y - 10;
    /* no room above it: in front of it, then, or beside it */
    if (below && at) {
      const [l, r, f] = at;
      if (f + 14 + hh <= sill) top = f + 14;
      else if (r + 14 + w <= innerWidth - 8 || l - 14 - w >= 8) {
        x = r + 14 + w <= innerWidth - 8 ? r + 14 + w / 2 : l - 14 - w / 2;
        top = Math.max(roof, Math.min(sill - hh, (y + f - hh) / 2));
      }
    }
    this.tagEl.style.left = Math.max(w / 2 + 8, Math.min(innerWidth - w / 2 - 8, x)) + 'px';
    this.tagEl.style.top = top + 'px';
  }
  note(text: string | null, x = 0, y = 0, bad = false) {
    if (!text) {
      this.noteEl.classList.add('hide');
      return;
    }
    if (this.noteEl.textContent !== text) this.noteEl.textContent = text;
    this.noteEl.classList.toggle('no', bad);
    this.noteEl.classList.remove('hide');
    const w = this.noteEl.offsetWidth / 2 + 6;
    this.noteEl.style.left = Math.max(w, Math.min(innerWidth - w, x)) + 'px';
    this.noteEl.style.top = Math.max(40, y) + 'px';
  }
  toast(text: string | null, bad = false, ms = 2600) {
    if (!text) {
      this.toastEl.classList.add('hide');
      return;
    }
    this.toastEl.textContent = text;
    /* under whatever is at the top, if it is in the way there */
    const n = innerWidth < 620,
      flat = innerHeight < 520,
      half = this.toastEl.offsetWidth / 2,
      foot = (e: HTMLElement) => {
        const r = e.getBoundingClientRect();
        return !e.classList.contains('hide') && r.right > innerWidth / 2 - half && r.left < innerWidth / 2 + half
          ? e.offsetTop + e.offsetHeight
          : 0;
      },
      P = foot(this.placard);
    this.toastEl.style.top = (P ? P + 12 : Math.max(n ? 126 : flat ? 66 : 92, foot(this.dl) + (n ? 12 : flat ? 10 : 30))) + 'px';
    this.toastEl.classList.toggle('no', bad);
    this.toastEl.classList.remove('hide');
    clearTimeout(this.toastT);
    this.toastT = window.setTimeout(() => this.toastEl.classList.add('hide'), ms + text.length * 22);
  }
  say(text: string | null, cls = '') {
    if (!text) {
      this.sayEl.classList.add('bye');
      return;
    }
    const keep = this.sayStyle;
    this.sayEl.className = `say ${keep} ${cls}`;
    set(this.sayEl, h('span', null, text));
  }
  sayStyle = '';
  skip(on: boolean) {
    this.skipEl.classList.toggle('hide', !on);
  }
  hand(x: number | null, y = 0) {
    if (x == null) this.handEl.classList.add('hide');
    else {
      this.handEl.classList.remove('hide');
      this.handEl.style.left = x + 'px';
      this.handEl.style.top = y + 'px';
    }
  }
  fan(cards: TrayCard[], x: number, y: number) {
    this.closeFan();
    if (!cards.length) return;
    set(
      this.fanEl,
      cards.map((c, i) =>
        h(
          'button.card',
          {
            type: 'button',
            style: `animation-delay:${i * 0.04}s`,
            onclick: () => {
              this.closeFan();
              this.on('fan', c);
            },
          },
          h('img', { src: this.icons.machine(c.type, c.type === 'bench' ? c.recipe : null), alt: '' }),
          h('b', null, c.name),
        ),
      ),
    );
    this.fanEl.classList.remove('hide');
    const w = cards.length * 41 + 10;
    this.fanEl.style.left = Math.max(w, Math.min(innerWidth - w, x)) + 'px';
    this.fanEl.style.top = Math.max(130, Math.min(innerHeight - 170, y)) + 'px';
  }
  closeFan() {
    this.fanEl.classList.add('hide');
  }
  get fanOpen() {
    return !this.fanEl.classList.contains('hide');
  }

  private portEls: HTMLElement[] = [];
  /** small writing at the ways in and out of a folded page */
  ports(list: { x: number; y: number; text: string }[]) {
    while (this.portEls.length < list.length) {
      const e = h('div.port');
      this.rateEl.append(e);
      this.portEls.push(e);
    }
    this.portEls.forEach((e, i) => {
      const r = list[i];
      e.style.display = r ? '' : 'none';
      if (!r) return;
      if (e.textContent !== r.text) {
        e.textContent = r.text;
        e.classList.toggle('in', r.text === 'in');
      }
      e.style.left = r.x + 'px';
      e.style.top = r.y + 'px';
    });
  }
  setRates(list: { x: number; y: number; item?: ItemId | null; text: string; cls?: string }[]) {
    while (this.rates.length < list.length) {
      const e = h('div.rate');
      this.rateEl.append(e);
      this.rates.push(e);
    }
    this.rates.forEach((e, i) => {
      const r = list[i];
      if (!r) {
        e.style.display = 'none';
        return;
      }
      e.style.display = '';
      const k = `${r.item}|${r.text}|${r.cls}`;
      if (e.dataset.k !== k) {
        e.dataset.k = k;
        e.className = 'rate ' + (r.cls || '');
        set(e, r.item ? h('img', { src: this.icons.item(r.item), alt: '' }) : null, r.text);
      }
      e.style.left = r.x + 'px';
      e.style.top = r.y + 'px';
    });
  }

  /* ------------------------------------------------------------------------ from further away */

  setPlacard(over: string | null, title = '', sub = '') {
    this.placard.classList.toggle('hide', !over && !title);
    if (over || title)
      set(this.placard, over ? h('span.up', null, over) : null, h('b', null, title), sub ? h('i', null, sub) : null);
  }
  labels(list: LabelInfo[]) {
    set(
      this.labEl,
      (this.labs = list.map((l) =>
        h(
          'div.lab' + (l.lock ? '.lock' : '') + (l.next ? '.next' : ''),
          {
            role: 'button',
            tabindex: l.lock ? null : '0',
            style: 'pointer-events:auto',
            onclick: () => this.on('go', l.i),
            onkeydown: (e: KeyboardEvent) => {
              if (e.key === 'Enter') this.on('go', l.i);
            },
          },
          h('span.up', null, l.folio),
          h('b', null, l.title),
          l.jewels
            ? h(
                'span.js',
                null,
                l.jewels.map((j) => jewel(j, 15)),
              )
            : null,
        ),
      )),
    );
  }
  labelAt(i: number, x: number, y: number, on: boolean) {
    const e = this.labs[i];
    if (!e) return;
    e.style.left = x + 'px';
    e.style.top = y + 'px';
    e.style.visibility = on ? '' : 'hidden';
  }

  /* ------------------------------------------------------------------------ finished */

  won(w: WonInfo | null) {
    this.el.classList.toggle('carded', !!w);
    if (!w) {
      this.wonEl.classList.add('hide');
      return;
    }
    this.toast(null);
    set(
      this.wonEl,
      h('div', null, h('h3', null, w.title), h('p', null, w.line)),
      h(
        'div.js3',
        null,
        w.rows.map((r, i) => {
          const j = jewel(r.on, 34);
          (j as any).style.animationDelay = `${0.35 + i * 0.18}s`;
          return h('div', null, j, h('b', null, r.got, h('em', null, ' / ' + r.par)), h('small', null, r.label));
        }),
      ),
      h(
        'div',
        { style: 'display:flex;gap:8px' },
        h('button.go.ghost', { type: 'button', onclick: () => this.on('stay') }, w.again || 'Stay'),
        w.next ? h('button.go', { type: 'button', onclick: () => this.on('next') }, w.next, icon('next', 20)) : null,
      ),
    );
    this.el.style.setProperty('--won', this.wonEl.offsetHeight + 'px');
    this.wonEl.classList.remove('hide');
  }
  get wonOpen() {
    return !this.wonEl.classList.contains('hide');
  }

  /* ------------------------------------------------------------------------ the cover */

  /** The word, set out with a compass and a straightedge. */
  title(o: { sub: string; begin: string; note?: string; more?: { k: string; label: string }[]; quick?: boolean } | null) {
    if (!o) {
      this.titleEl.classList.add('hide');
      return;
    }
    this.titleEl.classList.toggle('quick', !!o.quick);
    set(
      this.titleEl,
      wordmark(),
      h('p', null, o.sub),
      h(
        'div.bs',
        null,
        h('button.go', { type: 'button', onclick: () => this.on('begin') }, o.begin),
        (o.more || []).map((m) => h('button.go.ghost', { type: 'button', onclick: () => this.on(m.k) }, m.label)),
      ),
      o.note ? h('small.forgetful', null, o.note) : null,
    );
    this.titleEl.classList.remove('hide');
  }
  get titleOpen() {
    return !this.titleEl.classList.contains('hide');
  }

  /* ------------------------------------------------------------------------ sheets */

  sheet(title: string, sub: string, body: Kid[], wide = false, onClose?: () => void) {
    this.closeSheet();
    this.toast(null);
    this.note(null);
    const close = () => {
      this.closeSheet();
      onClose?.();
    };
    const v = h(
      'div.veil',
      {
        onpointerdown: (e: Event) => {
          if (e.target === v) close();
        },
      },
      h(
        'div.sheet' + (wide ? '.wide' : ''),
        { role: 'dialog', 'aria-label': title, 'aria-modal': 'true' },
        h('button.rb.x', { type: 'button', 'aria-label': 'Close', onclick: close }, icon('close')),
        h('h2', null, title),
        sub ? h('p.sub', null, sub) : null,
        body,
      ),
    );
    this.el.append(v);
    this.sheetOpen = v;
    (v.querySelector('.x') as HTMLElement).focus({ preventScroll: true });
    return v;
  }
  closeSheet() {
    this.sheetOpen?.remove();
    this.sheetOpen = null;
  }
  row(label: string, small: string, ...ctl: Kid[]) {
    return h('div.row', null, h('span', null, label, small ? h('small', null, small) : null), ctl);
  }
  seg(opts: [string, string][], v: string, f: (v: string) => void) {
    const s = h('div.seg', { role: 'radiogroup' });
    const draw = (cur: string) =>
      set(
        s,
        opts.map(([k, l]) =>
          h(
            'button' + (k === cur ? '.on' : ''),
            {
              type: 'button',
              role: 'radio',
              'aria-checked': k === cur,
              onclick: () => {
                draw(k);
                f(k);
              },
            },
            l,
          ),
        ),
      );
    draw(v);
    return s;
  }
  sw(v: boolean, label: string, f: (v: boolean) => void) {
    const b = h('button.sw' + (v ? '.on' : ''), {
      type: 'button',
      role: 'switch',
      'aria-checked': v,
      'aria-label': label,
      onclick: () => {
        v = !v;
        b.classList.toggle('on', v);
        b.setAttribute('aria-checked', String(v));
        f(v);
      },
    });
    return b;
  }
  range(v: number, label: string, f: (v: number) => void, min = 0, max = 1, step = 0.01) {
    return h('input', {
      type: 'range',
      min,
      max,
      step,
      value: v,
      'aria-label': label,
      oninput: (e: Event) => f(+(e.target as HTMLInputElement).value),
    });
  }

  /** a photograph, still wet */
  print(url: string, title: string, file: string) {
    this.closeSheet();
    const save = h('a.go', { href: url, download: file }, icon('down', 19), 'Save it'),
      v = h(
        'div.print',
        {
          role: 'dialog',
          'aria-label': 'A picture',
          onclick: (e: Event) => {
            if (e.target === v) this.closeSheet();
          },
        },
        h(
          'figure',
          null,
          h('img', { src: url, alt: title }),
          h('figcaption', null, h('i', null, title), h('span', null, 'Ratio')),
        ),
        h(
          'div.row',
          null,
          framed ? h('p', null, this.touch ? 'Press and hold it to keep it.' : 'Right-click it to keep it.') : save,
          h('button.go.ghost.x', { type: 'button', onclick: () => this.closeSheet() }, 'Another'),
        ),
      );
    this.el.append(v);
    this.sheetOpen = v;
    setTimeout(() => (v.querySelector('.go') as HTMLElement)?.focus({ preventScroll: true }), 50);
  }
  photo(body: Kid[] | null) {
    if (!body) {
      this.photoEl.classList.add('hide');
      this.lift();
      return;
    }
    this.toast(null);
    this.note(null);
    this.info(null);
    set(this.photoEl, body);
    this.photoEl.classList.remove('hide');
    this.lift();
  }
  credits(lines: Kid[] | null, secs = 60) {
    if (!lines) {
      this.credEl.classList.add('hide');
      this.credEl.replaceChildren();
      return;
    }
    set(this.credEl, h('div', { style: `--t:${secs}s` }, lines));
    this.credEl.classList.remove('hide');
  }
  hidden(v: boolean) {
    this.el.classList.toggle('off', v);
  }
}

/** R A T I O, constructed. Every letter from arcs and lines inside a golden rectangle's grid. */
export function wordmark(): SVGSVGElement {
  const L: [string, number][] = [
    ['M26 160V40H70A33 33 0 0 1 70 106H26M66 106 106 160', 0.55],
    ['M136 160 184 40 232 160M154 116H214', 0.75],
    ['M252 43H348M300 43V160', 0.95],
    ['M392 40V160', 1.1],
    ['M498 40A60 60 0 1 1 497.9 40', 1.25],
  ];
  const G = ['M0 40H584', 'M0 160H584', 'M26 14V186', 'M392 14V186', 'M184 14V186', 'M300 14V186'];
  const C = [
    [70, 73, 33],
    [184, 100, 60],
    [300, 100, 60],
    [392, 100, 60],
    [498, 100, 60],
    [498, 100, 97.08],
  ];
  let s = '';
  G.forEach((d, i) => {
    s += `<path class="ln" pathLength="1" style="--d:${i * 0.08}s" d="${d}"/>`;
  });
  C.forEach(([x, y, r], i) => {
    s += `<path class="ln" pathLength="1" style="--d:${0.3 + i * 0.1}s" d="M${x + r} ${y}A${r} ${r} 0 1 1 ${x + r - 0.01} ${y - 0.1}"/>`;
  });
  /* the spiral that the last page is about, wound into the O */
  let sp = '';
  for (let i = 0; i <= 160; i++) {
    const t = (i / 160) * Math.PI * 4.5,
      r = 60 * Math.exp(-0.30634896 * t),
      a = -Math.PI / 2 - t;
    sp += `${i ? 'L' : 'M'}${(498 + Math.cos(a) * r).toFixed(2)} ${(100 + Math.sin(a) * r).toFixed(2)}`;
  }
  L.forEach(([d, t]) => {
    s += `<path class="lt" pathLength="1" style="--d:${t}s" d="${d}"/>`;
  });
  s += `<path class="lt gd" pathLength="1" style="--d:1.9s" d="${sp}"/>`;
  return svg('0 0 584 200', s, 'mark');
}
