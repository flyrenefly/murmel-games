import { describe, expect, it } from 'vitest';
import { startLuaNode } from '../lua/node';
import type { LevelFile } from './level';
import { GameSession, type StartLua } from './session';

const startLua: StartLua = (code, host, libs, oldApi) => startLuaNode(code, host, libs, oldApi);

/**
 * Pipes and Plumbing (enigma_v/andreas27_2): the white marble picks up the banana "pipe_exit" when it is
 * created; the level keeps the object (pipe_exit = no["pipe_exit"]) and waits until po(pipe_exit) exists,
 * i.e. until the mail stone dropped it at the end of the pipes. In Enigma an item in a player's inventory
 * is at (-1, player) (GridObject::getOwnerPos) and is the same object when it lands again.
 */
const CODE = [
  'banana = no["pipe_exit"]',
  'function where()',
  '  local p = po(banana)',
  '  wo["_at"] = p.x .. "," .. p.y .. "/" .. tostring(p:exists()) .. "/" .. #no["pipe_*"]',
  'end',
].join('\n');

const level = () =>
  ({
    id: 'test:inventar',
    title: 'Inventar',
    author: 'test',
    license: 'GPL',
    map: ['########', '#@.....#', '#......#', '#a....a#', '########'],
    legend: { a: { stone: 'st_oxyd', symbol: 'A' } },
    objects: [{ x: 1, y: 1, k: 'it_banana', a: { name: 'pipe_exit' } }],
    lua: { code: CODE, kinds: {}, named: [] },
  }) as unknown as LevelFile;

const steps = (s: GameSession, n: number) => {
  for (let i = 0; i < n; i++) s.step({ fx: 0, fy: 0, ax: 0, ay: 0 });
};

describe('named items in an inventory (Pipes and Plumbing: the banana pipe_exit)', () => {
  it('is at (-1, player) while carried and the same object where it is dropped', async () => {
    const s = await GameSession.create(level(), { seed: 1, startLua });
    s.lua!.callback('where', true, '');
    expect(s.luaHost!.world('_at')).toBe('1,1/true/1');
    steps(s, 3);
    expect(s.objects.inventory).toEqual(['it_banana']);
    s.lua!.callback('where', true, '');
    expect(s.luaHost!.world('_at')).toBe('-1,0/false/1');
    const m = s.physics.marbles[0];
    m.pos.x = 4.5;
    m.pos.y = 2.5;
    m.vel.x = 0;
    m.vel.y = 0;
    steps(s, 1);
    expect(s.dropItem()).toBe(true);
    s.lua!.callback('where', true, '');
    expect(s.lua!.lastError).toBe('');
    expect(s.luaHost!.world('_at')).toBe('4,2/true/1');
  });
});
