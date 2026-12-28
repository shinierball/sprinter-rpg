/**
 * Which scene a combat is on. Foundry 14 makes a combat from the tracker's "+" or a token's Toggle Combat State with no scene
 * linked (`combat.scene === null`), so the answer is: the scene it links; else the one scene its combatants stand on; else the
 * scene the GM is viewing.
 */

const listOf = (coll) => (!coll ? [] : (Array.isArray(coll.contents) ? coll.contents : Array.from(coll.values?.() ?? coll)));

/** A Scene from a Scene or an id; null when none resolves. */
function resolveScene(ref) {
  if (ref && typeof ref === 'object') return ref;
  const id = String(ref ?? '').trim();
  return id ? (globalThis.game?.scenes?.get?.(id) ?? null) : null;
}

/**
 * @param {object} combat
 * @returns {object|null} the Scene the combat is on, or null when nothing says
 */
export function combatSceneOf(combat) {
  const linked = resolveScene(combat?.scene);
  if (linked) return linked;
  const ids = new Set(listOf(combat?.combatants).filter((c) => c?.tokenId || c?.token).map((c) => c.sceneId).filter(Boolean));
  if (ids.size === 1) {
    const standing = resolveScene([...ids][0]);
    if (standing) return standing;
  }
  return globalThis.canvas?.scene ?? null;
}
