import { describe, expect, it } from 'vitest';
import { startLuaNode } from '../lua/node';
import type { LevelFile } from './level';
import { GameSession, type StartLua } from './session';

const startLua: StartLua = (code, host, libs, oldApi) => startLuaNode(code, host, libs, oldApi);

/**
 * Nabokos (enigma_ix/ais12_1): the dice are it_surprise with selection "=Z". SurpriseItem::on_drop calls
 * enigma.settile("Z", pos): ti["Z"] is a named blocker that closes into a wall once the marble leaves, plus
 * st_nil. The level's callback finds the walls by name.
 */
const CODE = [
  'ti["Z"] = {"it_blocker", "walls_#", autoclose = true} .. ti({"st_nil"})',
  'function count()',
  '  local n, solid = 0, 0',
  '  for w in no["walls_#*"] do',
  '    n = n + 1',
  '    if w:is("st_blocker") then solid = solid + 1 end',
  '  end',
  '  wo["_walls"] = n .. "/" .. solid',
  'end',
  'function show()',
  '  wo["ShowMoves"] = true',
  '  assert_bool(true, "never")',
  'end',
].join('\n');

const level = () =>
  ({
    id: 'test:nabokos',
    title: 'Nabokos',
    author: 'test',
    license: 'GPL',
    map: ['########', '#@.....#', '#......#', '#a....a#', '########'],
    legend: { a: { stone: 'st_oxyd', symbol: 'A' } },
    objects: [{ x: 2, y: 1, k: 'it_surprise', a: { selection: '=Z' } }],
    lua: { code: CODE, kinds: { it_blocker: 'object', st_blocker: 'object', st_nil: 'nil' }, named: [] },
  }) as unknown as LevelFile;

const moveTo = (s: GameSession, x: number, y: number) => {
  const m = s.physics.marbles[0];
  m.pos.x = x;
  m.pos.y = y;
  m.vel.x = 0;
  m.vel.y = 0;
  for (let i = 0; i < 5; i++) s.step({ fx: 0, fy: 0, ax: 0, ay: 0 });
};

describe('Nabokos: a surprise whose selection names a tile of the level ("=Z")', () => {
  it('becomes that tile when dropped: a named blocker that closes into a wall', async () => {
    const s = await GameSession.create(level(), { seed: 1, startLua });
    moveTo(s, 2.5, 1.5);
    expect(s.objects.inventory[0]).toMatch(/^it_surprise#/);
    moveTo(s, 4.5, 2.5);
    expect(s.dropItem()).toBe(true);
    for (let i = 0; i < 5; i++) s.step({ fx: 0, fy: 0, ax: 0, ay: 0 });
    const open = s.objects.objects.find((o) => !o.gone && o.cls === 'blocker');
    expect([open?.kind, open?.col, open?.row]).toEqual(['it_blocker', 4, 2]);
    expect(open?.attrs.name).toMatch(/^walls_#\d+$/);
    s.lua!.callback('count', true, '');
    expect(s.luaHost!.world('_walls')).toBe('1/0');
    // the marble leaves: the blocker closes (autoclose) and Lua sees a st_blocker
    moveTo(s, 1.5, 2.5);
    for (let i = 0; i < 300; i++) s.step({ fx: 0, fy: 0, ax: 0, ay: 0 });
    s.lua!.callback('count', true, '');
    expect(s.lua!.lastError).toBe('');
    expect(s.luaHost!.world('_walls')).toBe('1/1');
  });

  it('ShowMoves (only Enigma\'s move counter) and assert_bool run during play', async () => {
    const s = await GameSession.create(level(), { seed: 1, startLua });
    s.lua!.callback('show', true, '');
    expect(s.lua!.lastError).toBe('');
  });
});
