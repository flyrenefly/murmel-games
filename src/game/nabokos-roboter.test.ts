import packText from '../../public/levels/enigma/enigma_ix.json?raw';
import { describe, expect, it } from 'vitest';
import { startLuaNode } from '../lua/node';
import type { LevelFile } from './level';
import { GameSession, type StartLua } from './session';

const startLua: StartLua = (code, host, libs, oldApi) => startLuaNode(code, host, libs, oldApi);

/**
 * Nabokos (enigma_ix/ais12_1) with its real level data: the level solves the player's Sokoban puzzle and its
 * robot (the white marble) pushes the boxes into the goal. The robot runs on floors that moveiter sets each
 * 0.1 s with force_x/force_y and friction = 250; without the floor's own friction it overshot and left a box
 * on the way. With the default puzzle (three seeds grown into boxes, no walls) the robot must get all boxes
 * into the goal: the bottom oxyd opens (its state reaches Lua) and the level hands out its verdict.
 * Also needs lua.cc xyObject: an actor's xy() is its grid position, which the robot steers by.
 */
const real = (): LevelFile => {
  const pack = JSON.parse(packText) as { levels: LevelFile[] };
  const l = structuredClone(pack.levels.find((x) => x.title === 'Nabokos')!);
  l.lua!.code += '\nfunction _grow() for b in no["boxes_#*"] do b:message("grow") end end\nfunction _ox() wo["_ox"] = no["bottomoxyd"].state end\n';
  return l;
};

const idle = { fx: 0, fy: 0, ax: 0, ay: 0 };

describe('Nabokos: the robot solves the default puzzle (floor friction per cell from Lua)', () => {
  it('pushes all three boxes into the goal and opens the bottom oxyd', { timeout: 120_000 }, async () => {
    const s = await GameSession.create(real(), { seed: 1, startLua });
    s.lua!.callback('_grow', true, '');
    for (let i = 0; i < 1000; i++) s.step(idle);
    expect(s.lua!.lastError).toBe('');
    s.lua!.callback('startsolve', true, '');
    expect(s.lua!.lastError).toBe('');
    let open = false;
    for (let i = 0; i < 40_000 && !open; i++) {
      s.step(idle);
      if (i % 100 === 0) {
        s.lua!.callback('_ox', true, '');
        open = s.luaHost!.world('_ox') !== '0';
      }
    }
    expect(s.lua!.lastError).toBe('');
    expect(open).toBe(true);
    // the verdict: three boxes in a row are no 25-push puzzle, so the level hands out the spoon and text6
    for (let i = 0; i < 100; i++) s.step(idle);
    expect(s.objects.inventory.some((k) => k.startsWith('it_spoon'))).toBe(true);
  });
});
