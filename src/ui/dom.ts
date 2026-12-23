/* A few helpers for building the interface by hand. */
export type Kid = Node | string | null | undefined | false | Kid[];
export function h(sel: string, props?: Record<string, any> | null, ...kids: Kid[]): HTMLElement {
  const [tag, ...cls] = sel.split('.'),
    e = document.createElement(tag || 'div');
  if (cls.length) e.className = cls.join(' ');
  if (props)
    for (const k in props) {
      const v = props[k];
      if (v == null || v === false) continue;
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'html') e.innerHTML = v;
      else if (k === 'style') e.style.cssText = v;
      else e.setAttribute(k, v === true ? '' : String(v));
    }
  add(e, kids);
  return e;
}
export function add(e: Element, kids: Kid[]) {
  for (const k of kids) {
    if (k == null || k === false) continue;
    if (Array.isArray(k)) add(e, k);
    else e.append(k as any);
  }
}
export function set(e: Element, ...kids: Kid[]) {
  e.replaceChildren();
  add(e, kids);
}

const P: Record<string, string> = {
  undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  redo: 'm15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
  out: 'M12 3a9 9 0 1 0 9 9M12 7a5 5 0 1 0 5 5M16 3h5v5M21 3l-8.5 8.5',
  gauge: 'M4 18a9 9 0 1 1 16 0M12 14l4-5M12 14h.01',
  lamp: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.3 1 2.1h5c0-.8.4-1.6 1-2.1A6 6 0 0 0 12 3Z',
  wind: 'm4 6 7 6-7 6V6ZM13 6l7 6-7 6V6Z',
  gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2',
  turn: 'M20 11a8 8 0 1 0-2.3 6.7M20 4v7h-7',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  bin: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  open: 'M3 8l9-4 9 4-9 4-9-4ZM3 8v8l9 4 9-4V8M12 12v8',
  back: 'M15 5l-7 7 7 7',
  next: 'M5 12h14M13 6l6 6-6 6',
  close: 'M6 6l12 12M18 6 6 18',
  down: 'M12 4v11M7.5 10.5 12 15l4.500-4.500M5 20h14',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z',
  book: 'M4 5c3-1 6-1 8 1 2-2 5-2 8-1v14c-3-1-6-1-8 1-2-2-5-2-8-1zM12 6v14',
  sound: 'M4 10v4h4l5 4V6l-5 4zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11',
  mute: 'M4 10v4h4l5 4V6l-5 4zM17 10l4 4M21 10l-4 4',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  share: 'M12 15V4M8 7.5 12 4l4 3.5M5 12v8h14v-8',
  move: 'M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3',
  pen: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
  split: 'M4 12h6M10 12c4 0 4-6 10-6M10 12c4 0 4 6 10 6',
  star: 'M12 3v18M3 12h18M6 6l12 12M18 6 6 18',
  check: 'M4 12.5 9.5 18 20 6.5',
  dice: 'M4 4h16v16H4zM8.5 8.5h.01M15.5 15.5h.01M12 12h.01M15.5 8.5h.01M8.5 15.5h.01',
  hand: 'M8 13V5.5a1.5 1.5 0 0 1 3 0V11M11 11V4.5a1.5 1.5 0 0 1 3 0V11M14 11V6a1.5 1.5 0 0 1 3 0v8c0 4-2 7-6 7-3 0-4.500-1.500-6-4.500L3.500 13a1.500 1.500 0 0 1 2.500-1.500L8 13',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  wipe: 'M5 20h14M7 16l9-11 4 3.500L12.500 18H9z',
};
export function icon(name: string, size = 22, fill = false): SVGSVGElement {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('width', String(size));
  s.setAttribute('height', String(size));
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', P[name] || '');
  p.setAttribute('fill', fill ? 'currentColor' : 'none');
  p.setAttribute('stroke', 'currentColor');
  p.setAttribute('stroke-width', '1.6');
  p.setAttribute('stroke-linecap', 'round');
  p.setAttribute('stroke-linejoin', 'round');
  s.append(p);
  return s;
}
export const svg = (vb: string, inner: string, cls = '') => {
  const d = document.createElement('div');
  d.innerHTML = `<svg viewBox="${vb}" class="${cls}" aria-hidden="true">${inner}</svg>`;
  return d.firstElementChild as SVGSVGElement;
};
/** whether the game is standing inside somebody else's page, where a few doors are kept shut */
export const framed = (() => {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
})();
/** a watch jewel: ruby if won, a hole for one if not */
export function jewel(on: boolean, size = 20): SVGSVGElement {
  const s = svg(
    '0 0 24 24',
    on
      ? '<circle cx="12" cy="12" r="10.5" fill="#c9973f"/><circle cx="12" cy="12" r="8.2" fill="#7a0f22"/><circle cx="12" cy="12" r="7.6" fill="#c81f3d"/><path d="M12 4.6 17 8l1.6 5.2-3.200 4.800H8.600L5.400 13.200 7 8z" fill="#e8455e" opacity=".8"/><path d="M8 7.500 12 5.200l3 1.600-5.600 4.200z" fill="#fff" opacity=".55"/>'
      : '<circle cx="12" cy="12" r="9.4" fill="none" stroke="currentColor" stroke-width="1.200" opacity=".45"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1" opacity=".3"/>',
    'jewel',
  );
  s.setAttribute('width', String(size));
  s.setAttribute('height', String(size));
  return s;
}
