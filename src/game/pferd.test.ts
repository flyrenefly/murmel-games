import { describe, expect, it } from 'vitest';
import { startLuaNode } from '../lua/node';
import type { LevelFile } from './level';
import { GameSession, type StartLua } from './session';

const startLua: StartLua = (code, host, libs, oldApi) => startLuaNode(code, host, libs, oldApi);
const NO = { fx: 0, fy: 0, ax: 0, ay: 0 };

const level = (extra: Record<string, unknown>): LevelFile =>
  ({
    id: 'test:pferd',
    title: 'Pferd',
    author: 'test',
    license: 'GPL',
    map: ['##########', '#a......@#', '#........#', '#a.......#', '##########'],
    legend: { a: { stone: 'st_oxyd', symbol: 'A' } },
    ...extra,
  }) as unknown as LevelFile;

const COUNT = {
  code: `log = ""
function pressed(value, sender) log = log .. tostring(value) .. " "; wo["_log"] = log end
function reached(value, sender) wo["_reached"] = true; sender.destination = po(3, 2) end`,
  kinds: {},
  named: [],
};

async function run(file: LevelFile, steps: number): Promise<GameSession> {
  const s = await GameSession.create(file, { seed: 1, startLua });
  for (let i = 0; i < steps; i++) s.step(NO);
  expect(s.lua?.lastError ?? '').toBe('');
  return s;
}

/** Trigger.cc / ScalesFloor.cc: every actor that does not fly presses them, not only marbles. */
describe('other actors on triggers and scales', () => {
  it('a horse on a trigger at the start presses it without an action; leaving and entering act', async () => {
    const s = await run(
      level({
        objects: [{ x: 3, y: 2, k: 'it_trigger', a: { target: 'pressed' } }],
        actors: [{ k: 'ac_horse', x: 3.5, y: 2.5, a: { dests: '5.5,2.5;3.5,2.5', loop: 'true' } }],
        lua: COUNT,
      }),
      1,
    );
    const trigger = s.objects.objects.find((o) => o.kind === 'it_trigger')!;
    expect(trigger.state).toBe(1);
    expect(s.luaHost!.world('_log')).toBeFalsy();
    for (let i = 0; i < 2400 && !/true/.test(String(s.luaHost!.world('_log') ?? '')); i++) s.step(NO);
    expect(s.luaHost!.world('_log')).toBe('false true ');
  });

  it('a trigger stays pressed while one of two actors is on it', async () => {
    const s = await run(
      level({
        objects: [{ x: 3, y: 2, k: 'it_trigger', a: { target: 'pressed' } }],
        actors: [{ k: 'ac_horse', x: 3.3, y: 2.5, a: { dests: '6.5,2.5', loop: 'false' } }, { k: 'ac_bug', x: 3.5, y: 2.2 }],
        lua: COUNT,
      }),
      1,
    );
    s.physics.enemies[1].pos.y = 2.1;
    s.physics.enemies[0].pos.x = 6.5;
    s.step(NO);
    expect(s.luaHost!.world('_log')).toBeFalsy();
    s.physics.enemies[1].pos.x = 5.5;
    s.step(NO);
    expect(s.luaHost!.world('_log')).toBe('false ');
  });

  it('scales weigh it (horse 1.2)', async () => {
    const at = async (min: string) => {
      const s = await run(level({ objects: [{ x: 3, y: 2, k: 'fl_scales', a: { min } }], actors: [{ k: 'ac_horse', x: 3.5, y: 2.5 }] }), 2);
      return s.objects.objects.find((o) => o.kind === 'fl_scales')!.state;
    };
    expect(await at('1.1')).toBe(1);
    expect(await at('1.3')).toBe(0);
  });
});

/** BoulderStone::on_impulse: a rotator's impulse turns the boulder into its direction (Enignimm). */
describe('a rotator next to a boulder', () => {
  it('sends it off in the direction of the impulse, not back and forth', async () => {
    // counterclockwise: the boulder west of it goes south, then rolls on to the wall
    const s = await run(level({ map: ['##########', '#a.......#', '#........#', '#a......@#', '#........#', '##########'], objects: [{ x: 4, y: 1, k: 'st_boulder_e', a: { orientation: '2' } }, { x: 5, y: 1, k: 'st_rotator_ccw', a: {} }] }), 1600);
    const b = s.objects.objects.find((o) => o.cls === 'boulder')!;
    expect([b.col, b.row, b.state]).toEqual([4, 4, 1]);
  });
});

/** player::WieldedItemIs(actor) and Horse::afterStoneBounce. */
describe('a horse at a boulder', () => {
  const boulder = (owner: Record<string, string>, items: unknown[]) =>
    level({
      objects: [{ x: 5, y: 1, k: 'st_boulder_e', a: { orientation: '2' } }, ...items],
      map: ['##########', '#a....#.@#', '#........#', '#a.......#', '##########'],
      actors: [{ k: 'ac_horse', x: 5.5, y: 3.4, a: { dests: '5.5,1.5', loop: 'false', target: 'reached', ...owner } }],
      lua: COUNT,
    });
  const turned = (s: GameSession) => s.objects.objects.some((o) => o.cls === 'boulder' && (o.col !== 5 || o.state === 0));

  it('turns it with the wand its owner wields; the touched target counts as reached', async () => {
    const s = await run(boulder({ owner: '1' }, [{ x: -1, y: 1, k: 'it_magicwand', a: {} }]), 800);
    expect(turned(s)).toBe(true);
    expect(s.luaHost!.world('_reached')).toBeTruthy();
    expect(s.physics.enemies[0].dests).toEqual([[3.5, 2.5]]);
  });

  it('the wand of the other player does not help it', async () => {
    const s = await run(boulder({ owner: '1' }, [{ x: -1, y: 0, k: 'it_magicwand', a: {} }]), 800);
    expect(s.objects.objects.find((o) => o.cls === 'boulder')!.state).toBe(2);
    expect(s.luaHost!.world('_reached')).toBeTruthy();
  });

  it('a horse without owner wields nothing', async () => {
    const s = await run(boulder({}, [{ x: -1, y: 0, k: 'it_magicwand', a: {} }]), 800);
    expect(s.objects.objects.find((o) => o.cls === 'boulder')!.state).toBe(2);
  });
});
