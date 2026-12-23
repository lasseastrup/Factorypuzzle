/* The parts of the book that are not pages: contents, the machines, settings, pictures, thanks. */

import { LEVELS, WORLDS } from '../data/levels.ts';
import { ITEMS, MACHINES, type ItemId, type MachineType } from '../sim/defs.ts';
import { pack, toCode } from '../model/pack.ts';
import type { Ent } from '../model/types.ts';
import { ORDER } from '../render/worlds.ts';
import { framed, h, icon, jewel, type Kid } from '../ui/dom.ts';
import { fmt, wordmark } from '../ui/ui.ts';
import { ATELIER, NUMERAL, START, type Game } from './game.ts';
import { today } from './daily.ts';
import { reopen } from './save.ts';

const btn = (label: string, f: () => void, cls = '', ic?: string) =>
  h('button.go' + cls, { type: 'button', onclick: f }, ic ? icon(ic, 19) : null, label);

/* ------------------------------------------------------------------------ the way in */

export function menu(g: Game) {
  const S = g.S,
    n = Object.keys(S.done).length,
    j = Object.values(S.done).reduce((a, d) => a + d.jewels.filter(Boolean).length, 0);
  const go = (f: () => void) => () => {
    g.ui.closeSheet();
    f();
  };
  g.ui.sheet(
    'Ratio',
    n ? `${n} of ${LEVELS.length} pages, ${j} of ${LEVELS.length * 3} jewels.` : 'A manual, in five movements.',
    [
      h(
        'div',
        { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px' },
        btn('Contents', () => contents(g), '.ghost', 'book'),
        btn('The machines', () => codex(g), '.ghost', 'gear'),
        g.S.done.escapement || S.settings.all
          ? btn(
              "Today's page",
              go(() => today(g)),
              '.ghost',
              'dice',
            )
          : null,
        g.ended || S.settings.all
          ? btn(
              'Atelier',
              go(() => g.director.travel('void', 1)),
              '.ghost',
              'pen',
            )
          : null,
        btn(
          'Take a picture',
          go(() => g.director.photo(true)),
          '.ghost',
          'camera',
        ),
        innerWidth < 620 && g.desk?.canRedo
          ? btn(
              'Redo',
              go(() => g.ask('redo')),
              '.ghost',
              'redo',
            )
          : null,
        innerWidth < 620 && g.desk
          ? btn(
              g.rates ? 'Hide rates' : 'Show rates',
              go(() => g.ask('rates')),
              '.ghost',
              'gauge',
            )
          : null,
        g.desk && !framed ? btn('Share this page', () => void share(g), '.ghost', 'share') : null,
        g.desk && !g.desk.sealed
          ? btn(
              'Start it over',
              () => {
                const d = g.desk!;
                g.ui.closeSheet();
                d.clear();
                g.sound.ui('remove');
                g.ui.toast('Undo brings it back.');
              },
              '.ghost',
              'wipe',
            )
          : null,
      ),
      h('div', { style: 'height:16px' }),
      ...settingsRows(g),
      h('div', { style: 'height:14px' }),
      h(
        'div.keys',
        null,
        keys(g.ui.touch).map(([k, t]) => [h('kbd', null, k), h('span', null, t)]),
      ),
    ],
  );
}
const keys = (touch: boolean): [string, string][] =>
  touch
    ? [
        ['Drag from a machine', 'draw a belt'],
        ['Drag from a belt', 'fork it'],
        ['Hold', 'pick a machine up'],
        ['Pinch', 'zoom, as far as you like'],
        ['Tap', 'look at something'],
        ['Two taps', 'open a box'],
      ]
    : [
        ['Drag from a machine', 'draw a belt'],
        ['Drag from a belt', 'fork it'],
        ['Hold, or drag what is selected', 'move it'],
        ['Right drag', 'look around'],
        ['Wheel', 'zoom, as far as you like'],
        ['1 to 9', 'take a machine from the tray'],
        ['R', 'turn'],
        ['Q', 'change belt'],
        ['Del', 'remove'],
        ['C', 'another of the same'],
        ['Space', 'wind the clock on'],
        ['V', 'rates'],
        ['H', 'a hint'],
        ['P', 'picture'],
        ['Esc', 'step back'],
      ];

function settingsRows(g: Game): Kid[] {
  const S = g.S.settings,
    U = g.ui,
    save = () => {
      g.store.touch();
    },
    vol = () => {
      g.sound.levels(S.music, S.sound, S.voice);
      save();
    };
  return [
    U.row(
      'Music',
      '',
      U.range(S.music, 'Music', (v) => {
        S.music = v;
        vol();
      }),
    ),
    U.row(
      'Machines',
      '',
      U.range(S.sound, 'Machines', (v) => {
        S.sound = v;
        vol();
      }),
    ),
    U.row(
      'Voice',
      '',
      U.range(S.voice, 'Voice', (v) => {
        S.voice = v;
        vol();
      }),
    ),
    U.row(
      'Words',
      'What the manual says, written down.',
      U.seg(
        [
          ['on', 'On'],
          ['large', 'Large'],
          ['boxed', 'On black'],
          ['off', 'Off'],
        ],
        S.subs,
        (v) => {
          S.subs = v as any;
          words(g);
          save();
          g.ui.say('Please fix that.');
          setTimeout(() => {
            if (!g.story.speaking) g.ui.say(null);
          }, 1800);
        },
      ),
    ),
    U.row(
      'Picture',
      `Using ${g.engine.q.name}. Changing this opens the book again.`,
      U.seg(
        [
          ['auto', 'Auto'],
          ['low', 'Low'],
          ['medium', 'Medium'],
          ['high', 'High'],
          ['ultra', 'Ultra'],
        ],
        S.quality,
        (v) => {
          S.quality = v;
          g.S.flags.auto = null;
          g.store.flush();
          setTimeout(() => reopen(g.store, v === 'auto' ? null : v, true), 250);
        },
      ),
    ),
    U.row(
      'Size of the writing',
      '',
      U.range(
        S.scale,
        'Size of the writing',
        (v) => {
          S.scale = v;
          U.scale(v);
          save();
        },
        0.85,
        1.4,
        0.05,
      ),
    ),
    U.row(
      'Still camera',
      'No shaking, drifting or turning.',
      U.sw(S.calm, 'Still camera', (v) => {
        S.calm = v;
        document.documentElement.classList.toggle('calm', v);
        save();
      }),
    ),
    U.row(
      'Open every page',
      'All twenty-three, in any order. The story will not mind much.',
      U.sw(S.all, 'Open every page', (v) => {
        S.all = v;
        g.store.flush();
        refresh(g);
      }),
    ),
    U.row('Forget everything', 'Every page, every jewel. It cannot be undone.', eraser(g)),
  ];
}
function eraser(g: Game) {
  let sure = false;
  const b = btn(
    'Forget',
    () => {
      if (!sure) {
        sure = true;
        b.lastChild!.textContent = 'Really?';
        return;
      }
      g.store.wipe();
      location.reload();
    },
    '.ghost',
  );
  return b;
}
export function words(g: Game) {
  const s = g.S.settings.subs;
  g.ui.sayStyle = s === 'large' ? 'big' : s === 'boxed' ? 'boxed' : s === 'off' ? 'hide2' : '';
}
/** some pages may have opened or shut */
function refresh(g: Game) {
  for (const [id, w] of g.stage.worlds)
    g.levelsOf(id).forEach((l, i) => {
      if (g.open(l) && !w.slots[i].view) g.lay(w, i, l, true);
    });
  if (g.S.settings.all) {
    const v = g.stage.worlds.get('void');
    if (v && !v.slots[1]?.view) g.lay(v, 1, ATELIER, true);
    const m = g.stage.worlds.get('meadow');
    if (m?.glassU) m.glassU.uDark.value = 0;
  }
  g.dress();
}

export function contents(g: Game) {
  const S = g.S,
    seen = ORDER.filter((id) => g.levelsOf(id).some((l) => g.open(l)));
  g.ui.sheet(
    'Contents',
    'Three jewels to a page: fewest machines, least belt, least ore.',
    [
      h(
        'div.toc',
        null,
        seen.map((id) => {
          const k = ORDER.indexOf(id);
          return [
            h('h3', null, `${NUMERAL[k]}. ${WORLDS[k].movement}`, h('i', null, WORLDS[k].name)),
            g.levelsOf(id).map((l, i) => {
              const d = S.done[l.id],
                open = g.open(l);
              return h(
                'button',
                { type: 'button', disabled: !open, onclick: () => g.director.travel(id, i) },
                h('span.n.num', null, String(START[k] + i + 1)),
                h('b', null, open ? l.title : '…'),
                d
                  ? h(
                      'span.js',
                      null,
                      d.jewels.map((q) => jewel(q, 15)),
                    )
                  : null,
              );
            }),
          ];
        }),
        seen.length < 5
          ? h(
              'p',
              { style: 'grid-column:1/-1;font:italic 400 17px var(--serif);color:var(--soft);margin:12px 0 0' },
              'The rest is further out.',
            )
          : null,
      ),
    ],
    true,
  );
}

export function codex(g: Game) {
  const known = new Set<string>();
  for (const l of LEVELS) if (g.open(l)) for (const c of l.tray) known.add(c.type);
  const I = (i: string) =>
    h('img', { src: g.icons.item(i as ItemId), alt: ITEMS[i as ItemId].name, title: ITEMS[i as ItemId].name });
  const list = (Object.keys(MACHINES) as MachineType[]).filter((t) => known.has(t));
  g.ui.sheet(
    'The machines',
    'What each takes and gives in a minute, at full speed.',
    [
      h(
        'div.codex.num',
        null,
        list.map((t) => {
          const m = MACHINES[t];
          return h(
            'article',
            null,
            h('img', { src: g.icons.machine(t, t === 'bench' ? 'escape' : null), alt: '' }),
            h(
              'div',
              null,
              h('h4', null, m.name),
              h('p', null, m.blurb),
              m.recipes
                .filter((r) => t !== 'bench' || LEVELS.some((l) => g.open(l) && l.tray.some((c) => c.recipe === r.id)))
                .map((r) =>
                  h(
                    'div.rc',
                    null,
                    Object.keys(r.in).map((i) => [I(i), h('span', null, String((r.in as any)[i]))]),
                    icon('next', 15),
                    Object.keys(r.out).map((i) => [I(i), h('span', null, String((r.out as any)[i]))]),
                  ),
                ),
              t === 'drill' ? h('div.rc', null, 'Whatever the seam gives.') : null,
            ),
          );
        }),
      ),
    ],
    true,
  );
}

export function nameBox(g: Game, e: Ent) {
  const inp = h('input', {
    type: 'text',
    maxlength: 24,
    value: e.name || '',
    'aria-label': 'Name',
    style:
      'font:500 24px var(--serif);width:100%;padding:10px 14px;border:0;border-radius:10px;box-shadow:inset 0 0 0 1px var(--line);background:none;color:inherit;user-select:text;-webkit-user-select:text',
  }) as HTMLInputElement;
  const done = () => {
    const v = inp.value;
    g.ui.closeSheet();
    g.desk?.renameDesign(e.id, v);
    g.cards(true);
  };
  inp.addEventListener('keydown', (q) => {
    if (q.key === 'Enter') done();
  });
  g.ui.sheet('Name this box', 'Every copy takes the same name.', [inp, h('div', { style: 'height:16px' }), btn('Done', done)]);
  inp.focus();
  inp.select();
}

/* ------------------------------------------------------------------------ pictures */

export function photo(g: Game, on: boolean) {
  const st = g.stage;
  if (on === g.photo) return;
  if (on && (g.cine || g.ui.titleOpen)) return;
  g.photo = on;
  g.unarm();
  g.pick(null);
  if (!on) {
    g.ui.photo(null);
    st.to.fov = 24;
    st.to.roll = 0;
    if (g.desk) g.frame(0.6);
    else g.above();
    st.exposure = 1;
    g.dress();
    return;
  }
  g.dress();
  g.sound.ui('open');
  g.story.bark('bark.photo');
  const a = st.to,
    U = g.ui,
    L = (t: string, v: number, f: (v: number) => void, lo: number, hi: number) =>
      h('label', null, t, U.range(v, t, f, lo, hi, (hi - lo) / 200));
  st.go({ pitch: Math.min(a.pitch, 0.6), aperture: 1.6 }, 0.6);
  U.photo([
    L(
      'Height',
      0.6,
      (v) => {
        st.to.pitch = v;
      },
      0.08,
      1.5,
    ),
    L(
      'Around',
      0,
      (v) => {
        st.to.yaw = v;
      },
      -3.14,
      3.14,
    ),
    L(
      'Lens',
      24,
      (v) => {
        const f = Math.tan(((st.to.fov || 24) * Math.PI) / 360) / Math.tan((v * Math.PI) / 360);
        st.to.fov = v;
        st.to.dist *= f;
      },
      12,
      55,
    ),
    L(
      'Focus',
      1.6,
      (v) => {
        st.to.aperture = v;
      },
      0,
      4,
    ),
    L(
      'Light',
      1,
      (v) => {
        st.exposure = v;
      },
      0.5,
      1.8,
    ),
    L(
      'Tilt',
      0,
      (v) => {
        st.to.roll = v;
      },
      -0.5,
      0.5,
    ),
    btn('Keep it', () => void snap(g), '', 'camera'),
    h('button.rb', { type: 'button', 'aria-label': 'Done', onclick: () => photo(g, false) }, icon('close')),
  ]);
}
async function snap(g: Game) {
  const u = await g.still(2560, 1440),
    what = g.desk ? g.desk.level.title : WORLDS.find((w) => w.id === g.worldId)!.name;
  g.sound.ui('shutter');
  g.ui.print(u, what, `ratio-${what.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`);
  setTimeout(() => URL.revokeObjectURL(u), 600000);
}

/* ------------------------------------------------------------------------ passing pages on */

/** the page in hand, as something that can go in a link */
export const link = (g: Game) => {
  const d = g.desk!;
  return toCode({ l: g.extra?.kind === 'visit' && d.level === g.extra.level ? g.extra.of! : d.level.id, p: pack(d.root) });
};
export async function share(g: Game) {
  const d = g.desk;
  if (!d) return;
  const code = await link(g),
    url = location.href.split('#')[0].split('?')[0] + '#p=' + code,
    inp = h('input', {
      type: 'text',
      readonly: true,
      value: url,
      'aria-label': 'Link',
      style:
        'font:400 13px var(--sans);width:100%;padding:12px;border:0;border-radius:10px;box-shadow:inset 0 0 0 1px var(--line);background:none;color:inherit;user-select:text;-webkit-user-select:text',
    }) as HTMLInputElement;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      inp.select();
      document.execCommand?.('copy');
    }
    g.ui.toast('Copied. The whole machine is in the link.');
  };
  g.ui.sheet('Share this page', 'The whole page is folded into the link. Whoever opens it will find it running.', [
    inp,
    h('div', { style: 'height:16px' }),
    btn('Copy the link', () => void copy(), '', 'copy'),
  ]);
  inp.select();
}

/* ------------------------------------------------------------------------ the end */

let mark: HTMLElement | null = null;
export function word(g: Game, on: boolean) {
  if (!on) {
    const m = mark;
    mark = null;
    if (m) {
      m.style.opacity = '0';
      setTimeout(() => m.remove(), 1600);
    }
    return;
  }
  mark = h('div.title', { style: 'transition:opacity 1.5s;padding-bottom:16vh;animation:arise 1.6s' }, wordmark());
  g.ui.el.append(mark);
}
export function credits(g: Game, secs: number) {
  const S = g.S,
    D = Object.values(S.done),
    P = (t: string, ...l: string[]) => [h('h5', null, t), l.map((x) => h('p', null, x))];
  let edits = 0;
  for (const d of D) edits += d.edits || 0;
  g.ui.credits(
    [
      h('h2', null, 'Ratio'),
      h('p', null, h('i', null, 'a manual, in five movements')),
      P(
        'The orchestra',
        'The Drill, low drum',
        'The Furnace, breath',
        'The Press, anvil',
        'The Mill, plucked strings',
        'The Lathe, small bells',
        'The Crucible, bowed glass',
        'The Tumbler, rain',
        'The Assembler, everyone at once',
        'The Loom, the choir',
      ),
      P('Conducted by', 'whoever laid the belts'),
      P(
        'In this performance',
        `${D.length} pages`,
        `${edits} changes of mind`,
        `${D.reduce((a, d) => a + d.jewels.filter(Boolean).length, 0)} jewels`,
        `${fmt(D.reduce((a, d) => a + (d.best?.belt || 0), 0))} metres of belt`,
      ),
      P('The Manual', 'read by George, who is also a machine'),
      P('Set in', 'EB Garamond and Jost'),
      P('The fox', 'as itself'),
      P('There was ore', 'There was a quota', 'There was you'),
    ],
    secs,
  );
}
