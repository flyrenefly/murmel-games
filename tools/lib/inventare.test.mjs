// node --test "tools/**/*.test.mjs": items the actors picked up while Enigma loaded the level.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { restoreInventories } from './inventare.mjs';

const world = (inventories, actors) => ({
  w: 3,
  h: 2,
  cells: Array.from({ length: 6 }, () => [{ k: 'fl_rock' }, null, null]),
  actors,
  inventories,
});
const marble = (x, y, owner) => ({ x, y, o: { k: owner ? 'ac_marble_white' : 'ac_marble_black', owner: String(owner) } });
const banana = { k: 'it_banana', name: 'pipe_exit' };
const life = { k: 'it_extralife' };

test('Inventar beim Laden: der Gegenstand kommt unter den einzigen Akteur des Spielers (Pipes and Plumbing)', () => {
  const w = world([[life, life], [banana, life, life]], [marble(0.5, 0.5, 0), marble(1.5, 1.5, 1)]);
  restoreInventories(w);
  assert.deepEqual(w.cells[4][2], banana);
  // the extra lives of player::NewGame stay out
  assert.equal(w.cells[0][2], null);
});

test('Inventar beim Laden: mehrdeutig (zwei Akteure, belegtes Feld) oder alter Export bleibt unverändert', () => {
  const two = world([[banana], []], [marble(0.5, 0.5, 0), marble(1.5, 0.5, 0)]);
  restoreInventories(two);
  assert.ok(two.cells.every((c) => c[2] === null));
  const busy = world([[banana], []], [marble(0.5, 0.5, 0)]);
  busy.cells[0][2] = { k: 'it_hammer' };
  restoreInventories(busy);
  assert.deepEqual(busy.cells[0][2], { k: 'it_hammer' });
  const old = world(undefined, [marble(0.5, 0.5, 0)]);
  restoreInventories(old);
  assert.equal(old.cells[0][2], null);
});
