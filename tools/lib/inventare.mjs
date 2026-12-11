// Enigma export: items the actors picked up while the level was loaded.

/**
 * Items an actor picked up when it was created (Actor::on_creation → move → PickupItem): the export
 * (enigma-web 84cf496e) has them in the players' inventories, no longer on the grid. They go back under
 * the player's only actor, where Murmel's marble picks them up on its first step (Pipes and Plumbing:
 * the banana pipe_exit under the white marble). Extra lives are skipped: player::NewGame gives two.
 */
export function restoreInventories(w) {
  (w.inventories ?? []).forEach((items, owner) => {
    const own = (items ?? []).filter((o) => o && o.k !== 'it_extralife');
    if (!own.length) return;
    const actors = w.actors.filter((a) => String(a.o.owner) === String(owner));
    if (actors.length !== 1 || own.length !== 1) return;
    const i = Math.floor(actors[0].y) * w.w + Math.floor(actors[0].x);
    if (w.cells[i] && !w.cells[i][2]) w.cells[i][2] = own[0];
  });
}
