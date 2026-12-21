import { describe, expect, it } from 'vitest';
import { parseLevel } from './level';
import { NORTH, SOUTH } from "./objects";
import { DEFAULT_MOUSE_SPEED, floorProps, JUMP_SECONDS, MARBLE_RADIUS, PHYSICS_DT, PhysicsWorld, type Contact } from './physics';

const level = parseLevel({
  id: 't',
  title: 'T',
  author: 'x',
  license: 'GPL',
  map: ['#########', '#@.....A#', '#.......#', '#A......#', '#########'],
});

function run(w: PhysicsWorld, seconds: number, contacts: Contact[] = []): Contact[] {
  const n = Math.round(seconds / PHYSICS_DT);
  for (let i = 0; i < n; i++) w.step((c) => contacts.push(c));
  return contacts;
}

describe('PhysicsWorld (Enigma model)', () => {
  it('keeps actors inside the world without border stones (World::move_actor; Encased clears its walls)', () => {
    const open = parseLevel({ id: 'o', title: 'O', author: 'x', license: 'GPL', map: ['@...A', '....A'], legend: { '.': { floor: 'fl_gray' }, '@': { floor: 'fl_gray', start: true }, A: { stone: 'st_oxyd', symbol: 'A' } } });
    for (const [vx, vy] of [[-40, -40], [-40, 5], [5, -40], [-3, -60]]) {
      const w = new PhysicsWorld(open);
      w.marbles[0].vel.x = vx;
      w.marbles[0].vel.y = vy;
      for (let i = 0; i < 400; i++) {
        w.step(() => {});
        const { x, y } = w.marbles[0].pos;
        expect(x >= 0 && x < 5 && y >= 0 && y < 2, `${vx},${vy} step ${i}: ${x},${y}`).toBe(true);
      }
    }
    // a stone at the edge of the world over the marble (Encased draws its walls anew every second)
    const walled = parseLevel({ id: 'w', title: 'W', author: 'x', license: 'GPL', map: ['#...A', '@...A'], legend: { '.': { floor: 'fl_gray' }, '@': { floor: 'fl_gray', start: true }, A: { stone: 'st_oxyd', symbol: 'A' } } });
    const w = new PhysicsWorld(walled);
    w.marbles[0].pos.x = 0.25;
    w.marbles[0].pos.y = 0.2;
    w.marbles[0].vel.y = -5;
    for (let i = 0; i < 100; i++) {
      w.step(() => {});
      const { x, y } = w.marbles[0].pos;
      expect(x >= 0 && y >= 0, `step ${i}: ${x},${y}`).toBe(true);
    }
  });

  it('starts at the centre of the start cell', () => {
    const w = new PhysicsWorld(level);
    expect(w.position).toEqual({ x: 1.5, y: 1.5 });
  });

  it('turns a mouse movement into a velocity like Enigma: speed × px × adhesion × 10 ms', () => {
    const w = new PhysicsWorld(level);
    w.addMouseForce(DEFAULT_MOUSE_SPEED * 10, 0); // 10 px to the right
    run(w, 0.01);
    const expected = DEFAULT_MOUSE_SPEED * 10 * floorProps('fl_gray').adhesion * 0.01;
    // minus a little friction during the tick
    expect(w.velocity.x).toBeGreaterThan(expected * 0.9);
    expect(w.velocity.x).toBeLessThanOrEqual(expected);
    // the force only lasts one tick
    const v = w.velocity.x;
    run(w, 0.05);
    expect(w.velocity.x).toBeLessThan(v);
  });

  it('a jump (it_spring) lasts 0.56 s without friction or mouse force, then the marble lands', () => {
    const w = new PhysicsWorld(level);
    w.setVelocity(1, 0);
    expect(w.jump()).toBe(true);
    expect(w.jump()).toBe(false); // no second jump in the air
    w.addMouseForce(DEFAULT_MOUSE_SPEED * 50, 0);
    run(w, 0.3);
    expect(w.velocity.x).toBeCloseTo(1, 6); // neither mouse nor friction act
    expect(w.marbles[0].jump).toBeGreaterThan(0);
    run(w, JUMP_SECONDS - 0.3 + 0.02);
    expect(w.marbles[0].jump).toBe(0);
    run(w, 0.2);
    expect(w.velocity.x).toBeLessThan(1); // friction again
  });

  it('pearls (ac_pearl_white) are small balls that always follow the mouse and are skipped by the swap', () => {
    const lv = parseLevel({
      id: 'p', title: 'P', author: 'x', license: 'GPL',
      map: ['#########', '#@.....A#', '#.......#', '#A......#', '#########'],
      actors: [{ k: 'ac_pearl_white', x: 4.5, y: 2.5 }],
    });
    const w = new PhysicsWorld(lv);
    expect(w.marbles).toHaveLength(2);
    expect(w.marbles[1]).toMatchObject({ pearl: true, color: 1 });
    expect(w.marbles[1].radius).toBeCloseTo(13 / 64);
    expect(w.steerable).toBe(1);
    expect(w.swap()).toBe(false);
    w.addMouseForce(DEFAULT_MOUSE_SPEED * 10, 0);
    run(w, 0.01);
    expect(w.marbles[1].vel.x).toBeGreaterThan(0); // follows the mouse
    // lighter than the marble: the same mouse force gives more speed
    expect(w.marbles[1].vel.x).toBeGreaterThan(w.marbles[0].vel.x);
  });

  it('a white marble without yin-yang (passive) ignores the mouse until a yin-yang item swaps to it', () => {
    const lv = parseLevel({
      id: 'w', title: 'W', author: 'x', license: 'GPL',
      map: ['#########', '#@.....A#', '#.......#', '#A......#', '#########'],
      actors: [{ k: 'ac_marble_white', x: 5.5, y: 2.5, a: { passive: 'true' } }],
    });
    const w = new PhysicsWorld(lv);
    expect(w.marbles[1].passive).toBe(true);
    expect(w.steerable).toBe(1); // no swap button
    w.addMouseForce(DEFAULT_MOUSE_SPEED * 10, 0);
    run(w, 0.01);
    expect(w.marbles[0].vel.x).toBeGreaterThan(0);
    expect(w.marbles[1].vel.x).toBe(0);
    // it_yinyang (player::SwapPlayers): now the white marble follows the mouse
    expect(w.swap()).toBe(true);
    expect(w.current).toBe(1);
    w.addMouseForce(DEFAULT_MOUSE_SPEED * 10, 0);
    run(w, 0.01);
    expect(w.marbles[1].vel.x).toBeGreaterThan(0);
  });

  it('a second black marble follows the mouse together with the first and is no swap target', () => {
    const lv = parseLevel({
      id: 'b', title: 'B', author: 'x', license: 'GPL',
      map: ['#########', '#@.....A#', '#.......#', '#A......#', '#########'],
      actors: [{ k: 'ac_marble_black', x: 5.5, y: 2.5 }],
    });
    const w = new PhysicsWorld(lv);
    expect(w.marbles[1]).toMatchObject({ color: 0, follow: true });
    expect(w.steerable).toBe(1);
    expect(w.swap()).toBe(false);
    w.addMouseForce(DEFAULT_MOUSE_SPEED * 10, 0);
    run(w, 0.01);
    expect(w.marbles[1].vel.x).toBeCloseTo(w.marbles[0].vel.x, 6);
  });

  it('friction slows the marble down to a stop', () => {
    const w = new PhysicsWorld(level);
    w.setVelocity(2, 0);
    run(w, 3);
    expect(Math.abs(w.velocity.x)).toBeLessThan(0.05);
  });

  it('bounces off a wall elastically and never enters it', () => {
    const w = new PhysicsWorld(level);
    w.setVelocity(0, -3);
    const contacts = run(w, 0.3);
    expect(w.velocity.y).toBeGreaterThan(0);
    expect(w.position.y).toBeGreaterThanOrEqual(1 + MARBLE_RADIUS - 1e-6);
    expect(contacts.some((c) => c.kind === 'wall')).toBe(true);
  });

  it('a fast hit on a signal stone is reported once, a slow touch is not', () => {
    const fast = new PhysicsWorld(level);
    fast.setVelocity(20, 0);
    const hits = run(fast, 1).filter((c) => c.kind === 'signal');
    expect(hits.length).toBe(1);
    expect(hits[0]).toMatchObject({ kind: 'signal', index: 0 });

    // Gentle push: terminal speed (F / friction)^(1/0.8) ≈ 0.17 tiles/s, below the hit speed.
    const slow = new PhysicsWorld(level);
    slow.respawn(6.5, 1.5);
    slow.setAxisForce(0.4, 0);
    const slowContacts = run(slow, 4);
    expect(slow.position.x).toBeCloseTo(7 - MARBLE_RADIUS, 2); // it did reach the stone
    expect(slowContacts.filter((c) => c.kind === 'signal').length).toBe(0);
  });

  it('pressing into a wall does not make the marble jitter', () => {
    const w = new PhysicsWorld(level);
    w.setAxisForce(0, -10);
    run(w, 3);
    expect(Math.abs(w.velocity.y)).toBeLessThan(0.05);
    expect(w.position.y).toBeCloseTo(1 + MARBLE_RADIUS, 3);
  });

  it('Enigma stone contact (MurmelStoneContact) bounces without pushing the marble out of the stone', () => {
    const hit = (enigma: boolean) => {
      const w = new PhysicsWorld(level);
      w.enigmaStoneContact = enigma;
      w.respawn(4.5, 1 + MARBLE_RADIUS + 0.05);
      w.setVelocity(0, -60);
      let y = Infinity;
      for (let i = 0; i < 40; i++) {
        w.step(() => {});
        y = Math.min(y, w.position.y);
      }
      return { y, vy: w.velocity.y };
    };
    const murmel = hit(false);
    const enigma = hit(true);
    expect(murmel.y).toBeCloseTo(1 + MARBLE_RADIUS, 6);
    expect(enigma.y).toBeLessThan(1 + MARBLE_RADIUS - 0.05);
    expect(enigma.vy).toBeGreaterThan(40); // bounced back (friction slows it a little)
  });

  it('does not tunnel through a wall at maximum speed', () => {
    const w = new PhysicsWorld(level);
    w.setVelocity(0, 70);
    run(w, 0.2);
    expect(w.position.y).toBeLessThanOrEqual(4 - MARBLE_RADIUS + 1e-6);
    expect(w.position.y).toBeGreaterThan(1);
  });

  it("door d blocks only its closed faces, and only from outside", () => {
    // closed door in cell (4, 2) with faces north and south
    const blockers = { blockAt: (c: number, r: number) => (c === 4 && r === 2 ? NORTH | SOUTH : 0) };
    const across = new PhysicsWorld(level, blockers);
    across.respawn(2.5, 2.5);
    across.setVelocity(12, 0);
    run(across, 0.6);
    expect(across.position.x).toBeGreaterThan(5); // rolled through west to east
    const down = new PhysicsWorld(level, blockers);
    down.respawn(4.5, 1.5);
    down.setVelocity(0, 4);
    const contacts = run(down, 0.3);
    expect(down.position.y).toBeLessThan(2); // bounced off the north face
    expect(contacts.some((c) => c.kind === "object" && c.col === 4 && c.row === 2)).toBe(true);
  });
});

describe('other actors (rotor, top, killer)', () => {
  const arena = (actors: { k: string; x: number; y: number; a?: Record<string, string> }[]) =>
    parseLevel({
      id: 'a',
      title: 'A',
      author: 'x',
      license: 'GPL',
      map: ['############', '#@........A#', '#..........#', '#..........#', '#A.........#', '############'],
      actors,
    });

  it('a rotor within range chases the marble and shatters it on contact', () => {
    const w = new PhysicsWorld(arena([{ k: 'ac_rotor', x: 6.5, y: 1.5, a: { range: '8', strength: '20' } }]));
    const contacts = run(w, 3);
    expect(contacts.some((c) => c.kind === 'actor' && c.actor === 'rotor')).toBe(true);
  });

  it('a rotor out of range goes home and stays there', () => {
    const w = new PhysicsWorld(arena([{ k: 'ac_rotor', x: 9.5, y: 3.5, a: { range: '2', strength: '20' } }]));
    const r = w.enemies[0];
    r.vel.x = -3;
    const contacts = run(w, 4);
    expect(contacts.some((c) => c.kind === 'actor')).toBe(false);
    expect(Math.hypot(r.pos.x - 9.5, r.pos.y - 3.5)).toBeLessThan(0.3);
  });

  it('the killer follows the mouse faster than the marble (twice the force, less mass)', () => {
    const w = new PhysicsWorld(arena([{ k: 'ac_killer_white', x: 1.5, y: 3.5 }]));
    w.addMouseForce(DEFAULT_MOUSE_SPEED * 10, 0);
    run(w, 0.01);
    const k = w.enemies[0];
    expect(k.vel.x).toBeGreaterThan(w.velocity.x * 2.5);
    expect(k.radius).toBeCloseTo(13 / 64);
  });

  it('actors bounce off stones and off each other without hitting the stones', () => {
    const w = new PhysicsWorld(arena([
      { k: 'ac_top', x: 5.2, y: 3.5, a: { gohome: 'false', range: '0' } },
      { k: 'ac_top', x: 5.9, y: 3.5, a: { gohome: 'false', range: '0' } },
    ]));
    const [a, b] = w.enemies;
    a.vel.x = 4;
    b.vel.x = -4;
    const contacts: Contact[] = [];
    for (let i = 0; i < 400 && a.vel.x > 0; i++) run(w, PHYSICS_DT, contacts);
    expect(a.vel.x).toBeLessThan(0); // exchanged velocities
    expect(b.vel.x).toBeGreaterThan(0);
    expect(b.pos.x - a.pos.x).toBeGreaterThan(0.45);
    expect(contacts.filter((c) => c.kind !== 'actor')).toEqual([]);
  });
});

describe('two marbles (black and white, yin-yang)', () => {
  const two = () =>
    new PhysicsWorld(
      parseLevel({
        id: 'b',
        title: 'B',
        author: 'x',
        license: 'GPL',
        map: ['##########', '#@.......#', '#........#', '#.......A#', '#A.......#', '##########'],
        actors: [{ k: 'ac_marble_white', x: 5.5, y: 3.5 }],
      }),
    );

  it('only the steered marble feels the mouse; swap hands it to the other one', () => {
    const w = two();
    expect(w.marbles.map((m) => m.color)).toEqual([0, 1]);
    w.addMouseForce(DEFAULT_MOUSE_SPEED * 10, 0);
    run(w, 0.01);
    expect(w.marbles[0].vel.x).toBeGreaterThan(0);
    expect(w.marbles[1].vel.x).toBe(0);
    expect(w.swap()).toBe(true);
    expect(w.current).toBe(1);
    expect(w.position).toBe(w.marbles[1].pos);
    w.addMouseForce(0, DEFAULT_MOUSE_SPEED * 10);
    run(w, 0.01);
    expect(w.marbles[1].vel.y).toBeGreaterThan(0);
  });

  it('the white marble opens Oxyd stones too and reports itself', () => {
    const w = two();
    w.swap();
    w.setVelocity(15, 0); // white marble at row 3 rolls into the Oxyd stone at (8, 3)
    const hits = run(w, 1).filter((c) => c.kind === 'signal');
    expect(hits[0]).toMatchObject({ kind: 'signal', by: 1, color: 1 });
  });

  it('a falling marble is left alone: the other still rolls', () => {
    const w = two();
    w.setActive(false, 0);
    w.marbles[1].vel.x = 2;
    run(w, 0.1);
    expect(w.marbles[1].pos.x).toBeGreaterThan(5.5);
    w.respawn(1.5, 1.5, 0);
    expect(w.marbles[0].active).toBe(true);
  });
});

describe('rubber bands (ot_rubberband)', () => {
  const banded = (rubbers: unknown[], actors: unknown[] = []) =>
    new PhysicsWorld(
      parseLevel({
        id: 'r',
        title: 'R',
        author: 'x',
        license: 'GPL',
        map: ['############', '#@.........#', '#..........#', '#..........#', '#A........A#', '############'],
        actors,
        rubbers,
      } as never),
    );

  it('a band to a stone pulls the marble back when it is longer than its length', () => {
    const w = banded([{ a: 0, b: [1.5, 1.5], strength: 20, length: 0.5 }]);
    w.respawn(6.5, 1.5);
    run(w, 0.05);
    expect(w.velocity.x).toBeLessThan(0);
  });

  it('max turns it into a rope: the marble cannot get further away', () => {
    const w = banded([{ a: 0, b: [1.5, 2.5], strength: 0, length: 10, max: 2 }]);
    w.setVelocity(15, 0);
    let far = 0;
    for (let i = 0; i < 400; i++) {
      run(w, PHYSICS_DT);
      far = Math.max(far, Math.hypot(w.position.x - 1.5, w.position.y - 2.5));
    }
    expect(far).toBeLessThan(2.1);
  });

  it('a band between two actors pulls both towards each other', () => {
    const w = banded([{ a: 0, b: 1, strength: 20, length: 1 }], [{ k: 'ac_top', x: 8.5, y: 1.5, a: { range: '0', gohome: 'false' } }]);
    run(w, 0.05);
    expect(w.velocity.x).toBeGreaterThan(0);
    expect(w.enemies[0].vel.x).toBeLessThan(0);
    expect(w.rubbers[0].end).toBe(w.enemies[0].pos);
  });
});

describe('floor force (SlopeFloor, force_x/force_y)', () => {
  it('a slope pushes the marble with its constant force; a plain floor does not', () => {
    const w = new PhysicsWorld(
      parseLevel({
        id: 'sl',
        title: 'SL',
        author: 'x',
        license: 'GPL',
        map: ['#########', '#@>>>>>A#', '#A......#', '#########'],
        legend: { '>': { floor: 'fl_slope_pe', force: [25, 0] } },
      }),
    );
    w.respawn(3.5, 1.5);
    run(w, 0.1);
    expect(w.marbles[0].vel.x).toBeGreaterThan(1);
    expect(w.marbles[0].vel.y).toBeCloseTo(0, 6);
    w.respawn(3.5, 2.5);
    run(w, 0.1);
    expect(w.marbles[0].vel.x).toBe(0);
  });
});

describe('hollow stones (OBJBIT_HOLLOW)', () => {
  it('a hollow stone lets the marble through, a normal one stops it', () => {
    const lv = (stone: Record<string, unknown>) =>
      new PhysicsWorld(parseLevel({ id: 'h', title: 'H', author: 'x', license: 'GPL', map: ['#######', '#@.h.A#', '#A....#', '#######'], legend: { h: stone } }));
    const pass = lv({ floor: 'fl_gray', stone: 'st_granite', hollow: true });
    pass.marbles[0].vel.x = 12;
    run(pass, 0.6);
    expect(pass.marbles[0].pos.x).toBeGreaterThan(3.5);
    const stop = lv({ floor: 'fl_gray', stone: 'st_granite' });
    stop.marbles[0].vel.x = 12;
    run(stop, 0.6);
    expect(stop.marbles[0].pos.x).toBeLessThan(3);
  });
});

describe('swamp (fl_swamp)', () => {
  const swamp = () =>
    new PhysicsWorld(
      parseLevel({
        id: 's',
        title: 'S',
        author: 'x',
        license: 'GPL',
        map: ['#######', '#@~~~A#', '#A....#', '#######'],
        legend: { '~': { floor: 'fl_swamp' } },
      }),
    );

  it('a resting marble sinks in 7/4 s and is reported once', () => {
    const w = swamp();
    w.respawn(3.5, 1.5);
    const sunk = run(w, 1.7).filter((c) => c.kind === 'sunk');
    expect(sunk).toEqual([]);
    expect(w.marbles[0].sink).toBeGreaterThan(6);
    const later = run(w, 0.1).filter((c) => c.kind === 'sunk');
    expect(later).toEqual([{ kind: 'sunk', marble: 0 }]);
  });

  it('leaving the swamp resets the depth', () => {
    const w = swamp();
    w.respawn(2.5, 1.5);
    run(w, 0.5);
    expect(w.marbles[0].sink).toBeGreaterThan(1);
    w.respawn(1.5, 2.5);
    run(w, PHYSICS_DT);
    expect(w.marbles[0].sink).toBe(0);
  });
});

describe('fl_yinyang', () => {
  it('yang floor ignores the mouse of the black marble, yin floor lets it act', () => {
    const lv = (floor: string) =>
      parseLevel({ id: 't', title: 'T', author: 'x', license: 'GPL', map: ['#####', '#@YA#', '#A..#', '#####'], legend: { '@': { floor, start: true }, Y: { floor } } });
    for (const [floor, moves] of [['fl_yinyang_yang', false], ['fl_yinyang_yin', true]] as const) {
      const w = new PhysicsWorld(lv(floor));
      w.addMouseForce(DEFAULT_MOUSE_SPEED * 10, 0);
      run(w, 0.01);
      expect(w.position.x > 1.5).toBe(moves);
    }
  });
});

describe('rubber bands at runtime', () => {
  it('st_rubberband adds a band once; scissors cut it and report the cut', () => {
    const w = new PhysicsWorld(level);
    expect(w.hasRubberTo(0, 5.5, 2.5)).toBe(false);
    w.addRubber(0, 5.5, 2.5, { strength: 10 });
    expect(w.hasRubberTo(0, 5.5, 2.5)).toBe(true);
    expect(w.rubbers.length).toBe(1);
    expect(w.cutRubbers(0)).toBe(true);
    expect(w.cutRubbers(0)).toBe(false);
  });
});

describe('it_pin', () => {
  it('spikes add friction: the marble slows down faster', () => {
    const a = new PhysicsWorld(level);
    const b = new PhysicsWorld(level);
    b.marbles[0].spikes = true;
    for (const w of [a, b]) w.setVelocity(3, 0);
    run(a, 0.2);
    run(b, 0.2);
    expect(b.velocity.x).toBeLessThan(a.velocity.x);
  });
});

describe('electric charge', () => {
  it('two marbles with the same charge push each other apart', () => {
    const lv = parseLevel({ id: 't', title: 'T', author: 'x', license: 'GPL', map: ['#########', '#@.....A#', '#.......#', '#A......#', '#########'], actors: [{ k: 'ac_marble_white', x: 2.5, y: 1.5 }] });
    const w = new PhysicsWorld(lv);
    expect(w.marbles.length).toBe(2);
    w.marbles[0].charge = 1;
    w.marbles[1].charge = 1;
    run(w, 0.05);
    expect(w.marbles[0].vel.x).toBeLessThan(0);
    expect(w.marbles[1].vel.x).toBeGreaterThan(0);
  });
});

describe('horse', () => {
  it('a horse rides to its destinations one after another', () => {
    const lv = parseLevel({ id: 't', title: 'T', author: 'x', license: 'GPL', map: ['##########', '#@......A#', '#........#', '#A.......#', '##########'], actors: [{ k: 'ac_horse', x: 2.5, y: 2.5, a: { dests: '6.5,2.5;2.5,2.5', strength: '10' } }] });
    const w = new PhysicsWorld(lv);
    const h = w.enemies[0];
    run(w, 1.5);
    expect(h.pos.x).toBeGreaterThan(4);
    for (let k = 0; k < 400 && h.destIdx === 0; k++) run(w, 0.01);
    expect(h.destIdx).toBe(1);
  });
});

describe('floor friction/adhesion per cell (Floor::get_friction, get_adhesion)', () => {
  const grip = parseLevel({
    id: 'gr',
    title: 'GR',
    author: 'x',
    license: 'GPL',
    map: ['#########', '#@ffffaA#', '#.......#', '#A......#', '#########'],
    legend: { f: { floor: 'fl_gray', friction: 50 }, a: { floor: 'fl_gray', adhesion: 0 } },
  });

  it('a cell with its own friction slows the marble faster than the plain floor of its kind', () => {
    const a = new PhysicsWorld(grip);
    const b = new PhysicsWorld(grip);
    a.respawn(3.5, 2.5);
    b.respawn(3.5, 1.5);
    for (const w of [a, b]) w.setVelocity(1, 0);
    run(a, 0.1);
    run(b, 0.1);
    expect(b.velocity.x).toBeLessThan(a.velocity.x);
  });

  it('a cell without adhesion ignores the mouse; the cell keeps its kind values elsewhere', () => {
    const w = new PhysicsWorld(grip);
    w.respawn(6.5, 1.5);
    w.addMouseForce(20, 0);
    run(w, 0.05);
    expect(w.velocity.x).toBe(0);
    w.respawn(6.5, 2.5);
    w.addMouseForce(20, 0);
    run(w, 0.05);
    expect(w.velocity.x).toBeGreaterThan(0);
    expect(floorProps('fl_gray')).toEqual({ friction: 5, adhesion: 3 });
  });
});

describe('recolouring a marble (InkwellStone → BasicBall "_setcolor")', () => {
  it('a white marble turned glass stays player 2, is glass and no longer white; back to white it is white again', () => {
    const w = new PhysicsWorld(parseLevel({
      id: 'ink', title: 'Ink', author: 'x', license: 'GPL',
      map: ['#########', '#@.....A#', '#.......#', '#A......#', '#########'],
      actors: [{ k: 'ac_marble_white', x: 5.5, y: 2.5 }],
    }));
    const i = w.marbles.findIndex((m) => m.color === 1);
    expect(i).toBeGreaterThan(0);
    expect(w.playerOf(i)).toBe(1);
    expect(w.recolor(i, 2)).toBe(true);
    expect([w.marbles[i].color, w.marbles[i].glass, w.playerOf(i)]).toEqual([2, true, 1]);
    expect(w.recolor(i, 1)).toBe(true);
    expect([w.marbles[i].color, w.marbles[i].glass, w.playerOf(i)]).toEqual([1, false, 1]);
    w.setActive(false, i);
    expect(w.recolor(i, 2)).toBe(false);
  });
});
