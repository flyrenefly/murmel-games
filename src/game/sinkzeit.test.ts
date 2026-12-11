import { describe, expect, it } from 'vitest';
import { startLuaNode } from '../lua/node';
import type { LevelFile } from './level';
import { PHYSICS_DT } from './physics';
import { GameSession, type StartLua } from './session';

const startLua: StartLua = (code, host, libs, oldApi) => startLuaNode(code, host, libs, oldApi);
const idle = { fx: 0, fy: 0, ax: 0, ay: 0 };
const STEPS_PER_SECOND = Math.round(1 / PHYSICS_DT);

/** The marble starts on water (w) or swamp (s) in the middle; world: the level's world attributes. */
const level = (floor: 'fl_water' | 'fl_swamp', world: Record<string, string> = {}, lua?: string) =>
  ({
    id: 'enigma:sinkzeit',
    title: 'Sinkzeit',
    author: 'test',
    license: 'GPL',
    map: ['#######', '#a...a#', '#..@..#', '#######'],
    legend: { a: { stone: 'st_oxyd', symbol: 'A' }, '@': { floor, start: true } },
    world,
    ...(lua ? { lua: { code: lua, kinds: {}, named: [] } } : {}),
  }) as unknown as LevelFile;

const run = (s: GameSession, seconds: number): void => {
  for (let i = 0; i < seconds * STEPS_PER_SECOND; i++) s.step(idle);
};

describe('sink times per level (WorldProxy SwampSinkTime/WaterSinkTime)', () => {
  it('water without a sink time of its own: the marble drowns at once', async () => {
    const s = await GameSession.create(level('fl_water'), { seed: 1 });
    run(s, 0.1);
    expect(s.falls).toBe(1);
  });

  it('WaterSinkTime 1: the marble sinks slowly in water and is gone after about a second', async () => {
    const s = await GameSession.create(level('fl_water', { WaterSinkTime: '1' }), { seed: 1 });
    run(s, 0.5);
    expect(s.falls).toBe(0);
    expect(s.physics.marbles[0].sink).toBeGreaterThan(2);
    run(s, 0.7);
    expect(s.falls).toBe(1);
  });

  it('SwampSinkTime 8 from the level world: slower than the default 7/4 s', async () => {
    const slow = await GameSession.create(level('fl_swamp', { SwampSinkTime: '8' }), { seed: 1 });
    expect(slow.physics.swampSinkSpeed).toBeCloseTo(7 / 8);
    run(slow, 2.5);
    expect(slow.falls).toBe(0);
    const normal = await GameSession.create(level('fl_swamp'), { seed: 1 });
    run(normal, 2.5);
    expect(normal.falls).toBe(1);
  });

  it('Lua reads the sink times as Enigma does (default 1.75 and 0) and may set them during play', async () => {
    const s = await GameSession.create(level('fl_swamp', {}, 'function f()\n  wo["_r"] = wo["SwampSinkTime"] .. "/" .. wo["WaterSinkTime"]\n  wo["WaterSinkTime"] = 3.5\nend'), { seed: 1, startLua });
    s.lua!.callback('f', true, '');
    expect(s.luaHost!.world('_r')).toBe('1.75/0');
    expect(s.physics.waterSinkSpeed).toBeCloseTo(2);
  });
});
