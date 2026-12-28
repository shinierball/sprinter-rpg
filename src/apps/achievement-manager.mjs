/**
 * Sprinter RPG — Achievement Manager & Trophy Room Application
 * Centralized interface for browsing canonical achievements, inspecting party trophies,
 * and awarding achievements to Crawlers with official Dungeon AI announcements.
 */
import { COGToolApp } from './tool-app.mjs';
import { CatalogBrowserMixin } from './catalog-browser.mjs';
import { catalogEntries } from '../content/catalog-lookup.mjs';
import { searchRows } from '../content/unified-catalog.mjs';
import { COG_ACHIEVEMENT_TIERS } from '../data/rules/achievement-tiers.mjs';
import { SYSTEM_PATH } from '../constants.mjs';
import { awardAchievement } from '../documents/actor/achievement-award.mjs';
import { refuseGmOnlyItem } from '../documents/actor/gm-only-items.mjs';
import { launcher } from '../data/launchers.mjs';
import { COGPrizeWriterApp } from './prize-writer-app.mjs';
import { prizeWriterAvailable } from '../utils/item-from-words/prize-writer-access.mjs';
import { prizeWriterText } from './prize-writer-text.mjs';

const LAUNCHER = launcher('achievement-library');

const TPL = `${SYSTEM_PATH}/templates/apps/achievement-manager`;
const PARTIALS = `${SYSTEM_PATH}/templates/apps/partials`;

/** A library card as the creation data the Workbench starts a draft from. */
const pickData = (row) => ({ type: 'achievement', name: row.name, img: row.img, system: structuredClone(row.system ?? {}) });

/** The Tier sort column: bronze first through special, by the order of the tiers table; an unknown tier last. */
const tierIndex = (row) => {
  const at = Object.keys(COG_ACHIEVEMENT_TIERS).indexOf(String(row.system?.tier || 'bronze').toLowerCase());
  return at < 0 ? Number.MAX_SAFE_INTEGER : at;
};

export class COGAchievementManagerApp extends CatalogBrowserMixin(COGToolApp) {
  static CATALOG = {
    kind: 'achievement',
    collection: 'achievements',
    library: 'achievements',
    search: { input: '.cog-achievement-search', clear: '.cog-achievement-search-clear', parts: ['body'] },
    sortColumns: [{ id: 'tier', labelKey: 'COG.Library.Sort.tier', firstDirection: 'asc', compare: (a, b) => tierIndex(a) - tierIndex(b) }]
  };

  static LAUNCHER = LAUNCHER;
  static DEFAULT_OPTIONS = {
    id: 'cog-achievement-manager',
    classes: ['cog-sheet-window', 'cog-achievement-manager-window'],
    position: { width: 860, height: 780 },
    window: { title: LAUNCHER.titleKey, icon: LAUNCHER.icon, resizable: true },
    actions: {
      setCrawler: COGAchievementManagerApp.#onSetCrawler,
      setTier: COGAchievementManagerApp.#onSetTier,
      awardAchievement: COGAchievementManagerApp.#onAward,
      announceAchievement: COGAchievementManagerApp.#onAnnounce,
      deleteAchievement: COGAchievementManagerApp.#onDelete,
      writeWithClaude: COGAchievementManagerApp.#onWriteWithClaude
    }
  };

  static TABS = {
    primary: {
      initial: 'library',
      tabs: [
        { id: 'library', label: 'Achievement Library', icon: 'fa-solid fa-book-bookmark' },
        { id: 'party', label: 'Party Trophy Room', icon: 'fa-solid fa-users' }
      ]
    }
  };

  static TAB_NAV = { group: 'primary', cssClass: 'cog-manager-nav cog-bg-surface-muted', itemClass: 'cog-nav-tab' };

  /** Each tab draws its own controls and body, so a tab change re-renders the window. */
  static TABS_RERENDER = true;

  // The search box lives in `controls`; typing re-renders only `body`, so the input keeps focus and caret.
  static PARTS = {
    header: { template: `${TPL}/header.hbs` },
    tabs: { template: `${SYSTEM_PATH}/templates/shared/tab-nav.hbs` },
    // The search, tier select and New button (the Library tab).
    controls: { template: `${TPL}/controls.hbs`, templates: [`${PARTIALS}/library-new.hbs`] },
    body: { template: `${TPL}/body.hbs`, scrollable: [''], templates: [`${PARTIALS}/library-sort-strip.hbs`, `${PARTIALS}/library-sort-button.hbs`, `${PARTIALS}/library-pick.hbs`] }
  };

  constructor(options = {}) {
    super(options);
    // The award target is always a deliberate pick: no crawler is pre-selected, whoever opened the manager.
    this.actor = null;
    if (options.activeTab) this.tabGroups.primary = options.activeTab;
    this.selectedTier = options.selectedTier || 'all';
    this.searchQuery = '';
    /** Pick mode (the Workbench's "Start from one like it"): `onPick(data, row)` receives a library card's data, and nothing is awarded. */
    this.onPick = typeof options.onPick === 'function' ? options.onPick : null;
    /** The id of an example set whose achievements are listed before the rest; '' lists in the library's own order. */
    this.listFirstSet = options.listFirstSet || '';
  }

  /** @override A world achievement opens its own sheet from the definition; a catalog row is its own source (it carries its whole `system`). */
  definitionSource(row) {
    return (row.isWorld && globalThis.game?.items?.get(row.id)) || row;
  }

  /** @override A pick hands the card's creation data to `onPick`; nothing is awarded. */
  pickRow(row) {
    return this.onPick(pickData(row), row);
  }

  /**
   * Retrieve all party crawlers available in the current world.
   * @returns {Array<COGActor>}
   */
  getPartyCrawlers() {
    if (typeof game === 'undefined' || !game.actors) return [];
    return game.actors.filter(a => a.type === 'crawler');
  }

  /**
   * Application context preparation
   * @override
   */
  async _prepareContext(options = {}) {
    const context = await super._prepareContext(options);
    context.isGM = Boolean(globalThis.game?.user?.isGM);
    context.pickMode = Boolean(this.onPick);

    const crawlers = this.getPartyCrawlers();
    const currentActor = this.actor;

    const allLibrary = await this.catalogRows();

    // Prepare tier options for dropdown
    const tierOptions = [
      { id: 'all', label: 'All Tiers', selected: this.selectedTier === 'all' }
    ];
    for (const [key, tier] of Object.entries(COG_ACHIEVEMENT_TIERS)) {
      tierOptions.push({
        id: key,
        label: tier.label,
        selected: this.selectedTier === key
      });
    }

    // Filter library achievements
    const query = this.searchQuery.toLowerCase().trim();
    const inTier = (ach) => this.selectedTier === 'all' || (ach.system?.tier || 'bronze').toLowerCase() === this.selectedTier;
    const withTier = (ach) => {
      const tierKey = (ach.system?.tier || 'bronze').toLowerCase();
      const tierConfig = COG_ACHIEVEMENT_TIERS[tierKey] || COG_ACHIEVEMENT_TIERS.special;
      return {
        ...ach,
        tierConfig
      };
    };
    // The mixin's rows (with `key` for the Award button), search, definitions and sort headers.
    const rows = allLibrary.map((row) => ({ ...row, key: row.id }));
    const filteredLibrary = searchRows(rows, query, (ach) => [ach.name, ach.system?.quote, ach.system?.reward, ach.system?.description]).filter(inTier).map(withTier);
    this.sortRows(filteredLibrary, context);
    await this.attachDefinitions(filteredLibrary);

    // Party achievements: collect from all crawlers
    const partyData = crawlers.map(c => {
      const achievements = (c.items || []).filter(i => i.type === 'achievement').map(i => {
        const t = (i.system?.tier || 'bronze').toLowerCase();
        const tierConfig = COG_ACHIEVEMENT_TIERS[t] || COG_ACHIEVEMENT_TIERS.special;
        return {
          id: i.id,
          name: i.name,
          img: i.img || 'icons/svg/upgrade.svg',
          system: i.system,
          tierConfig
        };
      });

      const tierCounts = {};
      for (const k of Object.keys(COG_ACHIEVEMENT_TIERS)) tierCounts[k] = 0;
      let totalFavor = 0;
      for (const a of achievements) {
        const t = (a.system?.tier || 'bronze').toLowerCase();
        if (tierCounts[t] !== undefined) tierCounts[t]++;
        totalFavor += Number(a.system?.favor) || 0;
      }

      return {
        actorId: c.id,
        actorName: c.name,
        actorImg: c.img || 'icons/svg/mystery-man.svg',
        floor: c.system?.details?.floor || 'Floor 1',
        achievements,
        count: achievements.length,
        tierCounts,
        totalFavor,
        isCurrent: currentActor ? c.id === currentActor.id : false
      };
    });

    context.crawlers = crawlers;
    context.currentActor = currentActor;
    context.activeTab = this.tabGroups.primary;
    context.selectedTier = this.selectedTier;
    context.tierOptions = tierOptions;
    context.tiers = COG_ACHIEVEMENT_TIERS;
    context.libraryAchievements = filteredLibrary;
    context.partyData = partyData;
    context.totalLibraryCount = allLibrary.length;
    this._badgeTabs(context.tabs, { library: context.totalLibraryCount, party: `${crawlers.length} Crawlers` });
    context.showLibraryHint = catalogEntries('achievements').length === 0;
    context.prizeWriter = !this.onPick && prizeWriterAvailable() ? { label: prizeWriterText('Button'), hint: prizeWriterText('ButtonHint') } : null;

    return context;
  }

  /**
   * Award an achievement to a target crawler actor.
   * @param {string} actorId
   * @param {object} achData
   */
  async grantAchievement(actorId, achData) {
    const actor = (typeof game !== 'undefined' && game.actors) ? game.actors.get(actorId) : null;
    if (!actor) {
      ui.notifications?.warn('Target crawler actor not found.');
      return null;
    }

    const result = await awardAchievement(actor, {
      name: achData.name,
      img: achData.img,
      system: {
        quote: achData.system?.quote,
        reward: achData.system?.reward,
        rewardContents: achData.system?.rewardContents,
        tier: achData.system?.tier,
        favor: achData.system?.favor,
        xp: achData.system?.xp,
        description: achData.system?.description,
        rewardBoxes: achData.system?.rewardBoxes,
        identifier: achData.system?.identifier,
        category: achData.system?.category
      }
    });
    if (!result || result.declined) return null;
    const createdItem = result.item;

    ui.notifications?.info(`Achievement "${achData.name}" awarded to ${actor.name}!`);
    this.render();
    return createdItem;
  }

  static async #onSetCrawler(event, target) {
    const found = (typeof game !== 'undefined' && game.actors) ? game.actors.get(target.value) : null;
    this.actor = found ?? null;
    await this.render();
  }

  static async #onSetTier(event, target) {
    this.selectedTier = target.value;
    await this.render();
  }

  /** Grant Achievement to Selected Crawler */
  static async #onAward(event, target) {
    const achId = target.dataset.achId;
    const targetAch = await this.rowById(achId);
    if (!targetAch) return;

    if (this.onPick) {
      await this.onPick(pickData(targetAch), targetAch);
      return;
    }

    const actorId = this.element.querySelector('[name="targetCrawler"]')?.value || this.actor?.id;
    if (!actorId) {
      ui.notifications?.warn('Please select a Crawler to award this achievement to.');
      return;
    }

    await this.grantAchievement(actorId, targetAch);
  }

  /** Announce achievement from Party tab */
  static async #onAnnounce(event, target) {
    const { actorId, itemId } = target.dataset;
    const actor = (typeof game !== 'undefined' && game.actors) ? game.actors.get(actorId) : null;
    if (actor && typeof actor.announceAchievement === 'function') {
      await actor.announceAchievement(itemId);
    }
  }

  /** The Library tab's "Write with Claude": the Prize Writer window (GM only, behind its live flag). */
  static async #onWriteWithClaude() {
    return COGPrizeWriterApp.open();
  }

  /** Delete achievement from Party tab */
  static async #onDelete(event, target) {
    const { actorId, itemId } = target.dataset;
    const actor = (typeof game !== 'undefined' && game.actors) ? game.actors.get(actorId) : null;
    if (!actor) return;

    const item = actor.items.get(itemId);
    if (!item || refuseGmOnlyItem(item)) return;
    await item.delete();
    await this.render();
  }
}
