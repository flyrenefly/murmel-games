// Enigma export: which actor is the main ball, and who steers and owns the others.
//
// The export names for every actor $controllers (bit 1 = steered while player YIN plays, 2 = YANG,
// 0 = never) and owner. Murmel's own rules cover most levels: the main ball follows the mouse, a
// second marble after the yin-yang, pearls and killers always. Only what differs is written down, so
// that all other levels stay as they are.

const marble = (o) => o.k.startsWith('ac_marble');
const pearl = (o) => /^ac_pearl/.test(o.k);
const killer = (o) => /^ac_killer/.test(o.k);
const steeredByYin = (o) => o.$controllers === undefined || (Number(o.$controllers) & 1) !== 0;

/** The main ball: black marble, pearl, glass or white marble – one that player YIN steers, if there is any. */
export function mainBall(actors) {
  const kinds = [(o) => o.k === 'ac_marble_black', pearl, (o) => o.k === 'ac_marble_glass', (o) => o.k === 'ac_marble_white'];
  const first = (ok) => kinds.map((is) => actors.find((a) => is(a.o) && ok(a.o))).find(Boolean);
  return first(steeredByYin) ?? first(() => true);
}

/**
 * The attributes controllers and owner of the actors that need them (Map actor → attributes).
 * passive: without network play Murmel gives no yin-yang for this ball – only the level itself may.
 */
export function steering(actors, main, { network = false, inventories = [] } = {}) {
  const out = new Map();
  const set = (a, attrs) => out.set(a, { ...out.get(a), ...attrs });
  const c = (a) => a.o.$controllers;
  if (actors.some((a) => c(a) === undefined)) return out; // older export
  const yang = actors.filter((a) => c(a) === '2');
  for (const a of actors) {
    const o = a.o;
    if (pearl(o) || killer(o)) {
      if (c(a) === '0' || c(a) === '2' || (c(a) === '1' && yang.length)) set(a, { controllers: c(a) });
    } else if (marble(o)) {
      if (a === main) {
        if (c(a) !== '1') set(a, { controllers: c(a) });
      } else if (o.owner === undefined) continue; // belongs to nobody: passive and ownerless
      else if (o.k === 'ac_marble_black') {
        if (c(a) !== '1') set(a, { controllers: c(a), ...(network ? {} : { passive: 'true' }) });
      } else if (c(a) === '3' || (network && c(a) === '0')) set(a, { controllers: c(a) });
    }
  }
  // Player YANG has only pearls: the first one is the ball the yin-yang leads to.
  if (!yang.some((a) => marble(a.o))) {
    const p = yang.find((a) => pearl(a.o) && a.o.owner === '1');
    if (p) {
      set(p, { owner: '1', ...(network ? {} : { passive: 'true' }) });
      if (pearl(main.o)) set(main, { owner: '0' });
    }
  }
  // Murmel gives the white marble to YANG and the others to YIN. It matters with two players or start items.
  const items = inventories.flat().some((o) => o && o.k !== 'it_extralife' && o.k !== 'it_yinyang');
  const players = new Set(actors.filter((a) => c(a) !== '0').map((a) => a.o.owner).filter((o) => o !== undefined));
  if (items || players.size > 1) {
    for (const a of actors) {
      // (a main ball nobody steers stands in for YIN's killer: Guardian Angel)
      if (a.o.owner === undefined || !marble(a.o) || (a === main && c(a) === '0')) continue;
      if (a.o.owner !== (a.o.k === 'ac_marble_white' ? '1' : '0')) set(a, { owner: a.o.owner });
    }
  }
  return out;
}

/** The yin-yangs of the start inventories are Murmel's own (network play) or the level's, if it has two balls to switch between. */
export function keepsYinYang(actors, network) {
  return !network && new Set(actors.filter((a) => Number(a.o.$controllers) !== 0 && (marble(a.o) || pearl(a.o))).map((a) => a.o.owner)).size > 1;
}
