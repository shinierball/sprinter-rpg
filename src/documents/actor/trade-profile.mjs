/**
 * The trade profile of a shop: what the merchant engine asks to find out who is selling, from which stock, paid from whose
 * gold and haggled against whom. An enabled NPC merchant is one; a personal space with an enabled Storefront upgrade (a house
 * rule) is the other, its owner crawler the merchant. Both give `cfg` in `merchantConfig`'s shape, so the quote, the haggle and
 * the relay run on either unchanged.
 */
import { merchantConfig, storefrontConfig, listedEntries, merchantPurse } from '../../data/rules/merchant-rules.mjs';
import { isStockItem, tradeEntry, purseOf, worldNow } from './merchant-stock.mjs';
import { TRADE_UPGRADE_TAG } from '../../data/tag-vocabulary.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';

/**
 * @typedef {object} TradeProfile
 * @property {'merchant'|'storefront'} kind
 * @property {Actor} shop the actor the window, the card, the relay and the receipt name: the NPC or the personal space
 * @property {object} cfg `merchantConfig(npc)` or `storefrontConfig(upgrade.system)`
 * @property {Actor|null} purseActor whose `system.currency.gold` pays and is paid: the NPC, or the space's owner crawler
 * @property {Actor} opponent the haggle's foe and the party test's other side: the NPC, or the owner crawler
 * @property {Item|null} configItem the storefront upgrade (haggles and listings are written there); null for an NPC
 */

const bySortThenId = (a, b) => (Number(a.sort) || 0) - (Number(b.sort) || 0) || String(a.id).localeCompare(String(b.id));

/** The installed (`purchased` not false), enabled storefront upgrade of a personal space: the first by `sort`, then id; null when none. */
export function storefrontOf(space) {
  if (space?.type !== 'personal_space') return null;
  const found = [...(space.items ?? [])].filter((item) => item.type === 'space_upgrade'
    && item.system?.purchased !== false && storefrontConfig(item.system) !== null);
  return found.sort(bySortThenId)[0] ?? null;
}

/**
 * The installed storefront upgrade of a personal space, Open or closed (Question 2974 b): the enabled one when there is
 * one, else the first installed upgrade tagged `upgrade.trade`. Null when none. The Shop tab shows on it.
 */
export function storefrontUpgradeOf(space) {
  const open = storefrontOf(space);
  if (open || space?.type !== 'personal_space') return open;
  const tagged = [...(space.items ?? [])].filter((item) => item.type === 'space_upgrade'
    && item.system?.purchased !== false && Array.isArray(item.system?.tags) && item.system.tags.includes(TRADE_UPGRADE_TAG));
  return tagged.sort(bySortThenId)[0] ?? null;
}

/**
 * The trade profile of an actor: an enabled NPC merchant, or a personal space whose storefront is enabled and whose owner
 * resolves to a world crawler. Null otherwise. Reads no live flag.
 * @param {Actor|null|undefined} actor
 * @returns {TradeProfile|null}
 */
export function tradeProfile(actor) {
  const npcCfg = merchantConfig(actor);
  if (npcCfg) return { kind: 'merchant', shop: actor, cfg: npcCfg, purseActor: actor, opponent: actor, configItem: null };
  const upgrade = storefrontOf(actor);
  if (!upgrade) return null;
  const owner = resolveActorByUuid(actor.system?.ownerUuid);
  if (owner?.type !== 'crawler') return null;
  return { kind: 'storefront', shop: actor, cfg: storefrontConfig(upgrade.system), purseActor: owner, opponent: owner, configItem: upgrade };
}

/** The stock entries: an NPC's stock items, or a storefront's listed ones (`listedEntries` of the stash's). */
export function profileStock(profile) {
  const entries = [...(profile.shop.items ?? [])].filter(isStockItem).map(tradeEntry);
  return profile.kind === 'storefront' ? listedEntries(entries, profile.cfg.listings) : entries;
}

/** What the shop can pay now: an NPC's purse (null when it tracks none), or a storefront's owner gold, which never refills. */
export function profilePurse(profile) {
  if (profile.kind === 'merchant') return purseOf(profile.shop, profile.cfg);
  return merchantPurse(profile.cfg, profile.purseActor.system?.currency?.gold, worldNow());
}

/** Where the profile's haggles are written: `system.merchant.haggles` on the NPC, `system.storefront.haggles` on the upgrade. */
export function profileHaggleTarget(profile) {
  return profile.kind === 'storefront'
    ? { doc: profile.configItem, path: 'system.storefront.haggles' }
    : { doc: profile.shop, path: 'system.merchant.haggles' };
}

/** Whether `actor` is the crawler whose shop this is (a token's actor counts as its base actor). The owner cannot trade at their own storefront. */
export function isShopOwner(profile, actor) {
  const owner = profile?.purseActor?.uuid;
  return Boolean(owner) && [actor?.uuid, actor?.baseActor?.uuid].includes(owner);
}
