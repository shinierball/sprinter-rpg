/**
 * Sprinter RPG character sheet (crawlers, NPCs and mobs; pets, vehicles and mercenaries subclass it).
 *
 * ApplicationV2 sheet on the shared base. One PART per tab;
 * context builders live in `./crawler/context-*.mjs`, action tables in `./crawler/actions-*.mjs`,
 * drop handling in `./crawler/drop.mjs`.
 */
import { prepareKeptBuffs } from './crawler/context-kept-buffs.mjs';
import { zeroHealthBadge } from '../documents/actor/zero-health-state.mjs';
import { COGActorSheetV2 } from './base/actor-sheet-v2.mjs';
import { COGSkillManager } from '../apps/skill-manager.mjs';
import { COGSpellManager } from '../apps/spell-manager.mjs';
import { COGItemManager } from '../apps/item-manager.mjs';
import { COGBuffDebuffManager } from '../apps/buff-manager.mjs';
import { COGAchievementManagerApp } from '../apps/achievement-manager.mjs';
import { COGGrindApp } from '../apps/grind-app.mjs';
import { SYSTEM_PATH } from '../constants.mjs';
import { setPath } from '../utils/set-path.mjs';
import { ensureCompendiumId } from '../utils/compendium/link-flags.mjs';
import { prepareItemLists, prepareItemSummaries, prepareGrantedSummaries } from './crawler/context-items.mjs';
import { prepareCoreContext, MOB_AUTO_FIELDS } from './crawler/context-core.mjs';
import { prepareSkillsAndSpells } from './crawler/context-skills.mjs';
import { prepareInventory } from './crawler/context-inventory.mjs';
import { wornSetChips } from './crawler/context-gear-sets.mjs';
import { prepareSheetTables } from './crawler/context-tables.mjs';
import { prepareCombat } from './crawler/context-combat.mjs';
import { prepareHotlist, prepareExternalBuffs } from './crawler/context-slots.mjs';
import { PageZeroHostMixin } from './page-zero/page-zero-host.mjs';
import { preparePageZero, PAGE_ZERO_PART_ID } from './page-zero/context.mjs';
import { reactionsBlock } from './page-zero/gm-blocks.mjs';
import { prepareAchievements } from './crawler/context-achievements.mjs';
import { prepareStory } from './crawler/context-story.mjs';
import { coreActions, GM_ONLY_LIMB_FIELDS } from './crawler/actions-core.mjs';
import { combatActions } from './crawler/actions-combat.mjs';
import { pageZeroActions } from './page-zero/actions.mjs';
import { itemActions } from './crawler/actions-items.mjs';
import { tableActions, bindColumnMenuDismiss, unbindColumnMenuDismiss } from './crawler/actions-tables.mjs';
import { lootBoxActions, lootBoxDragData, dropLootBoxEntry, dropBoxTemplate, isLootBoxDragData } from './crawler/actions-loot-boxes.mjs';
import { transformationActions } from './crawler/actions-transformation.mjs';
import { slotActions } from './crawler/actions-slots.mjs';
import { grindActions } from './crawler/actions-grind.mjs';
import { merchantActions } from './crawler/actions-merchant.mjs';
import { storyActions } from './crawler/actions-story.mjs';
import { tagActions, addActorTag } from './crawler/actions-tags.mjs';
import { DEITY_ACTIONS } from './crawler/actions-deity.mjs';
import { PATRON_ACTIONS } from './crawler/actions-patron.mjs';
import { PATRON_ENDINGS_ACTIONS } from './crawler/actions-patron-endings.mjs';
import { PATRON_AUDITION_ACTIONS } from './crawler/actions-patron-audition.mjs';
import { PATRON_GIG_ACTIONS } from './crawler/actions-patron-gig.mjs';
import { PATRON_MENTOR_ACTIONS } from './crawler/actions-patron-mentor.mjs';
import { buildDeityRows } from './crawler/context-deities.mjs';
import { buildPatronRows } from './crawler/context-patrons.mjs';
import { achievementActions, applyAchievementFilter } from './crawler/actions-achievements.mjs';
import { dropItem, dropActor, isOwnedBy } from './crawler/drop.mjs';
import { isBoxTemplate } from '../documents/actor/gm-only-items.mjs';
import { completeItemTransfer, refuseGmOnlyDrop } from './base/item-transfer.mjs';
import { MOB_TIER_PREFIX } from '../utils/tag/tag-mechanics.mjs';
import { MOB_BOSS_TAG } from '../data/tag-vocabulary.mjs';
import { isInventoryItem, isRaceOrClass } from '../utils/document-types.mjs';
import { escapeAttr } from '../utils/escape-attr.mjs';
import { REST_HOURS, LONG_REST_HOURS } from '../data/rules/rest-rules.mjs';

const PARTS_PATH = `${SYSTEM_PATH}/templates/actors/parts`;

/**
 * A mob's boss tier lives in its `mob.tier.<id>` tag (`mob.boss` is derived from the registry, never
 * stored). The page 1 select is named `bossTier` and is translated here; `none` (or empty) clears the tier tag.
 * @param {string[]|undefined} currentTags
 * @param {*} rawTier
 * @returns {string[]}
 */
export function bossTierTags(currentTags, rawTier) {
  let tier = rawTier ?? '';
  if (Array.isArray(tier)) tier = tier[0] ?? '';
  tier = String(tier).trim();
  const tags = (Array.isArray(currentTags) ? currentTags : [])
    .filter(t => typeof t === 'string' && !t.startsWith(MOB_TIER_PREFIX) && t !== MOB_BOSS_TAG);
  if (tier && tier !== 'none') tags.push(`${MOB_TIER_PREFIX}${tier}`);
  return tags;
}

/** Rest lengths offered by the page 1 rest buttons (`data-rest-type`). */
const REST_LABELS = {
  '1hour': '1-Hour Non-Combat Rest',
  'short': '2-Hour Short Rest',
  'long': '8-Hour Safe Room Long Rest',
  'fullDay': '30-Hour Full Day Rest'
};
/** A checkbox's state: the live `checked` property, or the static attribute where the DOM has no property. */
const isChecked = (el) => (typeof el?.checked === 'boolean' ? el.checked : Boolean(el?.hasAttribute?.('checked')));
const REST_DESCRIPTIONS = {
  '1hour': 'Recovers 1 Health Bar slot and 5 Mana.',
  'short': 'Recovers 5 Health Bar slots and half Mana regeneration (round down). Clears short rest conditions.',
  'long': 'Fully restores all 10 Health Bars, refills all Mana, and clears all stacked Fatigued debuffs.',
  'fullDay': 'Complete 30-hour biological rest. Fully restores Health and Mana, clears fatigue, and recovers from all Injuries.'
};

/** The header control that exports a crawler to the fillable PDF; only a crawler's sheet lists it. */
const SAVE_PDF_CONTROL = Object.freeze({ icon: 'fa-solid fa-file-pdf', label: 'COG.WindowTitle.SavePdf', action: 'exportPdf' });

export class COGCrawlerSheet extends PageZeroHostMixin(COGActorSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ['actor', 'crawler'],
    position: { width: 860, height: 900 },
    actions: {
      ...coreActions,
      ...combatActions,
      ...pageZeroActions,
      ...itemActions,
      ...tableActions,
      ...lootBoxActions,
      ...transformationActions,
      ...slotActions,
      ...grindActions,
      ...merchantActions,
      ...storyActions,
      ...achievementActions,
      ...tagActions,
      ...DEITY_ACTIONS,
      ...PATRON_ENDINGS_ACTIONS,
      ...PATRON_ACTIONS,
      ...PATRON_AUDITION_ACTIONS,
      ...PATRON_GIG_ACTIONS,
      ...PATRON_MENTOR_ACTIONS
    }
  };

  static TABS = {
    primary: {
      initial: 'core',
      tabs: [
        { id: 'core', label: '1: Core & Combat', icon: 'fa-solid fa-address-card', cssClass: 'core' },
        { id: 'inventory', label: '2: Equipment & Inventory', icon: 'fa-solid fa-shield-halved', cssClass: 'inventory' },
        { id: 'skills', label: '3: Skills & Spells', icon: 'fa-solid fa-bolt', cssClass: 'skills' },
        { id: 'conditions', label: '4: Conditions & Effects', icon: 'fa-solid fa-shield-virus', cssClass: 'conditions' },
        { id: 'story', label: '5: Story & Sponsors', icon: 'fa-solid fa-book-open', cssClass: 'story' },
        { id: 'achievements', label: '6: Achievements', icon: 'fa-solid fa-trophy', cssClass: 'achievements' }
      ]
    }
  };

  static PARTS = {
    tabs: { template: `${SYSTEM_PATH}/templates/shared/tab-nav.hbs` },
    core: {
      template: `${PARTS_PATH}/page1-core.hbs`,
      templates: [
        `${PARTS_PATH}/identity-pet.hbs`,
        `${PARTS_PATH}/identity-mercenary.hbs`,
        `${PARTS_PATH}/hotlist.hbs`,
        `${PARTS_PATH}/sex-select.hbs`,
        `${PARTS_PATH}/tables/quick-spells-table.hbs`,
        `${PARTS_PATH}/tables/column-menu.hbs`,
        `${PARTS_PATH}/tables/definition-row.hbs`,
        `${SYSTEM_PATH}/templates/shared/item-definition.hbs`
      ],
      scrollable: ['']
    },
    inventory: {
      template: `${PARTS_PATH}/page4-inventory.hbs`,
      templates: [`${PARTS_PATH}/merchant-panel.hbs`, `${PARTS_PATH}/tables/inventory-table.hbs`, `${PARTS_PATH}/tables/inventory-row.hbs`, `${PARTS_PATH}/tables/item-history-table.hbs`, `${PARTS_PATH}/tables/column-menu.hbs`, `${PARTS_PATH}/tables/definition-row.hbs`, `${SYSTEM_PATH}/templates/shared/item-definition.hbs`],
      scrollable: ['']
    },
    skills: {
      template: `${PARTS_PATH}/page3-skills.hbs`,
      templates: [`${PARTS_PATH}/spells.hbs`, `${PARTS_PATH}/tables/skills-table.hbs`, `${PARTS_PATH}/tables/spells-table.hbs`, `${PARTS_PATH}/tables/column-menu.hbs`, `${PARTS_PATH}/tables/definition-row.hbs`, `${SYSTEM_PATH}/templates/shared/item-definition.hbs`],
      scrollable: ['']
    },
    conditions: { template: `${PARTS_PATH}/conditions.hbs`, scrollable: [''] },
    story: { template: `${PARTS_PATH}/story-extras.hbs`, templates: [`${PARTS_PATH}/companions.hbs`, `${PARTS_PATH}/vehicle-role-select.hbs`, `${SYSTEM_PATH}/templates/actors/vehicle/drive-controls.hbs`], scrollable: [''] },
    achievements: { template: `${PARTS_PATH}/achievements.hbs`, scrollable: [''] }
  };

  /** Gear-granted skills and spells from the last context build, by synthetic id (roll actions read these). */
  _grantedSkills = new Map();
  _grantedSpells = new Map();
  /** The table whose Columns menu is open, or null. */
  _columnMenu = null;
  /** The ids of the rows whose definition is open; kept only while the sheet lives. */
  _openDefinitions = new Set();
  /** The ids of the containers shown open in the inventory (12.36); kept only while the sheet lives. */
  _openContainers = new Set();

  /* -------------------------------------------- */
  /*  Context                                     */
  /* -------------------------------------------- */

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const actor = this.actor;

    prepareCoreContext(context, actor);
    context.zeroHealth = zeroHealthBadge(actor);
    prepareItemLists(context, actor);
    buildDeityRows(context, actor);
    buildPatronRows(context, actor);
    await prepareItemSummaries(context, actor);
    const { grantedSkills, grantedSpells } = prepareSkillsAndSpells(context, actor);
    this._grantedSkills = grantedSkills;
    this._grantedSpells = grantedSpells;
    await prepareGrantedSummaries([...grantedSkills.values(), ...grantedSpells.values()], actor);
    prepareInventory(context, actor, this._inventorySort, this._inventoryTab, this._openContainers);
    context.wornSets = await wornSetChips(actor);
    await prepareSheetTables(context, this);
    prepareCombat(context, actor, { showStowedAttacks: this._showStowedAttacks, showImprovisedAttacks: this._showImprovisedAttacks });
    prepareHotlist(context, actor);
    if (context.tabs?.[PAGE_ZERO_PART_ID]) preparePageZero(context, actor, this);
    await prepareExternalBuffs(context, actor);
    prepareAchievements(context, actor, this._achievementFilter);
    prepareStory(context, actor);
    context.reactionsReadout = reactionsBlock(actor)?.reactions ?? null;
    prepareKeptBuffs(context, actor);
    return context;
  }

  /* -------------------------------------------- */
  /*  Page 0                                      */
  /* -------------------------------------------- */

  /* -------------------------------------------- */
  /*  Rendering                                   */
  /* -------------------------------------------- */

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    bindColumnMenuDismiss(this);
    this.element.querySelector?.('.cog-actor-tags-section [data-tag-entry] input')?.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      if (this.isEditable) addActorTag(this, event.currentTarget ?? event.target);
    });
    if (this._achievementFilter) {
      applyAchievementFilter(this.element.querySelector('section.tab[data-tab="achievements"]'), this._achievementFilter);
    }
    if (this._scrollToAttacks) {
      this._scrollToAttacks = false;
      this._scrollToAttacksSection();
    }
  }

  /** @override */
  async _onClose(options) {
    unbindColumnMenuDismiss(this);
    return super._onClose?.(options);
  }

  /** Show page 1 and scroll its attacks section to the top of the tab. */
  _scrollToAttacksSection() {
    this.changeTab('core', 'primary');
    const page = this.element?.querySelector?.('section.tab[data-tab="core"]');
    const target = page?.querySelector('[data-section="attacks"]');
    if (!target) return;
    if (typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'start' });
    else if (typeof target.offsetTop === 'number') page.scrollTop = target.offsetTop;
  }

  /* -------------------------------------------- */
  /*  Form submission                             */
  /* -------------------------------------------- */

  /**
   * Limbs are GM-only: a player's submission never carries them.
   * @override
   */
  _processFormData(event, form, formData) {
    const data = super._processFormData(event, form, formData);
    const limbs = data.system?.attributes?.limbs;
    if (limbs && !game.user?.isGM) {
      for (const path of GM_ONLY_LIMB_FIELDS) delete limbs[path.split('.').pop()];
    }
    if (this.actor.type === 'mob') this.#blankMobAutoValues(data);
    if ('bossTier' in data) {
      const tier = data.bossTier;
      delete data.bossTier;
      if (this.actor.type === 'mob') {
        data.system ??= {};
        data.system.tags = bossTierTags(this.actor.system?.tags, tier);
      }
    }
    return data;
  }

  /**
   * A mob's four automatic inputs are blank until a value is typed: a blank one (or a non-number) is submitted as its
   * automatic value (null, or 0 for HP per Bar), never as a number.
   */
  #blankMobAutoValues(data) {
    for (const { path, auto } of Object.values(MOB_AUTO_FIELDS)) {
      const keys = path.split('.');
      const value = keys.reduce((node, key) => node?.[key], data);
      if (value === undefined) continue;
      const typed = value !== null && value !== '' && Number.isFinite(Number(value));
      if (!typed) setPath(data, path, auto);
    }
  }

  /* -------------------------------------------- */
  /*  Drag and drop                               */
  /* -------------------------------------------- */

  /** A GM's strip tile drags as a held box (`LootBox` drag data); anything else drags as before. @override */
  async _onDragStart(event) {
    const data = lootBoxDragData(this, event);
    if (!data) return super._onDragStart(event);
    event.dataTransfer.setData('text/plain', JSON.stringify(data));
  }

  /**
   * A held box dragged from a crawler's strip moves here (from another crawler; onto its own crawler it does nothing, and
   * it is never handed on as a document drop); any other drop is handled as before. @override
   */
  async _onDrop(event) {
    const TE = globalThis.foundry?.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
    const data = TE?.getDragEventData?.(event);
    if (!isLootBoxDragData(data)) return super._onDrop(event);
    if (this.actor.isOwner && (await dropLootBoxEntry(this, data))) return this.render();
    return null;
  }

  /** @override */
  async _onDropItem(event, item) {
    if (!this.actor.isOwner || refuseGmOnlyDrop(item, this.actor)) return null;
    // A box template lands as a held box (an entry), and so does a stray box item of this crawler dropped onto its strip
    const own = isOwnedBy(item, this.actor);
    if (isBoxTemplate(item) && (!own || event?.target?.closest?.('[data-loot-box-strip]'))) {
      const boxes = await dropBoxTemplate(this, item, { own });
      if (boxes) {
        if (!own && boxes.length) await completeItemTransfer(item, this.actor);
        return boxes;
      }
    }
    const result = await dropItem(this, event, item);
    // Race / class drops apply the item rather than embedding a copy, so only embedded results transfer.
    if (result && !isRaceOrClass(item)) await completeItemTransfer(item, this.actor);
    return result;
  }

  /**
   * Record the source entry on created items (compendium id from the source `_id`).
   * @override
   */
  async _onDropItemCreate(itemData, event) {
    const list = [itemData].flat().filter(Boolean);
    for (const data of list) {
      ensureCompendiumId(data, data._id);
    }
    return super._onDropItemCreate(list, event);
  }

  /** @override */
  async _onDropActor(event, actor) {
    if (!this.actor.isOwner) return null;
    return dropActor(this, event, actor);
  }

  /**
   * Gear and loot share the inventory table, so they sort as one group.
   * @override
   */
  _isSortSibling(source, other) {
    if (other.id === source.id) return false;
    if (isInventoryItem(source)) return isInventoryItem(other);
    return other.type === source.type;
  }

  /* -------------------------------------------- */
  /*  Helpers used by actions                     */
  /* -------------------------------------------- */

  /** @param {string|null} selectedSkillId */
  _openGrindApp(selectedSkillId = null) {
    COGGrindApp.open({ actor: this.actor, selectedSkillId });
  }

  /**
   * Ask, then rest.
   * @param {'1hour'|'short'|'long'|'fullDay'} restType
   */
  async _onRest(restType = 'long') {
    const label = REST_LABELS[restType] || 'Rest';
    const desc = REST_DESCRIPTIONS[restType] || '';
    const hours = REST_HOURS[restType] ?? LONG_REST_HOURS;
    const answer = await foundry.applications.api.DialogV2.wait({
      window: { title: label },
      content: `<p>Take a <strong>${escapeAttr(label)}</strong>?</p><p class="cog-text-muted" style="font-size: 13px;">${escapeAttr(desc)}</p>`
        + `<div class="form-group"><label><input type="checkbox" name="advanceClock" checked> Let the dungeon clock run (${Number(hours)} ${hours === 1 ? 'hour' : 'hours'} off the Collapse Clock). A party resting together unticks this for all but one crawler.</label></div>`,
      buttons: [
        { action: 'yes', icon: 'fa-solid fa-check', label: 'Rest', default: true, callback: (event, button) => ({ advanceClock: isChecked(button.form?.elements?.advanceClock) }) },
        { action: 'no', icon: 'fa-solid fa-xmark', label: 'Cancel' }
      ],
      rejectClose: false
    });
    if (!answer || typeof answer !== 'object') return;
    await this.actor.rest(restType, { advanceClock: answer.advanceClock });
  }

  /** @param {string} [activeCategory] */
  _openSkillPicker(activeCategory = 'all') {
    COGSkillManager.open({ actor: this.actor, activeCategory });
  }

  _openSpellPicker() {
    COGSpellManager.open({ actor: this.actor });
  }

  /**
   * @param {string} [activeCategory]
   * @param {string} [activeSlot]
   */
  _openItemPicker(activeCategory = 'all', activeSlot = 'all') {
    COGItemManager.open({ actor: this.actor, activeCategory, activeSlot });
  }

  /**
   * @param {string|null} targetSlot
   * @param {string} initialTab
   */
  _openBuffPicker(targetSlot = null, initialTab = 'all') {
    COGBuffDebuffManager.open({ actor: this.actor, targetSlot, activeTab: initialTab });
  }

  _openAchievementPicker() {
    COGAchievementManagerApp.open({ actor: this.actor });
  }

  /** @override Save to PDF is listed for a crawler only: the exporter fills a crawler's character sheet, and the pet, mercenary, mob and NPC sheets inherit this class. */
  _getHeaderControls() {
    const controls = super._getHeaderControls();
    if (this.actor?.type === 'crawler') controls.push({ ...SAVE_PDF_CONTROL });
    return controls;
  }

  /** Export the crawler to the fillable PDF character sheet. */
  async _onExportPdf() {
    try {
      const { saveCrawlerPdf, resolveTemplateSource, notifyNoSheetPdf } = await import('../apps/pdf-exporter.mjs');
      if (!resolveTemplateSource()) {
        notifyNoSheetPdf();
        return;
      }
      ui.notifications?.info(`Exporting ${this.actor.name || 'crawler'} to fillable PDF...`);
      await saveCrawlerPdf(this.actor);
      ui.notifications?.info(`Successfully exported ${this.actor.name || 'crawler'} to character sheet PDF.`);
    } catch (err) {
      console.error('Failed to export crawler sheet to PDF:', err);
      ui.notifications?.error(`Failed to export PDF: ${err.message}`);
    }
  }
}
