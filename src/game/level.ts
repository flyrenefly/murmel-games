// Level format: a character map plus a legend. Every cell has a floor and
// optionally a stone, named with Enigma kinds (fl_gray, st_granite, st_oxyd …),
// so own levels and levels imported from Enigma use the same model.
// Interactive stones and items (doors, switches, triggers …) are listed in `objects`.

import type { ActorDef } from './actors';
import type { RubberDef } from './rubber';
import { isStartItem, type ObjectDef } from './objects';
import { einsetzen, type Sprache, sprache, type Werte } from '../i18n';
import EN_WELT from '../i18n/en/spielwelt';

/** Floors that kill the marble (it falls or drowns). */
export const DEADLY_FLOORS = new Set(['fl_abyss', 'fl_water']);

export interface CellDef {
  /** Enigma floor kind; legacy names: 'stone' = fl_gray, 'abyss' = fl_abyss. */
  floor?: string;
  /** Enigma stone kind; legacy names: 'wall' = st_greenbrown, 'signal' = st_oxyd. */
  stone?: string;
  /** Oxyd stone: symbol (letter) or '?' for a random pair assignment at level start. */
  symbol?: string;
  /** Oxyd stone flavor a–d (look only). */
  flavor?: string;
  /** Start position of the marble (centre of this cell). */
  start?: boolean;
  /** Constant floor force (Floor::add_force: force_x/force_y, or a slope's direction × strength). */
  force?: [number, number];
  /** Floor attributes friction/adhesion the level sets on this floor (default: those of the floor kind). */
  friction?: number;
  adhesion?: number;
  /** Hollow stone (OBJBIT_HOLLOW): drawn like the stone, but actors pass (STONE_PASS). */
  hollow?: boolean;
  /** Fire attributes of the floor (burnable, secure, eternal, noash, fastfire, ignitable). */
  fire?: Record<string, string>;
}

export interface LevelFile {
  id: string;
  title: string;
  author: string;
  license: string;
  map: string[];
  legend?: Record<string, CellDef>;
  /** Exact start position in tile units (overrides a start cell). */
  start?: { x: number; y: number };
  /** Origin of an imported level. */
  source?: { pack: string; file: string };
  /** Player levels: optional Vorlage/Herkunft, shown as „Vorlage: …“ (docs/SPEC-enigma-upload.md). */
  basedOn?: string;
  /** Interactive objects (doors, switches, triggers, documents, grates); x -1, y = player: a start item in that inventory. */
  objects?: ObjectDef[];
  /** Texts of documents by key (imported levels: the German translation where Enigma has one). */
  texts?: Record<string, string>;
  /** English title where `title` is German (Murmel's own levels, docs/SPEC-englisch.md). */
  titleEn?: string;
  /** Imported levels: the English original of the texts where it differs from `texts` (docs/SPEC-englisch.md). */
  textsEn?: Record<string, string>;
  /** Enigma compatibility version of an imported level (message names of API 1 below 1.10). */
  compat?: number;
  /** Other actors (rotors, tops, killers), positions in tile units. */
  actors?: ActorDef[];
  /** Rubber bands between actors (0 = black marble, n = actors[n − 1]) or to a stone centre. */
  rubbers?: RubberDef[];
  /** World attributes the level script sets (GlobalForce "x,y", FrictionStrength). */
  world?: Record<string, string>;
  /** Lua callbacks of the level (src/lua). */
  lua?: LevelLua;
  /** This pearl, white or glass marble (at the start) is the main ball, actor index 0; a black one only with its own controllers. */
  mainPearl?: { k: string; a?: Record<string, string> };
  /** Enigma network-only level (el:single="false"): listed, but played only "Zu zweit" (gemeinsam). */
  twoPlayersOnly?: boolean;
}

export interface LevelLua {
  /** The level script (el:luamain). */
  code: string;
  /** Kinds callbacks may set: floor/stone image name, 'object' or 'nil'. */
  kinds: Record<string, string>;
  /** Names and custom attributes of floors (l 'fl') and plain stones (l 'st'). */
  named: { l: string; x: number; y: number; a: Record<string, string> }[];
  /** Name and custom attributes of the black marble. */
  marble?: Record<string, string>;
  /** Enigma libraries the script needs (src/lua/lib, e.g. "libpento"), run before it. */
  libs?: string[];
  /** The init ends in a loop that never ends on the exported world: stop it after these instructions (LuaHost.initSteps). */
  initSteps?: number;
  /** Names the world building gave that the init overwrote itself: found by no[…] during the init only (LuaHost.initNames). */
  initNames?: { n: string; l: string; x: number; y: number }[];
}

export interface Cell {
  floor: string;
  stone: string | null;
  /** Floor force of this cell's floor (cleared when the floor changes). */
  force?: [number, number];
  /** Friction/adhesion of this cell's floor where they differ from its kind (cleared when the floor changes). */
  friction?: number;
  adhesion?: number;
  /** The stone is hollow: actors pass through it. */
  hollow?: boolean;
  /** Fire attributes of the floor (cleared when the floor changes). */
  fire?: Record<string, string>;
}

export interface SignalStone {
  index: number;
  col: number;
  row: number;
  symbol: string;
  flavor: string;
  /** Killed or replaced by Lua during play (OxydStone::dispose); the index stays taken. */
  gone?: boolean;
}

export interface Level {
  /** Enigma network-only level (LevelFile.twoPlayersOnly): played only "Zu zweit" (gemeinsam). */
  twoPlayersOnly: boolean;
  id: string;
  title: string;
  author: string;
  license: string;
  width: number;
  height: number;
  cells: Cell[];
  /** Start position in tile units (marble centre). */
  start: { x: number; y: number };
  signals: SignalStone[];
  objects: ObjectDef[];
  texts: Record<string, string>;
  compat: number;
  actors: ActorDef[];
  rubbers: RubberDef[];
  world: Record<string, string>;
  lua: LevelLua | null;
  mainPearl: { k: string; a?: Record<string, string> } | null;
}

export const DEFAULT_LEGEND: Record<string, CellDef> = {
  '#': { floor: 'fl_gray', stone: 'st_greenbrown' },
  '.': { floor: 'fl_gray' },
  o: { floor: 'fl_abyss' },
  '@': { floor: 'fl_gray', start: true },
};

const LEGACY_FLOOR: Record<string, string> = { stone: 'fl_gray', abyss: 'fl_abyss' };
const LEGACY_STONE: Record<string, string> = { wall: 'st_greenbrown', signal: 'st_oxyd' };

export class LevelError extends Error {}

/** „id: text“; the text stays German, src/game/ladefehler.ts shows it in the page's language. */
const levelError = (id: string, de: string, werte?: Werte) => new LevelError(`${id}: ${einsetzen(de, werte)}`);

/** Letters A–Z are Oxyd stones with that letter as symbol. */
function resolve(ch: string, legend: Record<string, CellDef>): CellDef | undefined {
  if (legend[ch]) return legend[ch];
  if (/^[A-Z]$/.test(ch)) return { floor: 'fl_gray', stone: 'st_oxyd', symbol: ch };
  return undefined;
}

/** Deadly floors; an open bridge (fl_bridge_*_open) lets actors fall too (BridgeFloor::actor_contact). */
export const isDeadly = (floor: string): boolean => DEADLY_FLOORS.has(floor) || /^fl_bridge_\w+_open$/.test(floor);

/**
 * @param random random source for the colour assignment of '?' Oxyd stones
 *               (Enigma shuffles the colours at every level start).
 */
/** Title the editor stores for a level without one (links, files, playtest); shown translated by levelTitel. */
export const OHNE_TITEL = 'Ohne Titel';

/** Title in the page's language: titleEn in English where a level has one; „Ohne Titel“ becomes „Untitled“. */
export function levelTitel(file: Pick<LevelFile, 'title' | 'titleEn'>, s: Sprache = sprache()): string {
  if (s === 'en' && file.title === OHNE_TITEL && !file.titleEn) return EN_WELT['Ohne Titel'];
  return (s === 'en' && file.titleEn) || file.title;
}

/** Document texts in the page's language: in English the original wins where the import kept one. */
export function levelTexte(file: Pick<LevelFile, 'texts' | 'textsEn'>, s: Sprache = sprache()): Record<string, string> {
  return s === 'en' ? { ...file.texts, ...file.textsEn } : (file.texts ?? {});
}

export function parseLevel(file: LevelFile, random: () => number = Math.random): Level {
  const legend = { ...DEFAULT_LEGEND, ...(file.legend ?? {}) };
  const height = file.map.length;
  const width = Math.max(0, ...file.map.map((r) => r.length));
  if (height === 0 || width === 0) throw levelError(file.id, 'leere Karte');

  const cells: Cell[] = [];
  const signals: SignalStone[] = [];
  let start: { x: number; y: number } | null = file.start ?? null;
  let startCells = 0;

  for (let row = 0; row < height; row++) {
    const line = file.map[row].padEnd(width, '#');
    for (let col = 0; col < width; col++) {
      const ch = line[col];
      const def = resolve(ch, legend);
      if (!def) throw levelError(file.id, "unbekanntes Zeichen '{zeichen}' in Zeile {zeile}", { zeichen: ch, zeile: row + 1 });
      const floor = LEGACY_FLOOR[def.floor ?? ''] ?? def.floor ?? 'fl_gray';
      const stone = def.stone ? (LEGACY_STONE[def.stone] ?? def.stone) : null;
      if (stone === 'st_oxyd') {
        if (!def.symbol) throw levelError(file.id, 'Oxyd-Stein ohne Symbol');
        signals.push({ index: signals.length, col, row, symbol: def.symbol, flavor: def.flavor ?? 'a' });
      }
      if (def.start) {
        startCells++;
        if (!file.start) start = { x: col + 0.5, y: row + 0.5 };
      }
      const cell: Cell = { floor, stone };
      if (def.force) cell.force = def.force;
      if (def.friction !== undefined) cell.friction = def.friction;
      if (def.adhesion !== undefined) cell.adhesion = def.adhesion;
      if (def.fire) cell.fire = { ...def.fire };
      if (def.hollow && stone) cell.hollow = true;
      cells.push(cell);
    }
  }

  if (startCells > 1) throw levelError(file.id, 'mehr als ein Startpunkt');
  if (!start) throw levelError(file.id, "kein Startpunkt '@'");
  // Meditation levels (Enigma ChangeMeditation): pearls and hollows instead of Oxyd stones
  // Meditation levels: pearls (also the main pearl, which is not in actors) and meditation hollows
  const pearls = !!file.mainPearl || (file.actors ?? []).some((a) => /^ac_pearl/.test(a.k));
  const meditation = pearls && (file.objects ?? []).some((o) => o.k.startsWith('it_meditation'));
  // without Oxyd stones also hollows still to come: Dynamite/Landmine leave one (Explosion::animcb),
  // so does a breaking spitter (Riverside, Turbulencia, Meditation IV)
  const blastMeditation = pearls && (file.objects ?? []).some((o) => HOLLOW_MAKERS.test(o.k));
  // Lua may set Oxyd stones during play (Pentomino: wo[…] = {"st_oxyd"} once the puzzle is done; st_oxyd_d …)
  const luaOxyds = Object.values(file.lua?.kinds ?? {}).includes('oxyd');
  if (signals.length === 0 && !blastMeditation && !luaOxyds) throw levelError(file.id, 'keine Oxyd-Steine');

  // initColors leaves a colour without partner alone; only a meditation level stays solvable then,
  // or one whose Lua lays the partners during play (Happy New Year, Armageddon)
  const unpairedOk = meditation || luaOxyds;
  assignRandomSymbols(file.id, signals, random, unpairedOk);

  const counts = new Map<string, number>();
  for (const s of signals) counts.set(s.symbol, (counts.get(s.symbol) ?? 0) + 1);
  for (const [symbol, n] of counts) {
    if (n % 2 !== 0 && symbol !== FAKE_OXYD && !unpairedOk) throw levelError(file.id, 'Symbol {symbol} kommt {n}× vor, erwartet paarweise', { symbol, n });
  }

  // Other objects (ot_timer) have no cell; a start item (x -1, y = its player) is in an inventory.
  const objects = (file.objects ?? []).filter((o) => o.k.startsWith('ot_') || isStartItem(o) || (o.x >= 0 && o.y >= 0 && o.x < width && o.y < height));
  return {
    id: file.id,
    title: levelTitel(file),
    author: file.author,
    license: file.license,
    width,
    height,
    cells,
    start,
    signals,
    objects,
    texts: levelTexte(file),
    compat: file.compat ?? 1.1,
    actors: file.actors ?? [],
    rubbers: file.rubbers ?? [],
    mainPearl: file.mainPearl ?? null,
    world: file.world ?? {},
    lua: file.lua ?? null,
    twoPlayersOnly: file.twoPlayersOnly === true,
  };
}

/** Meditation hollows and the objects that leave one (tools/import-enigma.mjs HOLLOW_MAKERS). */
const HOLLOW_MAKERS = /^(it_meditation|it_dynamite$|it_landmine$|st_spitter$|st_dispenser_dynamite$)/;

/** Symbol of a fake Oxyd stone (OxydStone FAKE): never opens, closes a single open stone. */
export const FAKE_OXYD = '-';

/**
 * OxydStone::initColors: '?' stones first complete fixed colours that occur an odd number of
 * times, then get random colours in pairs (colours not taken by fixed stones); an odd one left
 * over becomes a fake Oxyd stone.
 */
export function assignRandomSymbols(id: string, signals: SignalStone[], random: () => number, allowUnpaired = false): void {
  const auto = signals.filter((s) => s.symbol === '?');
  const count = new Map<string, number>();
  for (const s of signals) if (s.symbol !== '?') count.set(s.symbol, (count.get(s.symbol) ?? 0) + 1);
  const pool: string[] = [];
  for (const [sym, n] of count) {
    if (n % 2 === 0) continue;
    if (pool.length >= auto.length) {
      if (allowUnpaired) continue;
      throw levelError(id, 'Oxyd-Farbe {farbe} ohne Partner', { farbe: sym });
    }
    pool.push(sym);
  }
  if (auto.length === 0) return;
  const taken = new Set(count.keys());
  const free = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].filter((c) => !taken.has(c));
  const rest = auto.length - pool.length;
  for (let i = 0; i < Math.floor(rest / 2); i++) {
    const sym = free[i % free.length];
    pool.push(sym, sym);
  }
  if (rest % 2) pool.push(FAKE_OXYD);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  auto.forEach((s, i) => (s.symbol = pool[i]));
}

/**
 * wo[pos] = {"st_oxyd"} during play: a new closed Oxyd stone ('?' until wo:shuffleOxyd or its
 * first hit colours it, see colorNewSignals). Returns it, or null outside the level.
 */
export function addSignal(level: Level, col: number, row: number, flavor: string, symbol = '?'): SignalStone | null {
  const cell = cellAt(level, col, row);
  if (!cell) return null;
  const old = liveSignalAt(level, col, row);
  if (old) return old;
  cell.stone = 'st_oxyd';
  delete cell.hollow;
  const s: SignalStone = { index: level.signals.length, col, row, symbol, flavor };
  level.signals.push(s);
  return s;
}

/**
 * Symbol of an Enigma oxydcolor value (OXYD_BLUE = 0 → A, as the importer maps it; OXYD_FAKE → fake;
 * OXYD_AUTO or nothing → '?'), null for what Murmel has not built (OXYD_QUAKE, OXYD_BOLD).
 */
export function oxydSymbol(value: string | null | undefined): string | null {
  if (value === undefined || value === null || value === '') return '?';
  const c = Number(String(value).replace(/^%/, ''));
  if (!Number.isInteger(c)) return null;
  if (c >= 0 && c < 26) return String.fromCharCode(65 + c);
  if (c === -1) return '?';
  if (c === -2) return FAKE_OXYD;
  return null;
}

/** The Oxyd stone in a cell that is still in the game (not killed by Lua). */
export function liveSignalAt(level: Level, col: number, row: number): SignalStone | null {
  return level.signals.find((s) => !s.gone && s.col === col && s.row === row) ?? null;
}

/**
 * Lua kills or replaces an Oxyd stone during play (OxydStone::dispose): it leaves the game, the
 * cell is empty. Returns the stone, or null if none was there.
 */
export function removeSignal(level: Level, col: number, row: number): SignalStone | null {
  const s = liveSignalAt(level, col, row);
  if (!s) return null;
  s.gone = true;
  const cell = cellAt(level, col, row);
  if (cell) cell.stone = null;
  return s;
}

/**
 * OxydStone::initColors for Oxyd stones made during play: their '?' becomes colours in pairs.
 * Only stones still in the game count; once Lua removed one, a colour may stay without partner
 * (Enigma asserts unless wo["AllowSingleOxyds"]; Murmel does not stop a running level for it).
 */
export function colorNewSignals(level: Level, random: () => number): boolean {
  const live = level.signals.filter((s) => !s.gone);
  if (!live.some((s) => s.symbol === '?')) return false;
  const lenient = live.length < level.signals.length;
  assignRandomSymbols(level.id, live, random, lenient);
  return true;
}

export function cellAt(level: Level, col: number, row: number): Cell | null {
  if (col < 0 || row < 0 || col >= level.width || row >= level.height) return null;
  return level.cells[row * level.width + col];
}
