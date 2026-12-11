import packIx from '../../public/levels/enigma/enigma_ix.json?raw';
import packX from '../../public/levels/enigma/enigma_x.json?raw';
import { describe, expect, it } from 'vitest';
import { startLuaNode } from '../lua/node';
import type { LevelFile } from './level';
import { GameSession, type StartLua } from './session';

const startLua: StartLua = (code, host, libs, oldApi) => startLuaNode(code, host, libs, oldApi);

/** A level whose players hold items at the start (objects at x -1, y = player, as the importer writes them). */
const level = (objects: unknown[], lua?: string) =>
  ({
    id: 'enigma:startinventar',
    title: 'Startinventar',
    author: 'test',
    license: 'GPL',
    map: ['######', '#a..a#', '#.@..#', '######'],
    legend: { a: { stone: 'st_oxyd', symbol: 'A' } },
    objects,
    ...(lua ? { lua: { code: lua, kinds: {}, named: [] } } : {}),
  }) as unknown as LevelFile;

const real = (pack: string, title: string): LevelFile => (JSON.parse(pack) as { levels: LevelFile[] }).levels.find((x) => x.title === title)!;

describe('start inventory in the real level data', () => {
  it('Offshore (devnull64): the magic wand is in hand at the start', async () => {
    const s = await GameSession.create(real(packIx, 'Offshore'), { seed: 1 });
    expect(s.objects.inventories[0][0]).toBe('it_magicwand');
  });

  it('Freezing Ising (andreas68): the two spoons its init gives (wo:add(YIN, …)) – once, not again by the Lua init', async () => {
    const s = await GameSession.create(real(packX, 'Freezing Ising'), { seed: 1, startLua });
    expect(s.objects.inventories[0].filter((k) => k === 'it_spoon')).toHaveLength(2);
  });
});

describe('start inventory (Enigma: items held at the start of a level)', () => {
  it('the items come first, in Enigma order, before the two extra lives of player::NewGame', async () => {
    const s = await GameSession.create(
      level([
        { x: -1, y: 0, k: 'it_magicwand', a: { $id: '1' } },
        { x: -1, y: 0, k: 'it_hammer', a: { $id: '2' } },
      ]),
      { seed: 1 },
    );
    expect(s.objects.inventories[0]).toEqual(['it_magicwand', 'it_hammer', 'it_extralife', 'it_extralife']);
  });

  it("an item of player 2 goes into that player's inventory; it is not on the field", async () => {
    const s = await GameSession.create(level([{ x: -1, y: 1, k: 'it_banana', a: { $id: '7', name: 'pipe_exit' } }]), { seed: 1 });
    expect(s.objects.inventories[1]).toEqual(['it_banana']);
    expect(s.objects.inventories[0]).toEqual(['it_extralife', 'it_extralife']);
  });

  it('a document is read at the start instead of being carried', async () => {
    const s = await GameSession.create(level([{ x: -1, y: 0, k: 'it_document', a: { $id: '3', text: 'Hallo' } }]), { seed: 1 });
    expect(s.objects.inventories[0]).toEqual(['it_extralife', 'it_extralife']);
    expect(s.objects.events).toContainEqual({ type: 'text', text: 'Hallo' });
  });

  it('Lua finds a held start item by name, like a picked-up one', async () => {
    const s = await GameSession.create(
      level([{ x: -1, y: 0, k: 'it_spoon', a: { $id: '4', name: 'loeffel' } }], 'function f()\n  local o = no["loeffel"]\n  wo["_r"] = o.x .. "," .. o.y\nend'),
      { seed: 1, startLua },
    );
    s.lua!.callback('f', true, '');
    expect(s.objects.inventories[0][0]).toBe('it_spoon');
    // held at (-1, player), as Enigma places held items
    expect(s.luaHost!.world('_r')).toBe('-1,0');
  });
});
