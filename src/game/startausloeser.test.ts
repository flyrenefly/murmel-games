import { describe, expect, it } from 'vitest';
import { startLuaNode } from '../lua/node';
import type { LevelFile } from './level';
import { GameSession, type StartLua } from './session';

const startLua: StartLua = (code, host, libs, oldApi) => startLuaNode(code, host, libs, oldApi);
const NO = { fx: 0, fy: 0, ax: 0, ay: 0 };

const level = (extra: Record<string, unknown>): LevelFile =>
  ({
    id: 'test:startausloeser',
    title: 'Startauslöser',
    author: 'test',
    license: 'GPL',
    map: ['##########', '#a......@#', '#........#', '#a.......#', '##########'],
    legend: { a: { stone: 'st_oxyd', symbol: 'A' } },
    ...extra,
  }) as unknown as LevelFile;

async function run(file: LevelFile, steps: number): Promise<GameSession> {
  const s = await GameSession.create(file, { seed: 1, startLua });
  for (let i = 0; i < steps; i++) s.step(NO);
  expect(s.lua?.lastError ?? '').toBe('');
  return s;
}

const named = (s: GameSession, name: string) => s.objects.objects.find((o) => o.name === name)!;

/**
 * Trigger::message "_init": below Enigma compatibility 1.10 a trigger pressed at the start acts. The
 * level data hold the result (the state the doors' and bridges' animation ends in, $settled of the
 * export); only the Lua functions run once more, for what they remember.
 */
describe('triggers pressed at the start', () => {
  const pressed = { x: 4, y: 2, k: 'it_trigger', a: { target: 'b', action: 'openclose', $state: '1' } };
  const box = { x: 4, y: 2, k: 'st_box_wood' };
  const bridge = { x: 6, y: 2, k: 'fl_bridge', a: { name: 'b', $state: '1' } };
  const door = { x: 6, y: 3, k: 'st_door_a', a: { name: 'b', $state: '0' } };

  it('the pressed trigger has acted already: bridge and door keep the state of the level data (Khun Phan, Parish Fair)', async () => {
    for (const $state of ['0', '1']) {
      for (const o of [bridge, door]) {
        const s = await run(level({ compat: 0.92, objects: [pressed, box, { ...o, a: { ...o.a, $state } }] }), 800);
        expect([o.k, named(s, 'b').state]).toEqual([o.k, Number($state)]);
      }
    }
  });

  it('nothing happens from 1.10 on, nor with a trigger that nobody presses', async () => {
    const newer = { ...pressed, a: { ...pressed.a, action: 'toggle' } };
    expect(named(await run(level({ compat: 1.1, objects: [newer, box, bridge] }), 800), 'b').state).toBe(1);
    const free = { ...pressed, a: { ...pressed.a, $state: '0' } };
    expect(named(await run(level({ compat: 0.92, objects: [free, bridge] }), 800), 'b').state).toBe(1);
  });

  it('an old level calls the Lua function, row by row, without moving its doors (No way out?: init sets the variables)', async () => {
    const s = await run(
      level({
        compat: 0.92,
        objects: [
          { x: 4, y: 3, k: 'it_trigger', a: { target: 'second', action: 'callback', $state: '1' } },
          { x: 4, y: 3, k: 'st_box_wood' },
          { x: 5, y: 2, k: 'it_trigger', a: { target: 'first', action: 'callback', $state: '1' } },
          { x: 5, y: 2, k: 'st_box_wood' },
          door,
        ],
        lua: {
          code: 'function first() light = 1 end\nfunction second() light = light + 1; SendMessage("b", "open") end\nfunction later() if light == 2 then SendMessage("b", "open") end end',
          kinds: {},
          named: [],
        },
      }),
      800,
    );
    expect(named(s, 'b').state).toBe(0);
    s.lua!.callback('later', true, '');
    for (let i = 0; i < 800; i++) s.step(NO);
    expect(s.lua?.lastError ?? '').toBe('');
    expect(named(s, 'b').state).toBe(1);
  });
});

describe('attributes that Lua reads', () => {
  it('PassageStone: color is the state, reading and writing (Involution)', async () => {
    const s = await run(
      level({
        objects: [
          { x: 5, y: 2, k: 'st_passage_black', a: { name: 'p', $state: '0', $flavor: 'frame' } },
          { x: 3, y: 2, k: 'it_trigger', a: { target: 'flip' } },
        ],
        actors: [{ k: 'ac_bug', x: 2.5, y: 2.5 }],
        lua: { code: 'function flip() no["p"]["color"] = WHITE - no["p"]["color"] end', kinds: {}, named: [] },
      }),
      1,
    );
    s.physics.enemies[0].pos.x = 3.5;
    s.step(NO);
    expect(s.lua?.lastError ?? '').toBe('');
    expect(named(s, 'p').state).toBe(1);
    s.physics.enemies[0].pos.x = 2.5;
    s.step(NO);
    expect(named(s, 'p').state).toBe(0);
  });

  it('a tile key read from an attribute may look like a number (Cross Mail: _pipe = "9")', async () => {
    const s = await run(
      level({
        objects: [{ x: 3, y: 2, k: 'it_trigger', a: { target: 'set', _pipe: '9' } }],
        actors: [{ k: 'ac_bug', x: 2.5, y: 2.5 }],
        lua: {
          code: 'ti["9"] = {"fl_water"}\nfunction set(value, sender) wo[po(6, 2)] = ti[sender._pipe] end',
          kinds: { fl_water: 'fl_water' },
          named: [],
        },
      }),
      1,
    );
    s.physics.enemies[0].pos.x = 3.5;
    s.step(NO);
    expect(s.lua?.lastError ?? '').toBe('');
    expect(s.level.cells[2 * s.level.width + 6].floor).toBe('fl_water');
  });
});
