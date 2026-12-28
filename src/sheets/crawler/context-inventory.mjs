/**
 * Page 2 (Equipment & Inventory) context: Determine Value gating, inventory sort order and the category groups.
 */
import { readFlag, writeFlag } from '../../utils/flags.mjs';
import { merchantConfig, RESTOCK_SUGGESTION_GOLD } from '../../data/rules/merchant-rules.mjs';
import { isStockItem, purseOf, tradeEntry } from '../../documents/actor/merchant-stock.mjs';
import { itemWorth } from '../../documents/item/item-value.mjs';
import { getCurrentFloor } from '../../utils/floor/current-floor.mjs';
import { sortItems } from './context-items.mjs';
import { cooldownBadge } from '../../utils/time/cooldown-badge.mjs';
import { contingencyHolds, heldBadgeOf } from '../../documents/actor/contingency-hold.mjs';
import { brokenStateOf } from '../../documents/item/enchantments.mjs';
import { canDeconstructItem, ownsSalvageSkill } from '../../documents/item/deconstruct.mjs';
import { currentTimeContext } from '../../documents/actor/dungeon-time.mjs';
import { itemProvenance } from '../../utils/ui/item-provenance.mjs';
import { lootBoxTierDef } from '../../data/loot-box-tiers.mjs';
import { usedFromLabel } from '../../documents/actor/used-items.mjs';
import { boxViews, unopenedBoxUnits } from '../../documents/actor/loot-box-entries.mjs';
import { groupItemsByCategory } from '../../utils/gear/item-category.mjs';
import { prepareContainers } from './context-containers.mjs';
import { pendingPicks } from '../../utils/gear/row-pick.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { inventoryTabsView, historyRowsOf, HISTORY_TAB, ALL_TAB } from './inventory-tabs.mjs';

const byName = (a, b) => (a.name || '').localeCompare(b.name || '');
// The worth `prepareInventory` read once per item.
const value = (item) => item.worth;

const text = langText({ 'COG.InventoryTabs.All': 'All', 'COG.InventoryTabs.History': 'History' });

const INVENTORY_SORT_FLAG = 'inventorySort';

/** The inventory sort mode stored on a crawler (undefined when none is). */
const inventorySortOf = (actor) => readFlag(actor, INVENTORY_SORT_FLAG);

/** Store the inventory sort mode on a crawler. */
export const storeInventorySort = (actor, mode) => writeFlag(actor, INVENTORY_SORT_FLAG, mode);

const SORTERS = {
  'value-desc': (a, b) => (value(b) - value(a)) || byName(a, b),
  'value-asc': (a, b) => (value(a) - value(b)) || byName(a, b),
  name: byName
};

/** The GM's merchant panel on an NPC's inventory page; null elsewhere. */
function prepareMerchantPanel(context, actor) {
  context.merchantPanel = null;
  if (actor.type !== 'npc' || !game.user?.isGM) return;
  const cfg = merchantConfig(actor);
  context.merchantPanel = { showStock: cfg !== null, showWindow: cfg !== null, stockCount: cfg ? [...actor.items].filter(isStockItem).length : 0, haggleCount: cfg?.haggles.length ?? 0, purse: null };
  if (cfg) {
    const floor = getCurrentFloor();
    context.merchantPanel.purse = { gold: purseOf(actor, cfg) ?? actor.system?.currency?.gold ?? 0, tracked: cfg.tracksPurse, restock: cfg.restock, suggestion: RESTOCK_SUGGESTION_GOLD * floor * floor };
  }
}

/** The stock whose automatic worth leaves effects unpriced: the GM is told, nothing is blocked. */
function markPartialStock(context, actor) {
  if (!context.merchantPanel || !merchantConfig(actor)) return;
  context.merchantPanel.partialCount = [...actor.items].filter(isStockItem).filter((item) => tradeEntry(item).partial).length;
}

/**
 * @param {object} context
 * @param {Actor} actor
 * @param {string|null} sheetSort sort mode chosen on this sheet instance (wins over the stored flag)
 * @param {string|null} sheetTab inventory tab chosen on this sheet instance (not stored)
 * @param {Set<string>} [openContainers] the ids of the containers this sheet shows open (12.36)
 */
export function prepareInventory(context, actor, sheetSort = null, sheetTab = null, openContainers = new Set()) {
  const determineValueRank = actor.getDetermineValueRank();
  const canSeeItemValue = actor.canSeeItemValue();
  const canSortByValue = actor.canSortInventoryByValue();
  const inventorySort = sheetSort || inventorySortOf(actor) || 'default';

  context.determineValueRank = determineValueRank;
  context.canSeeItemValue = canSeeItemValue;
  context.canSortByValue = canSortByValue;
  context.inventorySort = inventorySort;
  // The recycle icon shows on a row only for a crawler that owns a Skill with a Salvage check (12.34)
  const showDeconstruct = ownsSalvageSkill(actor);
  context.showDeconstruct = showDeconstruct;
  prepareMerchantPanel(context, actor);
  markPartialStock(context, actor);

  const viewer = { gm: Boolean(globalThis.game?.user?.isGM), originVisible: actor.canSeeItemOrigin() };
  context.canTakeBackGold = viewer.gm;
  const now = currentTimeContext(actor);
  // What the actor's Contingencies hold back, read once for every row's [HELD] badge
  const holds = contingencyHolds(actor);
  for (const item of [...context.gear, ...context.loot]) {
    if (holds) item.held = heldBadgeOf(actor, item, holds);
    item.worth = itemWorth(item);
    item.canDeconstruct = showDeconstruct && canDeconstructItem(actor, item);
    item.cooldownBadge = cooldownBadge(actor, item, now);
    if (item.type === 'gear') {
      const state = brokenStateOf(item);
      item.brokenState = state.brokenState;
      item.brokenLabel = state.brokenLabel;
      // A row still waiting for the pick made when the item is received (12.43d): the player sees it on the line
      item.hasPendingPick = pendingPicks(item).length > 0;
    }
    const { entries } = itemProvenance(item, viewer);
    // One provenance chip (the first of the origin kinds), then the source chip (7.7d) without text.
    const row = [entries.find((e) => e.kind !== 'source'), entries.find((e) => e.kind === 'source')].filter(Boolean);
    item.provenance = row.length ? { entries: row, compact: true } : null;
    item.canSeeValue = canSeeItemValue;
    item.displayValue = canSeeItemValue ? `${value(item)} GP` : '???';
  }

  const valueSort = inventorySort === 'value-desc' || inventorySort === 'value-asc';
  const sorter = (valueSort && !canSortByValue) ? sortItems : (SORTERS[inventorySort] ?? sortItems);
  // Unopened loot boxes are not inventory: the crawler's `system.lootBoxes` entries sit in their own strip (name, tier,
  // quantity). The GM sees the strip when it is empty too, as the place a box template is dropped.
  context.lootBoxes = boxViews(actor).map((view) => {
    const tier = lootBoxTierDef(view.tier);
    return { id: view.id, name: view.name, tier: tier.id, tierLabel: tier.label, tierColor: tier.color, tierIcon: tier.icon, quantity: view.quantity };
  });
  context.showLootBoxStrip = context.lootBoxes.length > 0 || viewer.gm;
  // The junk used-up consumables leave sits in its own collapsed group, out of the list and with no Use button (3.76 B2).
  context.usedLoot = context.loot.filter((item) => item.system?.used === true);
  context.loot = context.loot.filter((item) => item.system?.used !== true);
  for (const item of context.usedLoot) {
    item.usedFromLabel = usedFromLabel(item);
  }
  // 7.3d: the "Open loot boxes (N)" button counts the box units the crawler holds.
  context.lootBoxUnits = unopenedBoxUnits(actor);
  context.usedLootCount = context.usedLoot.reduce((sum, item) => sum + (Number(item.system?.quantity) || 0), 0);
  context.gear.sort(sorter);
  context.loot.sort(sorter);
  context.usedLoot.sort(byName);
  // The table lists the items under the item picker's categories (weapons, armor, ... other items), each group sorted
  context.inventoryGroups = groupItemsByCategory([...context.gear, ...context.loot]);
  // Containers (12.36): the Containers group first, held items under their containers, a held item named on its category tab
  const tabGroups = prepareNestedInventory(context, openContainers);
  prepareInventoryTabs(context, actor, viewer.gm, sheetTab, tabGroups);
}

/**
 * Containers (12.36): the groups of the All view with held items under their containers, `heldChips`, and the
 * groups a category tab shows (held items included).
 */
function prepareNestedInventory(context, openContainers) {
  const nested = prepareContainers([...context.gear, ...context.loot], openContainers);
  context.heldChips = nested.chips;
  context.inventoryGroups = nested.groups;
  return nested.tabGroups;
}

/** The tab strip (every crawler) and the History tab (Rank 5, the GM at any Rank): one category shown at a time. */
function prepareInventoryTabs(context, actor, gm, sheetTab, tabGroups = null) {
  const history = gm || actor.canSeeItemHistory();
  // `tabGroups` (containers): the groups a category tab shows, held items included; the All view keeps `inventoryGroups`
  const view = inventoryTabsView(tabGroups ?? context.inventoryGroups, {
    active: sheetTab,
    history,
    labels: { all: text('COG.InventoryTabs.All'), history: text('COG.InventoryTabs.History') }
  });
  context.inventoryTabs = view.tabs;
  context.inventoryTab = view.active;
  context.inventoryGroups = tabGroups && (view.active === ALL_TAB || view.active === HISTORY_TAB) ? context.inventoryGroups : view.groups;
  context.showHistory = view.active === HISTORY_TAB;
  context.historyRows = history ? historyRowsOf([...context.gear, ...context.loot]) : [];
}
