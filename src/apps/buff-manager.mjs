/**
 * Sprinter RPG — Buff & Debuff Condition Manager Application
 * Centralized interface for browsing, inspecting, and applying status effects, buffs, and debuffs.
 */
import { COGToolApp } from './tool-app.mjs';
import { CatalogBrowserMixin } from './catalog-browser.mjs';
import { SYSTEM_PATH } from '../constants.mjs';
import { resolveFullItemData } from '../content/catalog-source.mjs';
import { searchRows } from '../content/unified-catalog.mjs';
import { classifyBuff } from '../utils/effects/buff-classify.mjs';
import { describeItem, summaryText } from '../utils/item-describer/index.mjs';
import { htmlSnippet } from '../utils/ui/html-snippet.mjs';
import { launcher } from '../data/launchers.mjs';

const LAUNCHER = launcher('buff-library');

/** Whether an entry belongs on the Stat or Defense tab, by its structured kinds (`classifyBuff`). */
const PARTIALS = `${SYSTEM_PATH}/templates/apps/partials`;
const TAB_KINDS = { stat: ['stat'], defense: ['resistance', 'immunity', 'tempHp'] };
function inTab(entry, tab) {
  return (entry.kinds ?? classifyBuff(entry.system)).some(k => TAB_KINDS[tab].includes(k));
}

export class COGBuffDebuffManager extends CatalogBrowserMixin(COGToolApp) {
  static CATALOG = {
    kind: 'condition',
    collection: 'buffs',
    list: 'getUnifiedConditions',
    library: 'buffs',
    // Buff before debuff on the first click; the mixin's name tie-break orders each side.
    sortColumns: [{ id: 'type', labelKey: 'COG.Library.Sort.type', firstDirection: 'asc', compare: (a, b) => Number(a.type === 'debuff') - Number(b.type === 'debuff') }],
    search: { input: '.condition-search-input', clear: '.condition-search-clear', parts: ['list'] }
  };

  static LAUNCHER = LAUNCHER;
  static DEFAULT_OPTIONS = {
    id: 'cog-buff-manager',
    classes: ['cog-sheet-window', 'cog-buff-manager-window'],
    position: { width: 780, height: 720 },
    window: { title: LAUNCHER.titleKey, icon: LAUNCHER.icon, resizable: true },
    actions: {
      setTab: COGBuffDebuffManager.#onSetTab,
      applyCondition: COGBuffDebuffManager.#onApplyCondition
    }
  };

  // The search box lives in `controls`; typing re-renders only `list`, so the input keeps focus and caret.
  static PARTS = {
    controls: { template: `${SYSTEM_PATH}/templates/apps/buff-manager/controls.hbs`, templates: [`${PARTIALS}/library-new.hbs`] },
    list: { template: `${SYSTEM_PATH}/templates/apps/buff-manager/list.hbs`, scrollable: [''], templates: [`${PARTIALS}/library-sort-strip.hbs`, `${PARTIALS}/library-sort-button.hbs`, `${PARTIALS}/library-pick.hbs`] }
  };

  constructor(options = {}) {
    super(options);
    this.targetSlot = options.targetSlot ?? null;
    this.activeTab = options.activeTab || 'all';
    /** Lists only the buffs carrying a tag that starts with this (the pet role and ability pickers: `pet.role.`, `pet.ability.`). */
    this.tagPrefix = typeof options.tagPrefix === 'string' ? options.tagPrefix : '';
  }

  /** Buffs and debuffs from the registered definitions, world items and the bound actor's own, sorted by type then name. */
  async getUnifiedConditions() {
    const rows = await this.catalogRows();
    if (!this.tagPrefix) return rows;
    return rows.filter((row) => row.type === 'buff' && (row.system?.tags ?? []).some((tag) => tag.startsWith(this.tagPrefix)));
  }

  /** @override */
  async decorateRow(row) {
    // Active on the bound actor: an owned item of the entry's type (by id, compendium id or identifier; a rename changes none
    // of them), or a buff slot holding its id or identifier. Names are never compared.
    const rawExternal = this.actor?.system?.attributes?.externalBuffs || {};
    const slotRefs = new Set(Object.values(rawExternal).map(v => String(v ?? '').trim()).filter(Boolean));
    const isBuff = row.type === 'buff';
    const isDebuff = row.type === 'debuff';
    const isAssignedSlot = isBuff && (slotRefs.has(String(row.id)) || Boolean(row.identifier) && slotRefs.has(row.identifier));
    const sys = row.system || {};
    return {
      ...row,
      kinds: classifyBuff(sys),
      isBuff,
      isDebuff,
      isActive: row.isOwned || isAssignedSlot,
      // What the entry does, from the shared describer (these are catalog and world entries, so no owner)
      summary: summaryText(await describeItem(row)),
      severityBadge: isDebuff ? (sys.severity === 'Major' ? 'cog-badge-attack' : 'cog-badge-item') : 'cog-badge-gear'
    };
  }

  /** The strings the search box matches against (the description is HTML; the row shows its plain text). */
  searchText(c) {
    return [c.name, htmlSnippet(c.system?.description), c.summary];
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const allConditions = await this.getUnifiedConditions();

    const counts = {
      all: allConditions.length,
      buffs: allConditions.filter(c => c.isBuff).length,
      debuffs: allConditions.filter(c => c.isDebuff).length,
      stat: allConditions.filter(c => inTab(c, 'stat')).length,
      defense: allConditions.filter(c => inTab(c, 'defense')).length
    };

    const filtered = searchRows(allConditions, this.searchQuery, (c) => this.searchText(c)).filter(c => {
      if (this.activeTab === 'buffs' && !c.isBuff) return false;
      if (this.activeTab === 'debuffs' && !c.isDebuff) return false;
      return !((this.activeTab === 'stat' || this.activeTab === 'defense') && !inTab(c, this.activeTab));
    });

    // The description is HTML; the row shows its plain text on one line
    const conditions = filtered.map(c => ({ ...c, descriptionText: htmlSnippet(c.system?.description) }));
    this.sortRows(conditions, context);
    await this.attachDefinitions(conditions);

    return Object.assign(context, {
      conditions,
      counts,
      /** Pick mode (a Workbench part or "Start from" asked for one): the row's button reads as picking, not applying. */
      pickMode: Boolean(this.onPick),
      activeTab: this.activeTab,
      targetSlot: this.targetSlot
    });
  }

  /** @override The kinds the active tab holds: Buffs and Debuffs one each, any other tab both. */
  newItemKinds() {
    if (this.activeTab === 'buffs') return ['buff'];
    if (this.activeTab === 'debuffs') return ['debuff'];
    return this.libraryKinds();
  }

  /** @override A debuff's definition is found in the `debuffs` catalog (its pack is the buffs one). */
  definitionSource(row) {
    if (row.type !== 'debuff' || row.isWorld) return super.definitionSource(row);
    return resolveFullItemData(row, 'debuffs', { category: 'buffs' });
  }

  /** @override A pick applies the condition to the actor, or hands it to `onPick`. */
  pickRow(row) {
    return this.applyConditionToActor(row);
  }

  /**
   * Apply selected condition to the actor.
   * @param {object} itemData
   */
  async applyConditionToActor(itemData) {
    if (!this.actor && !this.onPick) {
      globalThis.ui?.notifications?.warn('No character sheet open to apply this condition.');
      return;
    }

    // Pick mode: the document goes to the caller; no buff slots, no actor.
    if (this.onPick) {
      await this.#embed(itemData);
      return;
    }

    if (itemData.type === 'buff') {
      // If targeting a specific external buff slot
      const buffId = itemData.id || itemData._id || itemData.name;
      if (this.targetSlot) {
        await this.actor.update({ [`system.attributes.externalBuffs.${this.targetSlot}`]: buffId });
        globalThis.ui?.notifications?.info(`Assigned "${itemData.name}" to slot ${this.targetSlot} on ${this.actor.name}.`);
        if (typeof this.close === 'function') this.close();
        return;
      }

      // Check for an empty external buff slot first
      const rawExternal = this.actor.system?.attributes?.externalBuffs || {};
      let emptySlot = null;
      for (const slot of ['buff1', 'buff2', 'buff3']) {
        if (!rawExternal[slot]) {
          emptySlot = slot;
          break;
        }
      }

      if (emptySlot) {
        await this.actor.update({ [`system.attributes.externalBuffs.${emptySlot}`]: buffId });
        globalThis.ui?.notifications?.info(`Activated "${itemData.name}" in external buff slot on ${this.actor.name}.`);
      } else {
        // Embed item on actor inventory
        await this.#embed(itemData, `Added "${itemData.name}" to ${this.actor.name} buffs.`);
        return;
      }
    } else if (itemData.type === 'debuff') {
      await this.#embed(itemData, `Inflicted "${itemData.name}" condition on ${this.actor.name}.`);
      return;
    }

    if (typeof this.render === 'function') this.render();
  }

  /** Embed the condition on the actor: the full source document with its compendium link, then render. */
  #embed(row, message = undefined) {
    // A debuff is found in the `debuffs` catalog but packed with the buffs.
    // 10.74: a Debuff added to an actor lands through `applyCondition` (the immunity question, the repeat rule).
    const land = row.type === 'debuff' && !this.onPick
      ? (payload) => this.actor.applyCondition(payload, { keepSourceData: true })
      : undefined;
    return this.addRowToActor(row, {
      land,
      mutate: (payload) => ({ ...payload, type: row.type }),
      message,
      collection: row.type === 'debuff' ? 'debuffs' : 'buffs',
      category: 'buffs'
    });
  }

  static async #onSetTab(event, target) {
    this.activeTab = target.dataset.tab || 'all';
    await this.render();
  }

  static async #onApplyCondition(event, target) {
    const condId = target.dataset.id;
    const condType = target.dataset.type;
    if (!condId) return;
    const match = await this.rowById(condId, condType);
    if (match) {
      await this.applyConditionToActor(match);
    }
  }
}
