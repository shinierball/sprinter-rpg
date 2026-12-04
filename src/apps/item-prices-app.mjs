/**
 * Item Prices (GM): the numbers the rulebooks do not give, which an item's automatic worth is worked out from (a gear's
 * base price, an Evade bonus's bonus level, ...). One number input per `PROPOSED_PRICE_DEFAULTS` key with its default as
 * the placeholder; a blank input follows the default. Saved to the world setting `itemPrices`, which `itemValueContext`
 * reads. Opened from a Configure Settings menu button.
 */
import { COGToolApp } from './tool-app.mjs';
import { SYSTEM_ID, SYSTEM_PATH } from '../constants.mjs';
import { ITEM_PRICES_SETTING } from '../documents/item/item-value.mjs';
import { PROPOSED_PRICE_DEFAULTS, PROPOSED_PRICE_GROUPS, PRICE_GROUP_ORDER, priceOverrides } from '../data/rules/value-rules.mjs';
import { localiseKey as t } from '../utils/lang-text.mjs';

/** The keys that are gold amounts; every other key is a bonus level or a factor (see its hint). */
const GOLD_KEYS = new Set(['gearBase', 'plainLootBase', 'craftingMaterialBase', 'questItem']);

/** The unit label of a key's input: gold, feet, dice, a 0-to-1 share, or (the rest) bonus levels. */
function unitKey(key) {
  if (GOLD_KEYS.has(key)) return 'COG.ItemPrices.UnitGold';
  if (key === 'baselineMoveFeet') return 'COG.ItemPrices.UnitFeet';
  if (key === 'trapFloorDice') return 'COG.ItemPrices.UnitDice';
  return key === 'blueprintShare' ? 'COG.ItemPrices.UnitShare' : 'COG.ItemPrices.UnitLevels';
}

export class COGItemPricesApp extends COGToolApp {
  static DEFAULT_OPTIONS = {
    id: 'cog-item-prices',
    classes: ['cog-sheet-window', 'cog-item-prices-window'],
    position: { width: 520, height: 'auto' },
    window: { icon: 'fa-solid fa-coins', resizable: true },
    actions: {
      resetItemPrices: COGItemPricesApp.#onReset,
      saveItemPrices: COGItemPricesApp.#onSave
    }
  };

  static PARTS = {
    form: { template: `${SYSTEM_PATH}/templates/apps/item-prices/form.hbs`, scrollable: [''] }
  };

  constructor(options = {}) {
    super(options);
    this.options.window.title = t('COG.ItemPrices.Title');
    /** Typed text by key as drafted, kept across a Reset re-render; null = from the stored overrides. */
    this.draft = null;
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const stored = globalThis.game?.settings?.get?.(SYSTEM_ID, ITEM_PRICES_SETTING) ?? {};
    const own = this.draft ?? priceOverrides(stored);
    const rows = Object.entries(PROPOSED_PRICE_DEFAULTS).map(([key, fallback]) => ({
      key,
      label: t(`COG.ItemPrices.Key.${key}.Label`),
      hint: t(`COG.ItemPrices.Key.${key}.Hint`),
      unit: t(unitKey(key)),
      value: own[key] ?? '',
      placeholder: String(fallback),
      max: key === 'blueprintShare' ? 1 : null,
      step: key === 'blueprintShare' ? '0.05' : 'any'
    }));
    context.groups = PRICE_GROUP_ORDER.map((id) => ({
      id,
      label: t(`COG.ItemPrices.Group.${id}`),
      rows: rows.filter((row) => PROPOSED_PRICE_GROUPS[row.key] === id)
    })).filter((group) => group.rows.length);
    return context;
  }

  /** The inputs as they stand on screen, by key (blank text for a blank input). */
  #readForm() {
    const typed = {};
    for (const key of Object.keys(PROPOSED_PRICE_DEFAULTS)) typed[key] = this.element?.querySelector(`[data-price-key="${key}"]`)?.value ?? '';
    return typed;
  }

  /** Blank every input: each number follows its default again (nothing is stored until Save). */
  static async #onReset() {
    this.draft = {};
    return this.render();
  }

  static async #onSave() {
    await globalThis.game.settings.set(SYSTEM_ID, ITEM_PRICES_SETTING, priceOverrides(this.#readForm()));
    this.draft = null;
    return this.close();
  }
}

/** The Configure Settings menu type: renders nothing itself and hands over to the single prices window. */
export class COGItemPricesLauncher extends COGToolApp {
  /** @override */
  async render() {
    await COGItemPricesApp.open();
    return this;
  }
}
