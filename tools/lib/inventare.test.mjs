// node --test "tools/**/*.test.mjs": the items in the players' inventories at the start of a level.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startInventory } from './inventare.mjs';

const banana = { k: 'it_banana', name: 'pipe_exit' };
const wand = { k: 'it_magicwand' };
const doc = { k: 'it_document', text: 'text1' };
const life = { k: 'it_extralife' };
const yy = { k: 'it_yinyang' };

test('Startinventar: Gegenstände je Spieler in Enigmas Reihenfolge (vorderster zuerst)', () => {
  const out = startInventory({ inventories: [[wand, doc, life, life], [banana, life, life]] });
  assert.deepEqual(out, [
    { owner: 0, o: wand },
    { owner: 0, o: doc },
    { owner: 1, o: banana },
  ]);
});

test('Startinventar: das Yin-Yang eines Levels ohne Netzspiel bleibt (Step gently!, No way out?)', () => {
  assert.deepEqual(startInventory({ inventories: [[yy, life], [wand, yy]] }, true), [{ owner: 0, o: yy }, { owner: 1, o: wand }, { owner: 1, o: yy }]);
});

test('Startinventar: Extraleben und Yin-Yang verteilt Murmel selbst; alter Export ohne Inventare', () => {
  assert.deepEqual(startInventory({ inventories: [[yy, life, life], [yy, null]] }), []);
  assert.deepEqual(startInventory({}), []);
});
