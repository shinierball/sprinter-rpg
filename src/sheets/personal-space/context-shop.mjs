/**
 * The Shop tab of a personal space (a house rule): the stash items its owner marks for sale, each with an optional typed
 * price, the settings read out in one line, and the denizens the GM lists on the market. Built for the space sheet; every
 * listing write goes through `changeListing`, which prunes listings whose item has left the stash.
 */
import { askingPrice, merchantConfig, prunedListings, storefrontConfig, withListing } from '../../data/rules/merchant-rules.mjs';
import { canSeeItemValue } from '../../documents/actor/actor-inventory.mjs';
import { isStockItem, tradeEntry } from '../../documents/actor/merchant-stock.mjs';
import { storefrontProfile } from '../../documents/actor/merchant-trade.mjs';
import { userRunsSpace } from '../../documents/actor/personal-space-links.mjs';
import { storefrontOf, storefrontUpgradeOf } from '../../documents/actor/trade-profile.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';

/** What a price placeholder reads when the owner cannot see item values (Determine Value Rank 15, core p. 189). */
const UNKNOWN_WORTH = '???';

/** The stash's item ids: every embedded item that is not an installed upgrade. */
const stashIds = (space) => [...(space.items ?? [])].filter((item) => item.type !== 'space_upgrade').map((item) => item.id);

/**
 * The Shop tab's data, or null when the space has no installed storefront upgrade. A closed one (its Open box unticked) gives
 * `open: false` with the Open toggle's data only.
 * @param {Actor} space a personal space
 * @param {{ isGM?: boolean }} [viewer]
 */
export function shopContext(space, { isGM = false } = {}) {
  const upgrade = storefrontUpgradeOf(space);
  if (!upgrade) return null;
  const cfg = storefrontConfig(upgrade.system);
  if (!cfg) return { upgradeId: upgrade.id, open: false, canEdit: userRunsSpace(space), canTrade: false, canPostCard: false, isGM, rows: [], visitors: [], visitorOptions: [] };
  const owner = resolveActorByUuid(space.system?.ownerUuid);
  const seesWorth = isGM || (owner ? canSeeItemValue(owner) : false);
  const listed = new Map(cfg.listings.map((l) => [l.itemId, l]));
  const rows = [...(space.items ?? [])].filter(isStockItem).map((item) => {
    const entry = tradeEntry(item);
    const listing = listed.get(item.id);
    return {
      id: item.id,
      name: item.name,
      img: item.img,
      qty: entry.quantity,
      listed: Boolean(listing),
      price: listing?.price ?? '',
      placeholder: seesWorth ? String(askingPrice(entry, cfg)) : UNKNOWN_WORTH,
      partial: isGM && entry.partial === true
    };
  });
  const visitors = cfg.visitorUuids.map((uuid) => ({ uuid, name: resolveActorByUuid(uuid)?.name ?? uuid }));
  const taken = new Set(cfg.visitorUuids);
  const visitorOptions = isGM
    ? [...(globalThis.game?.actors ?? [])].filter((a) => merchantConfig(a) && !taken.has(a.uuid)).map((a) => ({ uuid: a.uuid, name: a.name }))
      .sort((a, b) => a.name.localeCompare(b.name))
    : [];
  return {
    upgradeId: upgrade.id,
    open: true,
    sellRate: cfg.sellRate,
    buys: cfg.buys,
    buyRate: cfg.buyRate,
    haggling: cfg.acceptsHaggling,
    canEdit: userRunsSpace(space),
    // Trading from the sheet: the card is the owner's or the GM's to post
    canTrade: Boolean(storefrontProfile(space)),
    canPostCard: Boolean(storefrontProfile(space)) && userRunsSpace(space),
    isGM,
    rows,
    visitors,
    visitorOptions
  };
}

/**
 * One change to one listing, written to the storefront upgrade with the dead listings pruned. Nothing is written when the
 * list does not change. Listing an item that is not stock (or not in the stash) is ignored.
 * @param {Actor} space
 * @param {string} itemId
 * @param {{ listed?: boolean, price?: number|null|'' }} change see `withListing`
 * @returns {Promise<boolean>} whether the upgrade was written
 */
export async function changeListing(space, itemId, change) {
  const upgrade = storefrontOf(space);
  if (!upgrade) return false;
  const item = space.items?.get(itemId);
  if (change?.listed === true && !(item && isStockItem(item))) return false;
  const current = storefrontConfig(upgrade.system).listings;
  const next = prunedListings(withListing(current, itemId, change), stashIds(space));
  if (next === current) return false;
  await upgrade.update({ 'system.storefront.listings': next });
  return true;
}

/**
 * Add or remove one NPC merchant on the shop's market (the GM's call).
 * @param {Actor} space
 * @param {string} uuid the NPC's uuid
 * @param {boolean} listed
 * @returns {Promise<boolean>} whether the upgrade was written
 */
export async function changeVisitor(space, uuid, listed) {
  const upgrade = storefrontOf(space);
  const id = String(uuid ?? '');
  if (!upgrade || !id) return false;
  const current = storefrontConfig(upgrade.system).visitorUuids;
  if (listed && (current.includes(id) || !merchantConfig(resolveActorByUuid(id)))) return false;
  if (!listed && !current.includes(id)) return false;
  await upgrade.update({ 'system.storefront.visitorUuids': listed ? [...current, id] : current.filter((u) => u !== id) });
  return true;
}

/**
 * Open or close the shop: the same stored field the upgrade's sheet writes (`system.storefront.enabled`).
 * @param {Actor} space
 * @param {boolean} open
 * @returns {Promise<boolean>} whether the upgrade was written
 */
export async function changeShopOpen(space, open) {
  const upgrade = storefrontUpgradeOf(space);
  if (!upgrade || Boolean(storefrontConfig(upgrade.system)) === Boolean(open)) return false;
  await upgrade.update({ 'system.storefront.enabled': Boolean(open) });
  return true;
}
