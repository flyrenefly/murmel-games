// Enigma export: the items in the players' inventories at the start of a level.

/**
 * Start items of each player: picked up when an actor was created (Actor::on_creation → move →
 * PickupItem: ant32_1, the spring under the marble) or given by the init (gorg021_4:
 * wo:add(YIN, {"it_spoon"})). Front item first, as Enigma lists them. Left out: the extra lives of
 * player::NewGame and, in levels with network play, the yin-yang of player::AddYinYang – Murmel's
 * session hands out both itself. Other levels give their yin-yang themselves (Step gently!): yinyang = true.
 */
export function startInventory(w, yinyang = false) {
  const out = [];
  (w.inventories ?? []).forEach((items, owner) => {
    for (const o of items ?? []) if (o && o.k !== 'it_extralife' && (yinyang || o.k !== 'it_yinyang')) out.push({ owner, o });
  });
  return out;
}
