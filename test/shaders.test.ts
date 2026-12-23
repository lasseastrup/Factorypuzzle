/* A power of a number below zero is not a number, and a pixel that is not a number is black, or takes half the picture with it.
   Which one it is, is up to the graphics card: some hide it, so looking is no proof. "It can't be below zero there" is none either:
   along the edge of a triangle everything is worked out for a point that lies a little outside of it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const dir = new URL('../src/render/', import.meta.url);
const code = readdirSync(dir)
  .filter((f) => f.endsWith('.ts'))
  .map((f) => ({ f, s: readFileSync(new URL(f, dir), 'utf8') }));

/** what stands between a bracket and its other half, cut at the commas */
function args(s: string, open: number) {
  const out: string[] = [];
  for (let i = open + 1, from = i, deep = 0; i < s.length; i++) {
    if (s[i] === '(' || s[i] === '[') deep++;
    else if (deep && (s[i] === ')' || s[i] === ']')) deep--;
    else if (!deep && (s[i] === ',' || s[i] === ')')) {
      out.push(s.slice(from, i).trim());
      from = i + 1;
      if (s[i] === ')') break;
    }
  }
  return out;
}
/** max(anything, 0.) and the like: at least one side is a plain number that isn't below zero */
function safe(x: string) {
  if (!x.startsWith('max(')) return false;
  const a = args(x, 3);
  return x.endsWith(')') && a.length === 2 && a.some((q) => /^(vec[234]\()?\d*\.?\d+\.?(e-?\d+)?\)?$/.test(q));
}

test('the check itself can tell good from bad', () => {
  const of = (s: string) => safe(args(s, s.indexOf('('))[0]!);
  for (const s of [
    'pow(max(t, 0.), .8)',
    'pow(max(dot(-V, uSunDir), 0.), 3.)',
    'pow(max(c, vec3(0.)), vec3(2.2))',
    'pow(max(1. - abs(q) * 2.6, 0.), 7.)',
  ])
    assert.ok(of(s), s);
  for (const s of [
    'pow(t, .8)',
    'pow(1. - max(a, 0.), 2.)',
    'pow(max(a, b), 2.)',
    'pow(max(a, 0.) - b, 2.)',
    'pow(max(a, -1.), 2.)',
  ])
    assert.ok(!of(s), s);
});
test('no shader takes a power of something that could be below zero', () => {
  let n = 0;
  const bad: string[] = [];
  for (const { f, s } of code)
    for (const m of s.matchAll(/(?<![.\w])pow\(/g)) {
      n++;
      const x = args(s, m.index + 3)[0]!;
      if (!safe(x)) bad.push(`${f}:${s.slice(0, m.index).split('\n').length}  pow(${x}, …)`);
    }
  assert.ok(n > 20, 'found only ' + n);
  assert.deepEqual(bad, []);
});
