import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { AFTER, SCRIPT, allLines } from '../src/story/script.ts';
import { LEVELS } from '../src/data/levels.ts';

describe('the Manual', () => {
  test('never says I until the box is inside itself', () => {
    for (const { id, key, text } of allLines()) {
      if (AFTER.has(key)) continue;
      assert.ok(
        !/\b(I|I'm|I'd|I'll|I've|me|my|mine|myself|we|us|our|ours)\b/.test(text.replace(/let us/gi, '')),
        `${id}: ${text}`,
      );
    }
  });
  test('and then it does', () => assert.match(SCRIPT['fin.i'][0], /^I\b/));
  test('has something to say about every page, before and after', () => {
    for (const L of LEVELS) {
      if (L.id === 'between' || L.id === 'self') continue;
      assert.ok(SCRIPT[L.id + '.in'], L.id);
      assert.ok(SCRIPT[L.id + '.done'], L.id);
    }
  });
  test('states the law exactly as it is printed', () => {
    for (const k of ['even-breath.in', 'self.card']) assert.ok(SCRIPT[k].includes('No box may contain itself.'));
  });
  test('every line has a recording, and a length to go with it', { skip: !existsSync('assets/voice/voice.json') }, () => {
    const len = JSON.parse(readFileSync('assets/voice/voice.json', 'utf8'));
    for (const { id, text } of allLines()) {
      assert.ok(existsSync(`assets/voice/${id}.mp3`), id);
      assert.ok(statSync(`assets/voice/${id}.mp3`).size > 1500, id);
      assert.ok(
        len[id]?.d > 0.25 && len[id].d < 3 + text.length * 0.16 + (text.match(/\./g) || []).length * 1.2,
        `${id}: ${len[id]?.d}s`,
      );
      assert.equal(len[id].text, text, `${id} was recorded from an older script`);
    }
  });
});
