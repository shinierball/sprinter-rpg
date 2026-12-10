/**
 * Whether a user may create world Items: the test Foundry applies to its own Create button (`Item.canUserCreate`), else the
 * `ITEM_CREATE` permission. Below the layering line so a relay (`gear-sets-relay.mjs`) can ask it of the requesting user;
 * the window's `canCreateItems` (`src/apps/item-create.mjs`) asks it of the current user.
 * @param {object|null|undefined} user a Foundry User
 * @returns {boolean}
 */
export function userCanCreateItems(user) {
  const ItemClass = globalThis.CONFIG?.Item?.documentClass ?? globalThis.foundry?.documents?.Item ?? globalThis.Item;
  if (typeof ItemClass?.canUserCreate === 'function') return Boolean(ItemClass.canUserCreate(user));
  return Boolean(user?.isGM || user?.can?.('ITEM_CREATE'));
}
