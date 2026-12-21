import { type ActorDef, createEnemies, type Enemy, enemyKind, type EnemyKind } from './actors';
import type { Level } from './level';
import { type BodyForce, Rubberband, type RubberDef } from './rubber';
import { ALL_FACES, EAST, NORTH, PANES, SOUTH, WEST } from './objects';
import FLOORS from './floors.generated.json';

// Rolling physics modelled on Enigma (GPL-2.0-or-later, src/world.cc), which
// reproduces the Oxyd feel:
// - mouse movement becomes a force (MouseSpeed × pixels × floor adhesion),
//   applied for one 10 ms world tick,
// - friction force grows with speed^0.8 and depends on the floor,
// - stones reflect the marble fully elastically,
// - a stone only "feels" a hit above 0.3 tiles/s (slower is just a touch),
// - actors bounce off each other elastically (World::handle_actor_contact).
// Coordinates in tile units: x = column, y = row; cell (c, r) spans [c, c+1] × [r, r+1].

export const MARBLE_RADIUS = 19 / 64;
export const PHYSICS_DT = 0.0025; // Enigma ActorTimeStep
const WORLD_TICK = 0.01; // Enigma world tick: mouse force lasts this long
const MAX_SPEED = 70; // Enigma MAXVEL, tiles per second
const RESTITUTION = 1.0; // Enigma stone contacts
const HIT_SPEED = 0.3; // below: touch, above: hit
const CONTACT_ZONE = 0.02; // distance in which a stone counts as touched (no overlap)
// While a constant push (keys, tilt) presses into a stone, slow impacts do not bounce,
// so the marble rests instead of jittering. Enigma has no constant push (mouse only),
// so mouse play keeps Enigma's fully elastic behaviour.
const REST_SPEED = 2.0;
export const DEFAULT_MOUSE_SPEED = 4; // Enigma default option "MouseSpeed" (1–15)

const FLOOR_TABLE = FLOORS as unknown as Record<string, [number, number]>;
const DEFAULT_FLOOR = { friction: 5.0, adhesion: 3.0 }; // fl_gray
const floorCache = new Map<string, { friction: number; adhesion: number }>();

/**
 * Friction and adhesion of an Enigma floor kind (from objects.xml). Variants
 * such as fl_lawn_a or fl_gray_framed fall back to their base kind.
 */
export function floorProps(kind: string): { friction: number; adhesion: number } {
  let p = floorCache.get(kind);
  if (!p) {
    let k = kind;
    while (!(k in FLOOR_TABLE) && k.lastIndexOf('_') > 2) k = k.slice(0, k.lastIndexOf('_'));
    const v = FLOOR_TABLE[k];
    p = v ? { friction: v[0], adhesion: v[1] } : DEFAULT_FLOOR;
    floorCache.set(kind, p);
  }
  return p;
}

export type Contact =
  | ({ kind: 'signal'; index: number; speed: number } & Toucher)
  | ({ kind: 'wall'; speed: number } & Toucher)
  /** nx/ny: contact normal (stone → actor), vn: speed along it before the bounce (< 0). */
  | ({ kind: 'object'; col: number; row: number; speed: number; nx: number; ny: number; vn: number; hit: boolean; vx: number; vy: number } & Toucher)
  /** A marble collided with another actor (rotor, top, killer). */
  | { kind: 'actor'; actor: EnemyKind; marble: number; speed: number }
  /** A marble sank in the swamp. */
  | { kind: 'sunk'; marble: number }
  /** The glass marble shattered on a stone or another actor (BasicBall, color GLASS). */
  | { kind: 'shatter'; marble: number };

/** Who touched a stone: marble index (-1 = another actor) and its colour (0 black, 1 white, 2 none). */
export interface Toucher {
  by: number;
  color: number;
  /** An invisible marble (it_cherry): passes glass stones and blue windows. */
  invisible?: boolean;
  /** Shielded (it_umbrella): st_barrier with it_umbrella rebounds it. */
  shielded?: boolean;
  /** Which actor (st_portal): 'horse', 'pearl_white', 'marble_glass' (by the current colour, as Marble::traitsIdx) or empty. */
  actor?: string;
  /** Another actor's owner (horse with attribute owner): it wields that player's first item. */
  owner?: number;
}

/** A marble: black (the player's) or white (second marble, swapped with the yin-yang). */
export interface Marble extends Body {
  /** Current colour (0 black, 1 white, 2 glass); an inkwell changes it during play (BasicBall "_setcolor"). */
  color: number;
  /** The colour before the first change (st_inkwell): player, steering and yin-yang go by it, as Enigma keeps owner and controllers. */
  baseColor?: number;
  /** Position before the last physics step (for interpolation). */
  readonly prev: { x: number; y: number };
  /** false while falling/shattered. */
  active: boolean;
  /** BasicBall::sinkDepth: 0 = on the floor, SINK_DEPTH = sunk. */
  sink: number;
  /** JUMPING: seconds of the jump left (0 = on the floor). */
  jump: number;
  /** ac_pearl (Pearl, BasicBall): small, always follows the mouse, never the swapped-to marble. */
  readonly pearl: boolean;
  /** White marble of player 2 in a single game (controllers 2, no yin-yang): no mouse at all. */
  passive: boolean;
  /** Protected by an umbrella: does not sink (BasicBall::sink with has_shield). */
  shielded?: boolean;
  /** Invisible (it_cherry): glass lets it pass, rotors do not see it. */
  invisible?: boolean;
  /** Actor attribute adhesion (MouseForce::get_force: force × get_mouseforce; marbles 1.0); Lua may change it (Tutoxyd's Pyramid: −1 turns the mouse round). */
  adhesion?: number;
  /** Drunk (it_bottle): the mouse force turns by a changing angle (World::drunkenMouseforce). */
  drunk?: boolean;
  /** Carries it_pin: friction + 7 (World::advance_actor, spikes). */
  spikes?: boolean;
  /** Turned into a rotor (it_drop): flies over abyss and water, does not sink. */
  rotor?: boolean;
  /** A further black marble: steered together with the current marble of player 1 (controllers 1). */
  follow?: boolean;
  /** No owner (owner=DEFAULT, controllers=CTRL_NONE): never steered, never the swapped-to marble. */
  ownerless?: boolean;
  /** Actor attribute controllers, where the level differs from the rules above: bit 1 = steered while player 1 plays, bit 2 = player 2 (0 = never, 3 = always). */
  controllers?: number;
  /** Actor attribute owner, where it differs from the colour's player (0 YIN, 1 YANG): whose inventory it uses, and the yin-yang leads to it. */
  owner?: number;
  /** ac_marble_glass (color 2, mass 0.5): never sinks, ignores lasers, shatters on hard hits. */
  glass?: boolean;
  /** "essential" actor: its final death restarts the level. */
  essential: boolean;
  /** Made by Lua during play: its owner (0 YIN, 1 YANG, -1 none), whose extra life it needs to come back. */
  luaOwner?: number;
}

/** Pearl traits (Balls.cc): radius 13/64, mass 0.7; adhesion 1 like the marble. */
export const PEARL_RADIUS = 13 / 64;
const PEARL_MASS = 0.7;
const isPearl = (k: string): boolean => /^ac_pearl(_white|_black)?$/.test(k);
/** Actor attributes owner and controllers (only written where they differ from Murmel's rules). */
function steering(m: Marble, a?: Record<string, string>): void {
  if (a?.controllers !== undefined) m.controllers = Number(a.controllers);
  if (a?.owner !== undefined) m.owner = Number(a.owner);
}
/** Marble traits (Balls.cc): the glass marble weighs 0.5. */
const GLASS_MASS = 0.5;
/**
 * BasicBall::beforeStoneBounce (GLASS): it shatters when hitting a stone face with more than 4
 * towards it (GetPushDirection), or an outer corner with a squared speed above 3.
 */
export function glassBreaks(nx: number, ny: number, vx: number, vy: number): boolean {
  const vn = vx * nx + vy * ny;
  if (vn >= 0) return false;
  const face = Math.abs(nx) > 0.999 || Math.abs(ny) > 0.999;
  return face ? vn < -4 : vx * vx + vy * vy > 3;
}

/** ac_marble-jump: PingPong of 4 frames à 70 ms (models-2d.lua). */
export const JUMP_SECONDS = 8 * 0.07;

/** Swamp (Swamp::get_sink_speed, server::SwampSinkSpeed): sinks at 4, rises above speed 6. */
export const SWAMP_SINK_SPEED = 4;
const SWAMP_RAISE_SPEED = 6;
/**
 * Water (FloodStream::get_sink_speed, server::WaterSinkSpeed): 10000 by default – the marble drowns at
 * once (Murmel: a deadly floor); a level's wo["WaterSinkTime"] t makes it sink in 7 / t like a swamp,
 * at raise speed 1000 ("always sink in water").
 */
export const WATER_SINK_SPEED = 10000;
const WATER_RAISE_SPEED = 1000;
export const SINK_DEPTH = 7; // BasicBall::maxSinkDepth

function makeMarble(color: number, x: number, y: number, pearl = false, vel = { x: 0, y: 0 }): Marble {
  return {
    pos: { x, y },
    vel,
    prev: { x, y },
    radius: pearl ? PEARL_RADIUS : MARBLE_RADIUS,
    mass: pearl ? PEARL_MASS : 1,
    pearl,
    passive: false,
    essential: false,
    color,
    active: true,
    sink: 0,
    jump: 0,
    normals: [],
    touching: new Set(),
    nowTouching: new Set(),
  };
}

/** A rolling body: the marble or another actor. */
interface Body {
  readonly pos: { x: number; y: number };
  /** Position before the last physics step (for interpolation). */
  readonly prev: { x: number; y: number };
  readonly vel: { x: number; y: number };
  /** Radius (a marble turned into a rotor by it_drop grows to 22/64). */
  radius: number;
  /** Mass (marbles: + the it_weight items they carry). */
  mass: number;
  normals: number[]; // contact normals of the last step (x, y pairs)
  touching: Set<number>;
  nowTouching: Set<number>;
  /** Electric charge (st_charge): charged actors push or pull each other. */
  charge?: number;
}

/** Dynamic blockers (doors, switches): blocking faces of a cell, 0 = free. */
export interface Blockers {
  /** color: 0 black, 1 white (marbles, pearls, killers), 2 = no colour. */
  blockAt(col: number, row: number, color?: number, invisible?: boolean, by?: number, shielded?: boolean, actor?: string): number;
  /** Centre of a stone object (rubber band anchor), null if it is gone. */
  anchorAt?(id: string): { x: number; y: number } | null;
}

export class PhysicsWorld {
  /** Solid cells: -1 = free, -2 = wall, >= 0 = index of the signal stone. */
  private readonly solid: Int32Array;
  private readonly cells: Level['cells'];
  private readonly width: number;
  private readonly height: number;
  /** Marble 0 is black; a white marble (ac_marble_white) follows. */
  readonly marbles: Marble[];
  /** Index of the marble the player steers. */
  private cur = 0;
  /** Rubber bands (ot_rubberband). */
  readonly rubbers: Rubberband[] = [];
  /** server::SwampSinkSpeed (wo["SwampSinkTime"] t: 7 / t; 0 → 10000 = at once). */
  swampSinkSpeed = SWAMP_SINK_SPEED;
  /** server::WaterSinkSpeed (wo["WaterSinkTime"] t: 7 / t); WATER_SINK_SPEED = drowns at once. */
  waterSinkSpeed = WATER_SINK_SPEED;
  /** Whether an item covers the floor at x/y for an actor of that speed (Item::covers_floor; the session sets it). */
  floorCovered: (x: number, y: number, speed: number) => boolean = () => false;
  /** Water the marbles sink into slowly (a level's WaterSinkTime) instead of drowning at once. */
  get slowWater(): boolean {
    return this.waterSinkSpeed < WATER_SINK_SPEED;
  }
  /** Number of bands per body (damping of multiple connections). */
  private readonly bandCount = new Map<Body, number>();
  /** Rotors, tops and killers. */
  readonly enemies: Enemy[];
  private readonly mouse = { x: 0, y: 0 };
  private mouseTime = 0;
  private readonly axisForce = { x: 0, y: 0 };
  /**
   * Zu zweit, gemeinsam (docs/SPEC-mehrspieler.md): both players steer at the same time – player 1
   * the black marbles and pearls, player 2 the white marbles with their own mouse and key force.
   * Off (single play) nothing changes.
   */
  coop = false;
  private readonly mouse2 = { x: 0, y: 0 };
  private mouseTime2 = 0;
  private readonly axisForce2 = { x: 0, y: 0 };
  /** Global forces (wormholes): added unscaled, like Enigma's force fields. */
  /** Force field at x/y; flying = a jumping marble (only global forces act on it). */
  private field: ((x: number, y: number, flying: boolean) => [number, number]) | null = null;
  readonly mass = 1;

  /** Random numbers of the run (src/game/rng.ts); replays need the same sequence. */
  random: () => number = Math.random;

  constructor(
    level: Level,
    private readonly blockers: Blockers | null = null,
  ) {
    this.width = level.width;
    this.height = level.height;
    this.solid = new Int32Array(level.width * level.height).fill(-1);
    this.cells = level.cells; // live: boxes turn into floors
    level.cells.forEach((c, i) => {
      if (c.stone !== null && c.stone !== 'st_oxyd' && !c.hollow) this.solid[i] = -2;
    });
    for (const s of level.signals) this.solid[s.row * level.width + s.col] = s.index;
    this.enemies = createEnemies(level.actors ?? []);
    // Without a black marble the first pearl is ball 0 (it stays a pearl).
    const mp = level.mainPearl;
    const glass = mp?.k === 'ac_marble_glass' ? makeMarble(2, level.start.x, level.start.y) : null;
    if (glass) {
      glass.glass = true;
      glass.mass = GLASS_MASS;
    }
    this.marbles = [
      glass
        ? glass // the glass marble is the main ball (owner YIN, controllers 1)
        : mp?.k === 'ac_marble_white' || mp?.k === 'ac_marble_black'
        ? makeMarble(mp.k === 'ac_marble_white' ? 1 : 0, level.start.x, level.start.y) // a white main ball, or a black one with its own controllers
        : mp
        ? makeMarble(mp.k === 'ac_pearl_black' || mp.a?.color === '0' ? 0 : 1, level.start.x, level.start.y, true, { x: Number(mp.a?.velocity_x) || 0, y: Number(mp.a?.velocity_y) || 0 })
        : makeMarble(0, level.start.x, level.start.y),
    ];
    steering(this.marbles[0], mp?.a);
    // White marbles (several only as passive balls, without network play)
    const whites = new Map<ActorDef, Marble>();
    for (const white of level.actors ?? []) {
      if (white.k !== 'ac_marble_white' && white.k !== 'ac_marble_black') continue;
      const w = makeMarble(white.k === 'ac_marble_black' ? 0 : 1, white.x, white.y);
      w.passive = white.a?.passive === 'true';
      w.ownerless = white.a?.ownerless === 'true';
      // further steered marbles of a colour move with the current one of that colour (controllers 1 / 2)
      steering(w, white.a);
      w.follow = !w.passive && w.controllers === undefined && w.owner === undefined && (white.k === 'ac_marble_black' || this.marbles.some((o) => o.color === 1 && !o.pearl && !o.passive));
      w.essential = white.a?.essential === '1';
      this.marbles.push(w);
      whites.set(white, w);
    }
    // Pearls: more balls of the player (velocity_x/_y as given by the level).
    const pearls = new Map<ActorDef, Marble>();
    for (const a of level.actors ?? []) {
      if (!isPearl(a.k)) continue;
      const color = a.k === 'ac_pearl_black' || a.a?.color === '0' ? 0 : 1;
      const p = makeMarble(color, a.x, a.y, true, { x: Number(a.a?.velocity_x) || 0, y: Number(a.a?.velocity_y) || 0 });
      steering(p, a.a);
      this.marbles.push(p);
      pearls.set(a, p);
    }
    // Bodies by actor index: 0 = black marble, n = level.actors[n - 1].
    const bodies: (Body | null)[] = [this.marbles[0]];
    let ei = 0;
    for (const a of level.actors ?? []) {
      if (pearls.has(a)) bodies.push(pearls.get(a)!);
      else if (whites.has(a)) bodies.push(whites.get(a)!);
      else if (ei < this.enemies.length && this.enemies[ei].kind === enemyKind(a.k)) bodies.push(this.enemies[ei++]);
      else bodies.push(null);
    }
    for (const r of level.rubbers ?? []) {
      const a1 = bodies[r.a];
      const a2 = typeof r.b === 'number' ? bodies[r.b] : null;
      if (!a1 || (typeof r.b === 'number' && !a2)) continue;
      let fixed: { x: number; y: number } | null = typeof r.b === 'number' ? null : { x: r.b[0], y: r.b[1] };
      if (fixed && r.stone && blockers?.anchorAt) {
        // a moving stone anchor: the band end follows the stone (last position once it is gone)
        const last = { ...fixed };
        const id = r.stone;
        const at = () => {
          const p = blockers.anchorAt!(id);
          if (p) Object.assign(last, p);
          return last;
        };
        fixed = { get x() { return at().x; }, get y() { return at().y; } };
      }
      this.rubbers.push(new Rubberband(r, a1, a2, fixed));
      for (const b of [a1, a2]) if (b) this.bandCount.set(b, (this.bandCount.get(b) ?? 0) + 1);
    }
  }

  private solidAt(c: number, r: number): number {
    if (c < 0 || r < 0 || c >= this.width || r >= this.height) return -2;
    return this.solid[r * this.width + c];
  }

  /** Floor::add_force: the constant force of the floor under the actor (slopes, force_x/y). */
  private floorForce(pos: { x: number; y: number }): [number, number] {
    const c = Math.floor(pos.x);
    const r = Math.floor(pos.y);
    if (c < 0 || r < 0 || c >= this.width || r >= this.height) return [0, 0];
    return this.cells[r * this.width + c].force ?? [0, 0];
  }

  private floorProps(pos: { x: number; y: number }, color = this.marbles[this.cur]?.color ?? 0): { friction: number; adhesion: number } {
    const c = Math.floor(pos.x);
    const r = Math.floor(pos.y);
    const cell = c >= 0 && r >= 0 && c < this.width && r < this.height ? this.cells[r * this.width + c] : undefined;
    const kind = cell?.floor ?? 'fl_gray';
    // Floor::get_friction / get_adhesion: the floor's own attributes where the level sets them
    const p = cell && (cell.friction !== undefined || cell.adhesion !== undefined) ? { friction: cell.friction ?? floorProps(kind).friction, adhesion: cell.adhesion ?? floorProps(kind).adhesion } : floorProps(kind);
    // YinyangFloor::process_mouseforce: the mouse acts only while its player (yin black, yang white) is current
    const yy = /^fl_yinyang(_yin|_yang)?/.exec(kind);
    if (yy && (yy[1] === '_yang' ? 1 : 0) !== color) return { ...p, adhesion: 0 };
    return p;
  }

  /** Mouse movement in pixels, already multiplied by the mouse speed option. */
  addMouseForce(fx: number, fy: number): void {
    if (!this.marbles[this.cur].active) return;
    this.mouse.x += fx;
    this.mouse.y += fy;
    this.mouseTime = WORLD_TICK;
  }

  /** Zu zweit: mouse movement of player 2 (white marbles). */
  addMouseForce2(fx: number, fy: number): void {
    this.mouse2.x += fx;
    this.mouse2.y += fy;
    this.mouseTime2 = WORLD_TICK;
  }

  /** Zu zweit: key/tilt force of player 2. */
  setAxisForce2(fx: number, fy: number): void {
    this.axisForce2.x = fx;
    this.axisForce2.y = fy;
  }

  /** Zu zweit: the marble a player's actions (items) refer to; the run sets it around an action. */
  setCurrent(i: number): void {
    if (i >= 0 && i < this.marbles.length) this.cur = i;
  }

  /** wo["FrictionStrength"] (server::FrictionFactor); negative values accelerate. */
  frictionFactor = 1;
  /**
   * Enigma's stone contact (World::handle_stone_contact) only changes the velocity; Murmel also pushes the
   * marble out of the stone. Levels that need the original rule set the world value MurmelStoneContact
   * to "enigma" (Walk the line: beside a box at the edge of a laser beam). Off elsewhere, so recorded
   * solutions keep replaying.
   */
  enigmaStoneContact = false;
  /** server::ElectricForce (wo["ElectricForce"], default 15). */
  electricForce = 15;
  /** Level time in seconds (server::LevelTime) for the drunken mouse force. */
  private clock = 0;

  /** A stone appeared (true) or vanished in a cell at runtime (Lua callbacks). */
  /** An Oxyd stone made during play (Lua): its cell is the signal stone `index`. */
  addSignal(col: number, row: number, index: number): void {
    if (col < 0 || row < 0 || col >= this.width || row >= this.height) return;
    this.solid[row * this.width + col] = index;
  }

  /** An Oxyd stone killed or replaced by Lua: its cell is free (a new stone may follow). */
  removeSignal(col: number, row: number): void {
    if (col < 0 || row < 0 || col >= this.width || row >= this.height) return;
    const i = row * this.width + col;
    if (this.solid[i] >= 0) this.solid[i] = -1;
  }

  setSolid(col: number, row: number, solid: boolean): void {
    if (col < 0 || row < 0 || col >= this.width || row >= this.height) return;
    const i = row * this.width + col;
    if (this.solid[i] >= 0) return; // Oxyd stones stay
    this.solid[i] = solid ? -2 : -1;
  }

  /** BasicBall "_jump" (it_spring): only a marble on the floor can jump. */
  jump(i = this.cur): boolean {
    const m = this.marbles[i];
    if (!m || !m.active || m.jump > 0) return false;
    m.jump = JUMP_SECONDS;
    m.sink = 0; // change_state resets the sink depth
    return true;
  }

  setForceField(field: ((x: number, y: number, flying: boolean) => [number, number]) | null): void {
    this.field = field;
  }

  /** Continuous force from keys/tilt/gamepad, before floor adhesion. */
  setAxisForce(fx: number, fy: number): void {
    this.axisForce.x = fx;
    this.axisForce.y = fy;
  }

  step(onContact: (c: Contact) => void): void {
    const dt = PHYSICS_DT;
    // Mouse force of this world tick (Enigma: one tick of 10 ms per mouse event).
    let mx = 0;
    let my = 0;
    if (this.mouseTime > 0) {
      mx = this.mouse.x;
      my = this.mouse.y;
      this.mouseTime -= dt;
      if (this.mouseTime <= 1e-9) {
        this.mouse.x = this.mouse.y = 0;
        this.mouseTime = 0;
      }
    }
    let mx2 = 0;
    let my2 = 0;
    if (this.mouseTime2 > 0) {
      mx2 = this.mouse2.x;
      my2 = this.mouse2.y;
      this.mouseTime2 -= dt;
      if (this.mouseTime2 <= 1e-9) {
        this.mouse2.x = this.mouse2.y = 0;
        this.mouseTime2 = 0;
      }
    }
    for (const b of [...this.enemies, ...this.marbles]) {
      b.prev.x = b.pos.x;
      b.prev.y = b.pos.y;
    }
    this.actorContacts(onContact);

    this.clock += dt;
    // World::drunkenMouseforce: rotate by π·(0.3·base1 + 0.15·base2), changing each second and fifth of a second
    const t1 = Math.floor(this.clock);
    const t2 = Math.floor(5 * this.clock);
    const drunkAngle = Math.PI * (0.3 * ((t1 * Math.PI) % 2 - 1) + 0.15 * ((t2 * Math.PI) % 2 - 1));
    // 1. Forces of every moving body (World::move_actors).
    const forces = new Map<Body, BodyForce & { friction: number }>();
    const add = (b: Body, fx: number, fy: number, friction: number, flying = false) => {
      if (this.field) {
        const [gx, gy] = this.field(b.pos.x, b.pos.y, flying);
        fx += gx;
        fy += gy;
      }
      forces.set(b, { fx, fy, cx: 0, cy: 0, friction });
    };
    this.marbles.forEach((m, i) => {
      if (!m.active) return;
      // World::get_local_force: a jumping marble feels no mouse, floor, item or friction.
      if (m.jump > 0) {
        add(m, 0, 0, 0, true);
        return;
      }
      const { friction, adhesion } = this.coop ? this.floorProps(m.pos, m.color) : this.floorProps(m.pos);
      // Only the marble of the current player feels the mouse (Floor::process_mouseforce);
      // pearls have controllers = 3 and always do.
      const cur = this.marbles[this.cur];
      // Zu zweit: every steered marble feels the force of its own player at the same time.
      const two = this.coop && (m.controllers !== undefined ? m.controllers === 2 : (m.baseColor ?? m.color) === 1 && !m.pearl);
      // (a pearl Lua made with controllers = CTRL_NONE is passive: no mouse – The Inferno)
      const steered = m.controllers !== undefined
        ? (m.controllers & (this.coop ? 3 : 1 << this.playerOf(this.cur))) !== 0
        : this.coop ? !m.passive && !m.ownerless : i === this.cur || (m.pearl && !m.passive) || (m.follow && cur && (cur.baseColor ?? cur.color) === (m.baseColor ?? m.color));
      const k = (steered ? adhesion : 0) * (m.adhesion ?? 1);
      const [ffx, ffy] = this.floorForce(m.pos);
      let ux = two ? this.axisForce2.x + mx2 : this.axisForce.x + mx;
      let uy = two ? this.axisForce2.y + my2 : this.axisForce.y + my;
      if (m.drunk) [ux, uy] = [ux * Math.cos(drunkAngle) - uy * Math.sin(drunkAngle), ux * Math.sin(drunkAngle) + uy * Math.cos(drunkAngle)];
      add(m, ux * k + ffx, uy * k + ffy, friction + (m.spikes ? 7 : 0));
    });
    // Rotors.cc: only visible actors are chased
    const targets = this.marbles.flatMap((m, i) => (m.active && !m.invisible ? [{ x: m.pos.x, y: m.pos.y, current: i === this.cur }] : []));
    for (const e of this.enemies) {
      const { friction, adhesion } = this.floorProps(e.pos);
      const [ffx, ffy] = this.floorForce(e.pos);
      if (e.kind === 'killer') {
        // Steered like the marble (controllers = 3 unless the level says otherwise), with the killer's mouse force factor.
        const k = (e.controllers & (this.coop ? 3 : 1 << this.playerOf(this.cur))) !== 0 ? adhesion * e.mouseFactor : 0;
        add(e, (this.axisForce.x + mx) * k + ffx, (this.axisForce.y + my) * k + ffy, friction);
      } else if (e.kind === 'horse') {
        const [hx, hy] = e.horseForce();
        add(e, hx + ffx, hy + ffy, friction);
      } else if (e.kind === 'bug') {
        // Bug: a plain actor without a will – only floor forces and collisions move it
        add(e, ffx, ffy, friction);
      } else {
        const [cx, cy] = e.chaseForce(targets, dt, this.random);
        add(e, cx + ffx, cy + ffy, friction);
      }
    }
    // World::get_local_force: electrostatic force ElectricForce · q1 · q2 / dist along the line between them
    const charged = [...forces.keys()].filter((b) => b.charge);
    for (const a of charged) {
      for (const b of charged) {
        if (a === b) continue;
        const dx = a.pos.x - b.pos.x;
        const dy = a.pos.y - b.pos.y;
        const d = Math.hypot(dx, dy);
        if (d === 0) continue;
        const f = forces.get(a)!;
        const k = (this.electricForce * a.charge! * b.charge!) / d / d;
        f.fx += k * dx;
        f.fy += k * dy;
      }
    }
    // 2. Rubber bands (bands of a falling marble rest).
    for (const r of this.rubbers) {
      const f1 = forces.get(r.a1 as Body);
      const f2 = r.a2 ? forces.get(r.a2 as Body) : null;
      if (!f1 || (r.a2 && !f2)) continue;
      r.apply(f1, f2 ?? null, this.bandCount.get(r.a1 as Body) ?? 1, r.a2 ? (this.bandCount.get(r.a2 as Body) ?? 1) : 0, dt);
    }
    // 3. Move and collide.
    this.marbles.forEach((m, i) => {
      const f = forces.get(m);
      if (!f) return;
      this.advance(m, f);
      this.collide(m, onContact, { by: i, color: m.color, invisible: m.invisible, shielded: m.shielded, actor: m.rotor ? 'rotor' : m.pearl && m.color === 1 ? 'pearl_white' : !m.pearl && m.color === 2 ? 'marble_glass' : '' });
      this.keepInWorld(m);
      if (m.jump > 0) m.jump = Math.max(0, m.jump - dt);
      else if (!m.shielded && !m.rotor) this.sinkStep(m, i, onContact);
    });
    for (const e of this.enemies) {
      this.advance(e, forces.get(e)!);
      // Other actors hit stones too (Oxyd stones open for any actor), but do not touch them.
      // by -2: the bug (BreakStone st_break_bug breaks under it)
      this.collide(e, onContact, { by: e.kind === 'bug' ? -2 : -1, color: e.kind === 'killer' ? e.color : 2, actor: e.kind, owner: e.owner });
      this.keepInWorld(e);
    }
  }

  /** World::move_actor: no actor leaves the world (a stone drawn over it at the edge pushes it out). */
  private keepInWorld(b: Body): void {
    b.pos.x = Math.min(Math.max(b.pos.x, 0), this.width - 1e-12);
    b.pos.y = Math.min(Math.max(b.pos.y, 0), this.height - 1e-12);
  }

  /** BasicBall::sink: sinking into the swamp (or slow water), rising again when fast enough. */
  private sinkStep(m: Marble, i: number, onContact: (c: Contact) => void): void {
    const c = Math.floor(m.pos.x);
    const r = Math.floor(m.pos.y);
    const floor = c >= 0 && r >= 0 && c < this.width && r < this.height ? this.cells[r * this.width + c].floor : '';
    const v = Math.hypot(m.vel.x, m.vel.y);
    const water = floor === 'fl_water' && this.slowWater && !this.floorCovered(m.pos.x, m.pos.y, v);
    if ((floor !== 'fl_swamp' && !water) || m.glass) {
      m.sink = 0;
      return;
    }
    const [speed, raise] = water ? [this.waterSinkSpeed, WATER_RAISE_SPEED] : [this.swampSinkSpeed, SWAMP_RAISE_SPEED];
    m.sink = Math.max(0, m.sink + speed * (1 - v / raise) * PHYSICS_DT);
    if (m.sink >= SINK_DEPTH) {
      m.vel.x = m.vel.y = 0; // stop!
      m.active = false; // BUBBLING until the respawn
      onContact({ kind: 'sunk', marble: i });
    }
  }

  /** One integration step of a body (World::advanceActor). */
  private advance(b: Body, f: BodyForce & { friction: number }): void {
    const dt = PHYSICS_DT;
    let { fx, fy } = f;
    const friction = f.friction * this.frictionFactor;
    // No pushing into stones the body already rests against.
    for (let i = 0; i < b.normals.length; i += 2) {
      const nx = b.normals[i];
      const ny = b.normals[i + 1];
      const fn = fx * nx + fy * ny;
      if (fn < 0) {
        fx -= fn * nx;
        fy -= fn * ny;
      }
    }
    // Collision forces (rubber band limits) are not cancelled by contacts.
    fx += f.cx;
    fy += f.cy;
    const vel = b.vel;
    vel.x += (dt * fx) / b.mass;
    vel.y += (dt * fy) / b.mass;
    let v = Math.hypot(vel.x, vel.y);
    if (v > MAX_SPEED) {
      vel.x *= MAX_SPEED / v;
      vel.y *= MAX_SPEED / v;
      v = MAX_SPEED;
    }
    if (v > 0) {
      // Friction force: direction of motion, magnitude friction · v^0.8.
      const dv = Math.min(v, (dt * friction * Math.pow(v, 0.8)) / b.mass);
      vel.x -= (vel.x / v) * dv;
      vel.y -= (vel.y / v) * dv;
      if (friction < 0) {
        // inverse, accelerating friction: limit the speed again
        const w = Math.hypot(vel.x, vel.y);
        if (w > MAX_SPEED) {
          vel.x *= MAX_SPEED / w;
          vel.y *= MAX_SPEED / w;
        }
      }
    }
    b.pos.x += vel.x * dt;
    b.pos.y += vel.y * dt;
  }

  /**
   * World::handle_actor_contact: overlapping actors moving towards each other bounce
   * elastically (restitution 1, reduced mass); the marble shatters on another actor.
   */
  private actorContacts(onContact: (c: Contact) => void): void {
    // World::handle_actor_contact: actors rebound only when both are on the floor (or both fly).
    const marbles = this.marbles.filter((m) => m.active && m.jump <= 0);
    const bodies: Body[] = [...marbles, ...this.enemies];
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const a1 = bodies[i];
        const a2 = bodies[j];
        let nx = a1.pos.x - a2.pos.x;
        let ny = a1.pos.y - a2.pos.y;
        const dist = Math.hypot(nx, ny);
        if (dist >= a1.radius + a2.radius || dist < 1e-9) continue;
        nx /= dist;
        ny /= dist;
        const relspeed = (a2.vel.x - a1.vel.x) * nx + (a2.vel.y - a1.vel.y) * ny;
        if (relspeed < 0) continue; // moving apart
        // Marbles come first: a1 is a marble whenever one of the two is.
        const mi = this.marbles.indexOf(a1 as Marble);
        // BasicBall::on_collision (GLASS): shatters at a squared relative speed above 16
        for (const g of [a1, a2]) {
          const gi = this.marbles.indexOf(g as Marble);
          const dvx = a1.vel.x - a2.vel.x;
          const dvy = a1.vel.y - a2.vel.y;
          if (gi >= 0 && (g as Marble).glass && dvx * dvx + dvy * dvy > 16) onContact({ kind: 'shatter', marble: gi });
        }
        // a bug or horse does not hurt (no on_collision)
        if (mi >= 0 && j >= marbles.length && (a2 as Enemy).kind !== 'bug' && (a2 as Enemy).kind !== 'horse') onContact({ kind: 'actor', actor: (a2 as Enemy).kind, marble: mi, speed: relspeed });
        const dmu = a1.mass === a2.mass ? a1.mass : (2 * a1.mass * a2.mass) / (a1.mass + a2.mass);
        const j1 = (dmu * relspeed) / a1.mass;
        const j2 = (dmu * relspeed) / a2.mass;
        a1.vel.x += j1 * nx;
        a1.vel.y += j1 * ny;
        a2.vel.x -= j2 * nx;
        a2.vel.y -= j2 * ny;
      }
    }
  }

  private collide(b: Body, onContact: (c: Contact) => void, who: Toucher): void {
    b.nowTouching.clear();
    b.normals = [];
    const r = b.radius;
    const c0 = Math.floor(b.pos.x - r);
    const c1 = Math.floor(b.pos.x + r);
    const r0 = Math.floor(b.pos.y - r);
    const r1 = Math.floor(b.pos.y + r);
    for (let row = r0; row <= r1; row++) {
      for (let col = c0; col <= c1; col++) {
        let kind = this.solidAt(col, row);
        // GlassStone::collision_response: invisible actors pass raw, light and dark glass and beads
        if (kind === -2 && who.invisible && /^st_(rawglass|lightglass|darkglass|beads)/.test(this.cells[row * this.width + col]?.stone ?? '')) kind = -1;
        if (kind !== -1) {
          this.contactBox(b, col, row, kind, onContact, who);
          continue;
        }
        const faces = this.blockers?.blockAt(col, row, who.color, who.invisible, who.by, who.shielded, who.actor) ?? 0;
        if (faces === 0) continue;
        if (faces === ALL_FACES) {
          this.contactBox(b, col, row, -3, onContact, who);
          continue;
        }
        const { x, y } = b.pos;
        if (faces & PANES) {
          // WindowStone::collision_response: panes 3/32 thick at the faces, from both sides
          const fw = 3 / 32;
          const pane = (x0: number, y0: number, x1: number, y1: number) =>
            this.contactAt(b, Math.max(x0, Math.min(x, x1)), Math.max(y0, Math.min(y, y1)), col, row, -3, onContact, who);
          if (faces & WEST) pane(col, row, col + fw, row + 1);
          if (faces & EAST) pane(col + 1 - fw, row, col + 1, row + 1);
          if (faces & NORTH) pane(col, row, col + 1, row + fw);
          if (faces & SOUTH) pane(col, row + 1 - fw, col + 1, row + 1);
          continue;
        }
        // Door d: only the closed faces block, and only from outside (Door::collision_response).
        if (faces & NORTH && y < row) this.contactAt(b, Math.max(col, Math.min(x, col + 1)), row, col, row, -3, onContact, who);
        if (faces & SOUTH && y > row + 1) this.contactAt(b, Math.max(col, Math.min(x, col + 1)), row + 1, col, row, -3, onContact, who);
        if (faces & WEST && x < col) this.contactAt(b, col, Math.max(row, Math.min(y, row + 1)), col, row, -3, onContact, who);
        if (faces & EAST && x > col + 1) this.contactAt(b, col + 1, Math.max(row, Math.min(y, row + 1)), col, row, -3, onContact, who);
      }
    }
    const t = b.touching;
    b.touching = b.nowTouching;
    b.nowTouching = t;
  }

  /** Contact with a solid cell. kind: -2 wall, -3 object, >= 0 signal stone index. */
  private contactBox(b: Body, col: number, row: number, kind: number, onContact: (c: Contact) => void, who: Toucher): void {
    const qx = Math.max(col, Math.min(b.pos.x, col + 1));
    const qy = Math.max(row, Math.min(b.pos.y, row + 1));
    this.contactAt(b, qx, qy, col, row, kind, onContact, who);
  }

  /**
   * Contact with the closest point (qx, qy) of a blocking shape in cell (col, row).
   * Other actors (who.by < 0) hit stones but do not touch them (no death stones).
   */
  private contactAt(b: Body, qx: number, qy: number, col: number, row: number, kind: number, onContact: (c: Contact) => void, who: Toucher): void {
    const r = b.radius;
    const pos = b.pos;
    const vel = b.vel;
    let nx = pos.x - qx;
    let ny = pos.y - qy;
    let dist = Math.hypot(nx, ny);
    if (dist >= r + CONTACT_ZONE) return;
    if (dist >= r) {
      // Resting contact without overlap: only stop forces into the stone.
      b.normals.push(nx / dist, ny / dist);
      return;
    }
    if (dist < 1e-9) {
      const dl = pos.x - col;
      const dr = col + 1 - pos.x;
      const du = pos.y - row;
      const dd = row + 1 - pos.y;
      const m = Math.min(dl, dr, du, dd);
      [nx, ny] = m === dl ? [-1, 0] : m === dr ? [1, 0] : m === du ? [0, -1] : [0, 1];
      dist = -m;
    } else {
      nx /= dist;
      ny /= dist;
    }
    if (!this.enigmaStoneContact) {
      pos.x += nx * (r - dist);
      pos.y += ny * (r - dist);
    }
    b.normals.push(nx, ny);
    const vn = vel.x * nx + vel.y * ny;
    const key = row * this.width + col;
    const isNew = !b.touching.has(key) && !b.nowTouching.has(key);
    if (vn < 0) {
      const speed = Math.hypot(vel.x, vel.y);
      const gi = (b as Marble).glass ? this.marbles.indexOf(b as Marble) : -1;
      if (gi >= 0 && glassBreaks(nx, ny, vel.x, vel.y)) onContact({ kind: 'shatter', marble: gi });
      const pushing = b === this.marbles[this.cur] && this.axisForce.x * nx + this.axisForce.y * ny < 0;
      const e = pushing && -vn < REST_SPEED ? 0 : RESTITUTION;
      vel.x -= (1 + e) * vn * nx;
      vel.y -= (1 + e) * vn * ny;
      const { by, color } = who;
      if (isNew && kind === -3 && (by >= 0 || speed >= HIT_SPEED)) {
        // Marbles also feel soft touches (death stones); hit = above the hit threshold.
        onContact({ kind: 'object', col, row, speed, nx, ny, vn, hit: speed >= HIT_SPEED, by, color, vx: vel.x, vy: vel.y, owner: who.owner });
      } else if (isNew && kind !== -3 && speed >= HIT_SPEED) {
        onContact(kind >= 0 ? { kind: 'signal', index: kind, speed, by, color } : { kind: 'wall', speed, by, color });
      }
      if (isNew && by < 0) (b as Enemy).stoneBounce(col, row);
    }
    b.nowTouching.add(key);
  }

  /** Position of the steered marble. */
  get position(): { x: number; y: number } {
    return this.marbles[this.cur].pos;
  }

  get velocity(): { x: number; y: number } {
    return this.marbles[this.cur].vel;
  }

  /** Index of the steered marble. */
  get current(): number {
    return this.cur;
  }

  /** The player marble i belongs to: 0 = YIN, 1 = YANG (by default the white marble). */
  playerOf(i: number): number {
    const m = this.marbles[i];
    return m?.owner ?? (m && (m.baseColor ?? m.color) === 1 && !m.pearl ? 1 : 0);
  }

  /**
   * BasicBall "_setcolor" (InkwellStone): only in the NORMAL state (not falling, shattered or jumping).
   * Glass (2) never sinks, ignores lasers and shatters on hard hits; the mass stays (traits of its kind).
   */
  recolor(i: number, color: number): boolean {
    const m = this.marbles[i];
    if (!m || !m.active || m.jump > 0) return false;
    m.baseColor ??= m.color;
    m.color = color;
    m.glass = color === 2;
    return true;
  }

  /** Marbles the yin-yang can lead to: not those that only roll along, and pearls only as a player's main ball. */
  private swappable(m: Marble): boolean {
    return !m.follow && !m.ownerless && m.controllers !== 0 && (!m.pearl || m.owner !== undefined);
  }

  /** Marbles one can switch between with the yin-yang the game hands out. */
  get steerable(): number {
    return this.marbles.filter((m) => this.swappable(m) && !m.passive).length;
  }

  /** player::SwapPlayers: to the other marble (also a passive one, through a yin-yang item). */
  swap(): boolean {
    if (this.marbles.filter((m) => this.swappable(m)).length < 2) return false;
    do this.cur = (this.cur + 1) % this.marbles.length;
    while (!this.swappable(this.marbles[this.cur]));
    this.mouse.x = this.mouse.y = 0;
    this.mouseTime = 0;
    return true;
  }

  setActive(active: boolean, i = this.cur): void {
    this.marbles[i].active = active;
  }

  /**
   * Actor::addForce for one world step: World::move_actors applies forceacc × 6 ("historical
   * accident") during the next ActorTimeStep, i.e. a velocity change of 6·f·dt/mass.
   */
  kick(i: number, fx: number, fy: number): void {
    const m = this.marbles[i];
    m.vel.x += (6 * fx * PHYSICS_DT) / m.mass;
    m.vel.y += (6 * fy * PHYSICS_DT) / m.mass;
  }

  /** Actor "disconnect" (vortex/wormhole scissor, st_scissors): its rubber bands snap. True if one did. */
  cutRubbers(i: number): boolean {
    const m = this.marbles[i];
    const before = this.rubbers.length;
    for (let k = this.rubbers.length - 1; k >= 0; k--) {
      const r = this.rubbers[k];
      if (r.a1 === m || r.a2 === m) this.rubbers.splice(k, 1);
    }
    this.recountBands();
    return this.rubbers.length < before;
  }

  /** The marble already has a band to the stone centre x/y. */
  hasRubberTo(i: number, x: number, y: number): boolean {
    const m = this.marbles[i];
    return this.rubbers.some((r) => r.a1 === m && !r.a2 && Math.abs(r.end.x - x) < 1e-6 && Math.abs(r.end.y - y) < 1e-6);
  }

  /**
   * A new band from the marble i (or another actor's body: a horse tied to a stone, Tinker, Tailor) to a
   * stone centre (st_rubberband; follow: a moving stone's centre).
   */
  addRubber(i: number | Body, x: number, y: number, def: Omit<RubberDef, 'a' | 'b'>, follow?: () => { x: number; y: number } | null): void {
    const m = typeof i === 'number' ? this.marbles[i] : i;
    const last = { x, y };
    const fixed = follow
      ? {
          get x() { const p = follow(); if (p) Object.assign(last, p); return last.x; },
          get y() { const p = follow(); if (p) Object.assign(last, p); return last.y; },
        }
      : last;
    this.rubbers.push(new Rubberband({ ...def, a: typeof i === 'number' ? i : -1, b: [x, y] }, m, null, fixed));
    this.recountBands();
  }

  /**
   * A marble or pearl Lua makes during play (wo[pos] = {"#ac_marble_white", controllers = CTRL_NONE, …}, The Inferno):
   * never steered and never the swapped-to marble. Returns its index in marbles.
   */
  addMarble(kind: string, x: number, y: number, a: Record<string, string>): number {
    const pearl = isPearl(kind);
    const color = kind === 'ac_marble_black' || kind === 'ac_marble' || kind === 'ac_pearl_black' || (pearl && a.color === '0') ? 0 : 1;
    const m = makeMarble(color, x, y, pearl);
    m.passive = true;
    m.ownerless = true;
    m.essential = a.essential === '1';
    m.luaOwner = a.owner === '0' ? 0 : a.owner === '1' ? 1 : -1;
    this.marbles.push(m);
    return this.marbles.length - 1;
  }

  /** Rubberband killed by Lua (sender["rubbers"]:kill()). */
  removeRubber(r: Rubberband): void {
    const k = this.rubbers.indexOf(r);
    if (k >= 0) this.rubbers.splice(k, 1);
    this.recountBands();
  }

  /** A new band between two marbles. */
  addRubberBetween(i: number, j: number, def: Omit<RubberDef, 'a' | 'b'>): void {
    this.addRubberBodies(this.marbles[i], this.marbles[j], def, i, j);
  }

  /** A band between any two actors (Lua during play: 4 - 8 - 4 ties two bugs together). */
  addRubberBodies(a: Body, b: Body, def: Omit<RubberDef, 'a' | 'b'>, i = -1, j = -1): void {
    this.rubbers.push(new Rubberband({ ...def, a: i, b: j }, a, b, null));
    this.recountBands();
  }

  private recountBands(): void {
    this.bandCount.clear();
    for (const r of this.rubbers) for (const b of [r.a1, r.a2]) if (b) this.bandCount.set(b as Body, (this.bandCount.get(b as Body) ?? 0) + 1);
  }

  /** Put the marble at x/y (tile units, marble centre) and stop it. */
  respawn(x: number, y: number, i = this.cur): void {
    const m = this.marbles[i];
    m.pos.x = x;
    m.pos.y = y;
    m.vel.x = m.vel.y = 0;
    this.mouse.x = this.mouse.y = 0;
    this.mouseTime = 0;
    m.touching.clear();
    m.normals = [];
    m.sink = 0;
    m.prev.x = x;
    m.prev.y = y;
    m.active = true;
  }

  /** Test helper: set the velocity directly. */
  setVelocity(x: number, y: number): void {
    this.marbles[this.cur].vel.x = x;
    this.marbles[this.cur].vel.y = y;
  }

  dispose(): void {
    /* nothing to free */
  }
}
