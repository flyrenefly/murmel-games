import { describe, expect, it } from 'vitest';
import { startLuaNode } from '../lua/node';
import type { LevelFile } from './level';
import { ALL_FACES, EAST, ObjectWorld, WEST, type ObjectDef } from './objects';
import { GameSession, type StartLua } from './session';

/**
 * Differences from Enigma that made levels unsolvable (found by playing Step gently!, Khun Phan,
 * Involution, Cross Mail, No way out? and Parish Fair with bots in December 2026).
 */

const startLua: StartLua = (code, host, libs, oldApi) => startLuaNode(code, host, libs, oldApi);
const NO = { fx: 0, fy: 0, ax: 0, ay: 0 };

function world(defs: ObjectDef[]): ObjectWorld {
  const w = new ObjectWorld(defs, 10);
  w.marbleAt(0, 0);
  return w;
}

/** A push from the west into the face of the stone at (col, 0). */
const push = (w: ObjectWorld, col: number) => w.hit(col, 0, 0, -1, 0, -6, 6, 0, 0);

const level = (extra: Record<string, unknown>): LevelFile =>
  ({
    id: 'test:enigmatreue',
    title: 'Enigmatreue',
    author: 'test',
    license: 'GPL',
    map: ['##########', '#a......@#', '#........#', '#a.......#', '##########'],
    legend: { a: { stone: 'st_oxyd', symbol: 'A' } },
    ...extra,
  }) as unknown as LevelFile;

describe('YinyangStone', () => {
  it('turns again and again (loop is true by default), only once with loop=false (Involution)', () => {
    const after = (a: Record<string, string>) => {
      const w = world([{ x: 3, y: 0, k: 'st_yinyang', a }]);
      w.hit(3, 0);
      w.update(10);
      w.update(2000);
      return w.objects[0].state;
    };
    expect(after({})).toBe(0);
    expect(after({ loop: 'true' })).toBe(0);
    expect(after({ loop: 'false' })).toBe(2);
  });
});

describe('OneWayStone with a colour', () => {
  const at = (k: string, color: number, a: Record<string, string> = {}) => world([{ x: 3, y: 0, k, a }]).blockAt(3, 0, color);

  it('lets actors of its own colour pass with the arrow, the others not at all (Involution)', () => {
    expect(at('st_oneway_white_e', 1)).toBe(EAST);
    expect(at('st_oneway_white_e', 0)).toBe(ALL_FACES);
    expect(at('st_oneway_black_w', 0)).toBe(WEST);
    expect(at('st_oneway_black_w', 1)).toBe(ALL_FACES);
    expect(at('st_oneway', 1, { color: '1', orientation: '2' })).toBe(EAST);
    expect(at('st_oneway_e', 1)).toBe(EAST);
  });
});

describe('MirrorStone', () => {
  it('starts in the exported state when neither orientation nor the kind says it (No way out?)', () => {
    const state = (k: string, a: Record<string, string>) => world([{ x: 3, y: 0, k, a }]).objects[0].state;
    expect([0, 1, 2, 3].map((s) => state('st_mirror', { $state: String(s) }))).toEqual([0, 1, 2, 3]);
    expect(state('st_mirror', { orientation: '1', $state: '1' })).toBe(1);
    expect(state('st_mirror_slab_w', {})).toBe(0);
    expect(state('st_mirror', {})).toBe(3);
  });
});

describe('Trigger under a stone', () => {
  const trigger: ObjectDef = { x: 4, y: 0, k: 'it_trigger', a: {} };
  const pressed = (w: ObjectWorld) => w.objects.find((o) => o.cls === 'trigger')!.state;

  it('is pressed by every stone that does not float: swap stone, mirror, boulder, … (Parish Fair)', () => {
    for (const k of ['st_swap', 'st_pull', 'st_mirror_slab', 'st_ice', 'st_chess_black', 'st_turnstilearm_n', 'st_switch', 'st_puzzle']) {
      const w = world([trigger]);
      const o = w.create(k, 4, 0, {});
      expect([k, pressed(w)]).toEqual([k, 1]);
      w.remove(o!);
      expect([k, pressed(w)]).toEqual([k, 0]);
    }
  });

  it('is not pressed by a floating one: door, one-way, passage, grate, hollow impulse stone', () => {
    for (const k of ['st_door_a', 'st_oneway_e', 'st_passage_black', 'st_grate', 'st_chameleon', 'st_stoneimpulse_hollow']) {
      const w = world([trigger]);
      w.create(k, 4, 0, {});
      expect([k, pressed(w)]).toEqual([k, 0]);
    }
  });

  it('a turnstile arm that swings onto it presses it and lets go when it leaves', () => {
    const w = new ObjectWorld(
      [
        { x: 4, y: 2, k: 'st_turnstile_green' },
        { x: 4, y: 1, k: 'st_turnstilearm_n' },
        { x: 5, y: 2, k: 'it_trigger' },
        { x: 4, y: 1, k: 'it_trigger', a: { $state: '1' } },
      ],
      10,
    );
    w.marbleAt(0, 0);
    w.hit(4, 1, 0, -1, 0, -6, 6, 0, 0);
    expect(w.objects[1]).toMatchObject({ col: 5, row: 2 });
    expect([w.objects[2].state, w.objects[3].state]).toEqual([1, 0]);
  });

  it('is pressed by a plain stone Lua sets, not by a hollow one', async () => {
    const s = await GameSession.create(
      level({
        objects: [{ x: 4, y: 2, k: 'it_trigger', a: { name: 't' } }],
        lua: {
          code: 'function voll() wo[po(4, 2)] = {"st_lightglass"} end function hohl() wo[po(4, 2)] = {"st_lightglass_hollow"} end function weg() wo[po(4, 2)] = {"st_nil"} end',
          kinds: { st_lightglass: 'st_lightglass', st_lightglass_hollow: 'st_lightglass', st_nil: 'nil' },
          named: [],
        },
      }),
      { seed: 1, startLua },
    );
    const t = s.objects.objects.find((o) => o.name === 't')!;
    const states = ['voll', 'hohl', 'voll', 'weg'].map((f) => {
      s.lua!.callback(f, true, '');
      return t.state;
    });
    expect(s.lua!.lastError ?? '').toBe('');
    expect(states).toEqual([1, 0, 1, 0]);
  });
});

describe('the item in hand (player::WieldedItemIs)', () => {
  it("a stone looks at the item of the marble that hits it, not at the steered marble's (Parish Fair)", async () => {
    const s = await GameSession.create(
      level({
        actors: [{ k: 'ac_marble_white', x: 2.5, y: 2.5, a: { passive: 'true' } }],
        objects: [
          { x: 4, y: 2, k: 'st_oneway_e', a: { name: 'weiss' } },
          { x: 6, y: 1, k: 'st_oneway_e', a: { name: 'schwarz' } },
          { x: -1, y: 1, k: 'it_magicwand' },
        ],
      }),
      { seed: 1 },
    );
    const state = (n: string) => s.objects.objects.find((o) => o.name === n)!.state;
    expect(s.physics.current).toBe(0);
    s.physics.kick(1, 0, 0);
    s.physics.marbles[1].pos.x = 5.8;
    s.physics.marbles[1].vel.x = -5; // white, with the wand, against the arrow of the stone at x = 4
    s.physics.marbles[0].pos.x = 7.8;
    s.physics.marbles[0].vel.x = -5; // black, steered, without it
    for (let i = 0; i < 120; i++) s.step(NO);
    expect(state('weiss')).toBe(0);
    expect(state('schwarz')).toBe(2);
  });
});

describe('RubberbandStone', () => {
  it('is pushed with the magic wand only (Parish Fair)', () => {
    const w = world([{ x: 4, y: 0, k: 'st_rubberband' }]);
    push(w, 4);
    expect(w.objects[0].col).toBe(4);
    w.inventories[0].unshift('it_magicwand');
    push(w, 4);
    expect(w.objects[0].col).toBe(5);
    w.hit(5, 0, 0, -1, 0, -2, 2, 0, 0); // too slow
    expect(w.objects[0].col).toBe(5);
  });

  it('takes its band along and adds no second one', async () => {
    const s = await GameSession.create(level({ objects: [{ x: 4, y: 1, k: 'st_rubberband' }, { x: -1, y: 0, k: 'it_magicwand' }] }), { seed: 1 });
    const m = s.physics.marbles[0];
    m.pos.x = 5.5;
    m.vel.x = -6;
    for (let i = 0; i < 100 && s.objects.objects[0].col === 4; i++) s.step(NO);
    s.step(NO);
    expect(s.objects.objects[0].col).toBe(3);
    expect(s.physics.rubbers.length).toBe(1);
    expect(s.physics.hasRubberTo(0, 3.5, 1.5)).toBe(true);
  });
});

describe('who steers and owns an actor (attributes controllers and owner)', () => {
  const run = async (extra: Record<string, unknown>, steps = 80) => {
    const s = await GameSession.create(level(extra), { seed: 1 });
    const push = () => {
      const before = s.physics.marbles.map((m) => m.pos.y);
      const enemies = s.physics.enemies.map((e) => e.pos.y);
      for (let i = 0; i < steps; i++) s.step({ fx: 0, fy: 0, ax: 0, ay: 1 });
      const moved = (from: number[], now: number[]) => now.map((y, i) => Math.abs(y - from[i]) > 0.01);
      return { marbles: moved(before, s.physics.marbles.map((m) => m.pos.y)), enemies: moved(enemies, s.physics.enemies.map((e) => e.pos.y)) };
    };
    return { s, push };
  };

  it('controllers 0: pearl and killer stay where they are (Step gently!)', async () => {
    const actors = (a: Record<string, string>) => [
      { k: 'ac_pearl_white', x: 3.5, y: 1.5, a },
      { k: 'ac_killer_white', x: 5.5, y: 1.5, a },
    ];
    expect((await run({ actors: actors({}) })).push()).toEqual({ marbles: [true, true], enemies: [true] });
    expect((await run({ actors: actors({ controllers: '0' }) })).push()).toEqual({ marbles: [true, false], enemies: [false] });
  });

  it('two pearls of two players: the yin-yang leads from one to the other (More Gaps)', async () => {
    const { s, push } = await run({
      mainPearl: { k: 'ac_pearl_black', a: { controllers: '1', owner: '0' } },
      actors: [{ k: 'ac_pearl_white', x: 3.5, y: 1.5, a: { controllers: '2', owner: '1' } }],
    });
    expect(s.objects.inventories.map((i) => i[0])).toEqual(['it_yinyang', 'it_yinyang']);
    expect(push().marbles).toEqual([true, false]);
    expect(s.act('drop')).toBe(true);
    expect([s.physics.current, s.objects.player]).toEqual([1, 1]);
    for (let i = 0; i < 2000; i++) s.step(NO);
    expect(push().marbles[0]).toBe(false);
  });

  it('controllers 3: both marbles roll together (Maze for Two)', async () => {
    const { push } = await run({
      mainPearl: { k: 'ac_marble_black', a: { controllers: '3' } },
      actors: [{ k: 'ac_marble_white', x: 3.5, y: 1.5, a: { controllers: '3', passive: 'true' } }],
    });
    expect(push().marbles).toEqual([true, true]);
  });

  it("a level's own yin-yang steers the other marble, which rests until then (Cross Mail, The Deadly Hollows)", async () => {
    for (const other of [{ k: 'ac_marble_white', a: { passive: 'true' } }, { k: 'ac_marble_black', a: { controllers: '2', owner: '1', passive: 'true' } }]) {
      const { s, push } = await run({ actors: [{ ...other, x: 3.5, y: 1.5 }], objects: [{ x: -1, y: 0, k: 'it_yinyang' }] });
      expect(s.objects.inventories.map((i) => i.filter((k) => k === 'it_yinyang').length)).toEqual([1, 0]);
      expect(push().marbles).toEqual([true, false]);
      s.act('drop');
      expect([s.physics.current, s.objects.player]).toEqual([1, 1]);
    }
  });
});
