// node --test "tools/**/*.test.mjs": who steers and owns the actors of an exported level.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keepsYinYang, mainBall, steering } from './steuerung.mjs';

const ac = (k, controllers, owner) => ({ o: { k: `ac_${k}`, ...(controllers === undefined ? {} : { $controllers: String(controllers) }), ...(owner === undefined ? {} : { owner: String(owner) }) } });
const run = (actors, opts) => {
  const main = mainBall(actors);
  const m = steering(actors, main, opts);
  return { main: actors.indexOf(main), attrs: actors.map((a) => m.get(a) ?? null) };
};

test('Steuerung: gewöhnliche Levels bleiben ohne Zusatz', () => {
  assert.deepEqual(run([ac('marble_black', 1, 0), ac('marble_white', 2, 1)], { network: true }).attrs, [null, null]);
  assert.deepEqual(run([ac('pearl_white', 3, 0), ac('pearl_white', 3, 0)]).attrs, [null, null]);
  assert.deepEqual(run([ac('marble_black', 1, 0), ac('killer_white', 3)]).attrs, [null, null]);
  assert.deepEqual(run([ac('marble_white', 1, 0)]).attrs, [null]);
  assert.deepEqual(run([ac('marble_black'), ac('pearl_white')]).attrs, [null, null]); // alter Export
});

test('Steuerung: Perlen und Killer ohne Steuerung rollen nicht mit (Step gently!)', () => {
  assert.deepEqual(run([ac('marble_black', 1, 0), ac('pearl_white', 0), ac('killer_white', 0)]).attrs, [null, { controllers: '0' }, { controllers: '0' }]);
});

test('Steuerung: Hauptkugel ist eine, die YIN steuert (Snow White, Bad Flowers, The Lone Ranger)', () => {
  assert.deepEqual(run([ac('pearl_white', 0, 0), ac('marble_white', 1, 0)]), { main: 1, attrs: [{ controllers: '0' }, null] });
  assert.deepEqual(run([ac('marble_black', 0, 0), ac('pearl_white', 3, 0)]), { main: 1, attrs: [{ controllers: '0', passive: 'true' }, null] });
  assert.deepEqual(run([ac('marble_white', 1, 0), ac('marble_black', 2, 1)]), { main: 0, attrs: [{ owner: '0' }, { controllers: '2', owner: '1', passive: 'true' }] });
});

test('Steuerung: YIN hat nur einen Killer – die Hauptkugel ruht und bleibt bei YIN (Guardian Angel)', () => {
  const r = run([ac('killer_white', 1, 0), ac('marble_black', 0, 1), ac('marble_white', 2, 1)]);
  assert.deepEqual(r, { main: 1, attrs: [{ controllers: '1' }, { controllers: '0' }, null] });
});

test('Steuerung: YANG hat nur Perlen – das Yin-Yang wechselt zur ersten', () => {
  const pearls = [ac('pearl_white', 2, 1), ac('pearl_black', 1, 0)];
  assert.deepEqual(run(pearls, { network: true }), { main: 1, attrs: [{ controllers: '2', owner: '1' }, { controllers: '1', owner: '0' }] });
  assert.deepEqual(run(pearls).attrs[0], { controllers: '2', owner: '1', passive: 'true' });
});

test('Steuerung: beide Murmeln zugleich (Maze for Two) und Startgegenstände des Besitzers', () => {
  assert.deepEqual(run([ac('marble_black', 3, 0), ac('marble_white', 3, 1)]).attrs, [{ controllers: '3' }, { controllers: '3' }]);
  assert.deepEqual(run([ac('marble_white', 1, 0)], { inventories: [[{ k: 'it_document' }], []] }).attrs, [{ owner: '0' }]);
});

test('Yin-Yang der Startinventare: nur ohne Netzspiel und mit zwei Spielern', () => {
  const two = [ac('marble_black', 1, 0), ac('marble_white', 2, 1)];
  assert.equal(keepsYinYang(two, false), true);
  assert.equal(keepsYinYang(two, true), false);
  assert.equal(keepsYinYang([ac('marble_black', 1, 0)], false), false);
});

test('Steuerung: Glasmurmel neben Perlen bleibt Hauptkugel (Hillbilly, Blues Meditation)', () => {
  assert.equal(run([ac('marble_glass', 1, 0), ac('pearl_white', 0)]).main, 0);
  assert.equal(run([ac('marble_glass', 1, 0), ac('pearl_white', 2, 1), ac('pearl_white', 2, 1)]).main, 0);
});