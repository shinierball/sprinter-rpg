/**
 * Page 0's block table: which blocks of the shared play frame each actor type draws, in frame order. A block name is
 * the key of `pageZero.show` (the frame template wraps each area in `{{#if pageZero.show.<block>}}`) and of the builder
 * that fills it (`context.mjs`). A type with no row has no page 0.
 */

const PAGE_ZERO_BLOCKS = Object.freeze({
  crawler: Object.freeze(['identity', 'health', 'mana', 'stats', 'evade', 'dr', 'favor', 'incoming', 'attacks', 'hotbar', 'last']),
  // No AI Favor: crawlers earn it (core p. 61). The round strip carries a pet's guidance and a minion's state; the mount
  // block appears for a dedicated mount, or a pet that has a rider.
  pet: Object.freeze(['identity', 'health', 'mana', 'stats', 'evade', 'dr', 'round', 'mount', 'incoming', 'attacks', 'hotbar', 'last']),
  mercenary: Object.freeze(['identity', 'health', 'mana', 'stats', 'evade', 'dr', 'round', 'incoming', 'attacks', 'hotbar', 'last']),
  // A mob's Evade and Surprise are Difficulties the crawlers roll against (core p. 81), so they are read-only tiles; its
  // attacks declare, and the declared block lists what it announced. An NPC rolls like a crawler but has no AI Favor
  // (core p. 61), no hot bar and no declarations. Both cast from a spell list.
  mob: Object.freeze(['identity', 'health', 'mana', 'stats', 'mobDifficulties', 'dr', 'round', 'declared', 'reactions', 'attacks', 'spells', 'last']),
  npc: Object.freeze(['identity', 'health', 'mana', 'stats', 'evade', 'dr', 'round', 'reactions', 'attacks', 'spells', 'last']),
  // A vehicle has no Actions, no Evade and no stats (core p. 72): its play page is its Health, its driver's controls,
  // the Difficulties that follow from its speed, and who is aboard.
  mount_vehicle: Object.freeze(['identity', 'health', 'dr', 'drive', 'vehicleDifficulties', 'crew'])
});

/** The blocks this actor's page 0 draws, or null when its type has no page 0. The only place that switches on type. */
export function pageZeroBlocks(actor) {
  const type = actor?.type;
  if (!Object.hasOwn(PAGE_ZERO_BLOCKS, type)) return null;
  return PAGE_ZERO_BLOCKS[type];
}

/** Whether this actor's sheet offers page 0. */
export function pageZeroOffered(actor) {
  return pageZeroBlocks(actor) !== null;
}
