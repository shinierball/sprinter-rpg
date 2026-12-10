/**
 * The combat that holds declaration `id`: the one named by `combatId` (carried on the attack context), else the
 * active combat, else any combat in the world that holds it (the declaration id is its attack message id).
 */
export function combatOfDeclaration(id, combatId = null) {
  const game = globalThis.game;
  const holds = (c) => (c?.getDeclaredAttack?.(id) ? c : null);
  if (typeof combatId === 'string' && combatId) {
    const named = holds(game?.combats?.get?.(combatId));
    if (named) return named;
  }
  const active = holds(game?.combat);
  if (active) return active;
  for (const c of game?.combats ?? []) if (holds(c)) return c;
  return null;
}
