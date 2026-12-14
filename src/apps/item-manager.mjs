/**
 * Sprinter RPG — Item & Equipment Library / Manager Application
 * Centralized interface for browsing, selecting, creating, and managing
 * physical gear (weapons, armor, accessories), consumables, potions, wands, and scrolls.
 */
import { COGToolApp } from './tool-app.mjs';
import { CatalogBrowserMixin } from './catalog-browser.mjs';
import { SYSTEM_PATH } from '../constants.mjs';
import { searchRows } from '../content/unified-catalog.mjs';
import { SOURCE_INDEX_FIELD } from '../utils/content-source.mjs';
import { itemViewer } from '../documents/actor/item-viewer.mjs';
import { describeItem, summaryText } from '../utils/item-describer/index.mjs';
import { isScratchLootType, lootTypeLabel, LOOT_TYPE_CHOICES } from '../models/items/loot-model.mjs';
import { cooldownBadge } from '../utils/time/cooldown-badge.mjs';
import { currentTimeContext } from '../documents/actor/dungeon-time.mjs';
import { itemWorth } from '../documents/item/item-value.mjs';
import { GEAR_SLOTS } from '../utils/gear/gear-slots.mjs';
import { ITEM_CATEGORIES, itemCategoryOf, itemCategoryLabel, itemTypeFilters, matchesItemFilter, PLAIN_GEAR_CATEGORY } from '../utils/gear/item-category.mjs';
import { localiseKey } from '../utils/lang-text.mjs';
import { htmlSnippet } from '../utils/ui/html-snippet.mjs';
import { definitionAccess } from '../utils/item-describer/definition-context.mjs';
import { launcher } from '../data/launchers.mjs';

const LAUNCHER = launcher('item-library');


const TPL = `${SYSTEM_PATH}/templates/apps/item-manager`;
const PARTIALS = `${SYSTEM_PATH}/templates/apps/partials`;

/** The Slot filter's value for "no slot": a slot id starts with a letter, so it cannot collide with one. */
const NO_SLOT_FILTER = '-';

/** The badge colour of each gear category; any category not listed (armor, tattoos, patches) is info. */
const GEAR_BADGE_COLORS = Object.freeze({
  weapons: 'var(--cog-warning-fill)',
  [PLAIN_GEAR_CATEGORY]: 'var(--cog-success-fill)',
  accessories: 'var(--cog-magic-fill)'
});

/**
 * Index fields the item cards read (badge, mechanics summary, cooldown and spell labels, snippet). A pack index returns only
 * what is requested, so every `system.*` field the card or its filters read belongs here.
 */
export const ITEM_MANAGER_INDEX_FIELDS = Object.freeze([
  'type', 'img', 'system.value', 'system.valueSet', 'system.grants', 'system.enchantments', 'system.tags', 'system.spellRank', 'system.box', 'system.blueprint', 'system.book', 'system.area', 'system.aura', 'system.asTriggers', 'system.craftModifiers', 'system.vehicleModifiers', 'system.quantity', 'system.slot', 'system.lootType',
  'system.equipped', 'system.isWeapon', 'system.drBonus',
  'system.damageModifiers', 'system.defenseModifiers', 'system.attackModifiers', 'system.checkModifiers',
  'system.baseDamage', 'system.charges', 'system.outcomes', 'system.notes', 'system.description',
  'system.cooldown', 'system.rankBreaks', 'system.spellName', 'system.spellIdentifier', 'system.identifier', SOURCE_INDEX_FIELD
]);

/**
 * The seed a New on a category pill starts from: the first slot or loot type, in its registry's order, that `itemCategoryOf`
 * files under the category. A category its kind's own seed (or the model's initial value) already files gets none.
 * @param {string} categoryId an `ITEM_CATEGORIES` id (or `all`, a type id)
 * @returns {object}
 */
function categorySeed(categoryId) {
  const category = ITEM_CATEGORIES.find((c) => c.id === categoryId);
  if (category?.type === 'gear') {
    const slot = Object.keys(GEAR_SLOTS).find((id) => itemCategoryOf({ type: 'gear', system: { slot: id, isWeapon: false } }) === categoryId);
    return ['tattoos', 'patches', 'accessories'].includes(categoryId) && slot ? { system: { slot } } : {};
  }
  if (category?.type === 'loot') {
    const initial = LOOT_TYPE_CHOICES[0].value;
    const lootType = LOOT_TYPE_CHOICES.map((choice) => choice.value).find((value) => itemCategoryOf({ type: 'loot', system: { lootType: value } }) === categoryId);
    return lootType && lootType !== initial ? { system: { lootType } } : {};
  }
  return {};
}

export class COGItemManager extends CatalogBrowserMixin(COGToolApp) {
  static CATALOG = {
    kind: 'item',
    fields: ITEM_MANAGER_INDEX_FIELDS,
    collection: 'items',
    list: 'getUnifiedItems',
    library: 'items',
    sortColumns: [{ id: 'value', labelKey: 'COG.Library.Sort.value', firstDirection: 'desc', compare: (a, b) => a.goldVal - b.goldVal }],
    search: { input: '.item-search-input', clear: '.item-search-clear', parts: ['list', 'footer'] }
  };

  static LAUNCHER = LAUNCHER;
  static DEFAULT_OPTIONS = {
    id: 'cog-item-manager',
    classes: ['cog-sheet-window', 'cog-item-manager-window'],
    position: { width: 860, height: 780 },
    window: { title: LAUNCHER.titleKey, icon: LAUNCHER.icon, resizable: true },
    actions: {
      setCategory: COGItemManager.#onSetCategory,
      setSlot: COGItemManager.#onSetSlot,
      addItem: COGItemManager.#onAddItem
    }
  };

  // The search box lives in `controls`; typing re-renders only `list` and `footer`, so the input keeps focus and caret.
  static PARTS = {
    controls: { template: `${TPL}/controls.hbs`, templates: [`${PARTIALS}/library-new.hbs`] },
    list: { template: `${TPL}/list.hbs`, scrollable: [''], templates: [`${PARTIALS}/library-sort-strip.hbs`, `${PARTIALS}/library-sort-button.hbs`, `${PARTIALS}/library-pick.hbs`] },
    footer: { template: `${TPL}/footer.hbs` }
  };

  constructor(options = {}) {
    super(options);
    this.activeCategory = options.activeCategory || options.activeType || 'all';
    this.activeSlot = options.activeSlot || 'all';
  }

  /** @override */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    // Item cards are drag sources; the root persists across part re-renders, so delegate once.
    this.element.addEventListener('dragstart', (event) => {
      if (event.target?.closest?.('.cog-item-card-draggable')) this._onDragStart(event);
    });
  }

  /** Gear and loot from the packs, the registered definitions and the world; a world copy merges into its source by link. */
  getUnifiedItems() {
    return this.catalogRows();
  }

  /** @override */
  async _prepareContext(options = {}) {
    const context = await super._prepareContext(options);
    return this.#unify(await this.#prepareCategoryContext(context));
  }

  /** Whether the bound crawler may see an item's value (no actor: yes). */
  #canSeeValue() {
    return this.actor ? (typeof this.actor.canSeeItemValue === 'function' ? this.actor.canSeeItemValue() : true) : true;
  }

  /** The rows, the category pills and the slot select the Item Library draws. */
  async #prepareCategoryContext(context) {
    context.pickMode = Boolean(this.onPick);
    const rawItems = await this.getUnifiedItems();
    const canSeeValue = this.#canSeeValue();
    const now = currentTimeContext(this.actor);
    const viewer = itemViewer({ actor: this.actor });
    const summaries = await Promise.all(rawItems.map(async item => summaryText(await describeItem(item, { viewer }))));
    const notesShown = (item) => !item.isWorld || definitionAccess(globalThis.game?.items?.get(item.id), globalThis.game?.user).showNotes;

    const decoratedItems = rawItems.map((item, index) => {
      const sys = notesShown(item) ? (item.system || {}) : { ...item.system, notes: '' };
      const type = item.type || 'gear';
      const slot = String(sys.slot ?? '').toLowerCase().trim();
      const slotLabel = slot ? (GEAR_SLOTS[slot]?.label ?? slot) : '';
      const lootType = String(sys.lootType || 'consumable').toLowerCase().trim();
      const category = itemCategoryOf(item);
      const goldVal = Number(itemWorth({ type, system: sys })) || 0;
      const match = item.ownedItem;
      const ownedQty = match ? Number(match.system?.quantity) || 1 : 0;

      let badgeLabel;
      let badgeColor;
      if (type === 'gear') {
        badgeLabel = category === PLAIN_GEAR_CATEGORY ? itemCategoryLabel(PLAIN_GEAR_CATEGORY) : localiseKey(`COG.ItemBadge.${category}`);
        badgeColor = GEAR_BADGE_COLORS[category] ?? 'var(--cog-info-fill)';
      } else {
        badgeLabel = lootTypeLabel(lootType);
        if (lootType === 'scroll') badgeColor = 'var(--cog-header-fill)';
        else if (lootType === 'wand') badgeColor = 'var(--cog-magic-fill)';
        else if (isScratchLootType(lootType)) badgeColor = 'var(--cog-gold-fill)';
        else badgeColor = 'var(--cog-success-fill)';
      }

      return {
        ...item,
        system: sys,
        slot,
        slotLabel,
        lootType,
        isWeapon: category === 'weapons',
        category,
        goldVal,
        displayValue: canSeeValue ? `${goldVal} GP` : '???',
        canSeeValue,
        ownedQty,
        cooldownBadge: match && this.actor ? cooldownBadge(this.actor, match, now) : null,
        badgeLabel,
        badgeColor,
        mechanicsSummary: summaries[index],
        descriptionSnippet: sys.notes || htmlSnippet(sys.description)
      };
    });

    // The pills: All, then each Item type's pill followed by its categories (Principle 5: worded here, not in the template).
    const pills = [{ id: 'all', label: localiseKey('COG.ItemCategory.All') }];
    for (const type of itemTypeFilters()) {
      pills.push({ id: type.id, label: localiseKey(type.labelKey) });
      for (const id of type.categories) pills.push({ id, label: itemCategoryLabel(id) });
    }
    for (const pill of pills) {
      pill.count = decoratedItems.filter((i) => matchesItemFilter(i, pill.id)).length;
      pill.active = pill.id === this.activeCategory;
    }

    let filtered = decoratedItems.filter((i) => matchesItemFilter(i, this.activeCategory));
    if (this.activeSlot === NO_SLOT_FILTER) filtered = filtered.filter((i) => i.category === PLAIN_GEAR_CATEGORY);
    else if (this.activeSlot !== 'all') filtered = filtered.filter((i) => i.type === 'gear' && i.slot === this.activeSlot);
    filtered = searchRows(filtered, this.searchQuery, (i) => [i.name, i.descriptionSnippet, i.mechanicsSummary, i.badgeLabel, i.slotLabel]);

    return Object.assign(context, {
      actor: this.actor,
      items: filtered,
      activeCategory: this.activeCategory,
      activeSlot: this.activeSlot,
      pills,
      counts: Object.fromEntries(pills.map((p) => [p.id, p.count])),
      canSeeValue,
      slots: [
        { key: 'all', label: 'All Slots' },
        { key: NO_SLOT_FILTER, label: localiseKey('COG.PlainGear.SlotNone') },
        ...Object.values(GEAR_SLOTS).map((s) => ({ key: s.id, label: s.label }))
      ]
    });
  }

  /** The one-library context: the rows ordered by the sort headers, each with its definition when open. */
  async #unify(context) {
    this.sortRows(context.items, context);
    await this.attachDefinitions(context.items);
    return context;
  }

  /** @override Value is not drawn for a crawler who cannot see item values. */
  hiddenSortColumns() {
    return this.#canSeeValue() ? [] : ['value'];
  }

  /** @override The kinds the active pill holds (the New button's choice). */
  newItemKinds() {
    const active = this.activeCategory;
    if (active === 'all') return this.libraryKinds();
    const category = ITEM_CATEGORIES.find((c) => c.id === active);
    if (category) return [category.kind];
    return [...new Set(ITEM_CATEGORIES.filter((c) => c.type === active).map((c) => c.kind))];
  }

  /** @override A category pill's seed (3.5), else none. */
  newItemSeed() {
    return categorySeed(this.activeCategory);
  }

  /**
   * Add a selected item to the current crawler's inventory.
   * @param {object} itemData
   * @returns {Promise<COGItem|null>}
   */
  addItemToActor(itemData) {
    return this.addRowToActor(itemData, {
      noActorMessage: 'No actor bound to add this item to!',
      message: this.actor ? `Added "${itemData.name}" to ${this.actor.name}'s inventory.` : undefined
    });
  }

  static async #onSetCategory(event, target) {
    this.activeCategory = target.dataset.category || 'all';
    await this.render();
  }

  static async #onSetSlot(event, target) {
    this.activeSlot = target.value || 'all';
    await this.render();
  }

  /** Add Item to Actor Inventory */
  static async #onAddItem(event, target) {
    // The card row carries the item's id; the buttons inside it resolve through the row, never by name.
    const match = await this.rowById(target.closest('[data-item-id]')?.dataset.itemId);
    if (match) {
      await this.addItemToActor(match);
    }
  }

  /** Fill the drag payload for the item card under the pointer. */
  _onDragStart(event) {
    const el = event.target?.closest?.('.cog-item-card-draggable') ?? event.currentTarget;
    const itemName = el.dataset.itemName;
    if (!itemName) return;

    // The card carries the item's id: resolve by id (world item, else registered definition), never by name.
    const dragData = this.dragPayload(el.dataset.itemId, itemName, { type: 'gear', img: 'icons/svg/item-bag.svg', flags: true });
    event.dataTransfer?.setData('text/plain', JSON.stringify(dragData));
  }
}
