/**
 * Sprinter RPG — Dual-Pane Personal Space Stash Manager
 *
 * Interactive application providing side-by-side management of:
 * - Left Pane: Crawler Backpack (unequipped gear, weapons, loot, consumables)
 * - Right Pane: Personal Space Secure Vault (stashed items with capacity meter)
 * - 1-Click transfer buttons (Deposit -> / <- Withdraw)
 * - Deposit All Unequipped Loot bulk action
 * - Dynamic category filtering and real-time search
 */

import { COGToolApp } from './tool-app.mjs';
import { SYSTEM_PATH } from '../constants.mjs';
import { isGmOnlyItem, isBoxTemplate } from '../documents/actor/gm-only-items.mjs';
import { localiseKey } from '../utils/lang-text.mjs';
import { containerOf, contentsOf } from '../utils/gear/containers.mjs';
import { itemKindFilters, itemKindOf, itemCategoryLabel } from '../utils/gear/item-category.mjs';
import { setupKindLabel } from '../data/item-setup/words.mjs';

const TPL = `${SYSTEM_PATH}/templates/apps/stash-app`;

/** The stash's kind of an item: an attack stays with the weapons, as it always has; any other is the kind it is filed under. */
const stashKindOf = (item) => (item?.type === 'attack' ? 'weapon' : itemKindOf(item));

export class COGStashApp extends COGToolApp {
  static DEFAULT_OPTIONS = {
    id: 'cog-stash-manager',
    classes: ['cog-stash-window'],
    position: { width: 860, height: 640 },
    window: { title: 'COG.WindowTitle.StashManager', icon: 'fa-solid fa-vault', resizable: true },
    actions: {
      deposit: COGStashApp.#onDeposit,
      withdraw: COGStashApp.#onWithdraw,
      depositAll: COGStashApp.#onDepositAll,
      setCategory: COGStashApp.#onSetCategory,
      setSearchCrawler: COGStashApp.#onSetSearchCrawler,
      setSearchSpace: COGStashApp.#onSetSearchSpace
    }
  };

  // Search boxes live in their own parts so typing re-renders only the lists, never the inputs.
  static PARTS = {
    header: { template: `${TPL}/header.hbs` },
    filters: { template: `${TPL}/filters.hbs` },
    crawlerSearch: { template: `${TPL}/crawler-search.hbs` },
    spaceSearch: { template: `${TPL}/space-search.hbs` },
    crawlerList: { template: `${TPL}/crawler-list.hbs`, scrollable: [''] },
    spaceList: { template: `${TPL}/space-list.hbs`, scrollable: [''] }
  };

  constructor(options = {}) {
    super(options);
    this.crawler = options.crawler || options.actor || null;
    this.space = options.space || options.personalSpace || (this.crawler?.getPersonalSpace?.() ?? null);
    this.searchCrawler = '';
    this.searchSpace = '';
    this.selectedCategory = 'all'; // 'all' | 'gear' | 'weapon' | 'loot'
  }

  /** A window serves a request only when both it and the request are plain. */
  retarget(options = {}) {
    return this.retargetPlain(options);
  }

  async _prepareContext(options = {}) {
    const context = await super._prepareContext(options);
    if (!this.crawler && this.options?.crawler) this.crawler = this.options.crawler;
    if (!this.space && this.crawler?.getPersonalSpace) this.space = this.crawler.getPersonalSpace();

    context.crawler = this.crawler;
    context.space = this.space;

    // Crawler unequipped items
    const crawlerItems = this.crawler?.items
      ? (Array.from(this.crawler.items ?? []))
      : [];

    const storableTypes = ['gear', 'loot', 'attack'];
    // A carried table or studio deposits into the space too: it is installed there, not stashed
    let crawlerBackpack = crawlerItems.filter(item => {
      if (!storableTypes.includes(item.type) && item.type !== 'space_upgrade') return false;
      if (item.system?.equipped) return false;
      // Box templates are never stashed (held boxes are not items); achievements are the GM's, so a player's stash never offers them.
      if (isBoxTemplate(item)) return false;
      if (!globalThis.game?.user?.isGM && isGmOnlyItem(item)) return false;
      return true;
    });

    // Space vault items
    const spaceItems = this.space?.items
      ? (Array.from(this.space.items ?? []))
      : [];

    let spaceVault = spaceItems.filter(item => storableTypes.includes(item.type) && !isBoxTemplate(item));

    // Containers (12.36, D6): the lists show roots only; what a container holds moves with it, counted in its chip
    crawlerBackpack = crawlerBackpack.filter(item => !containerOf(item));
    spaceVault = spaceVault.filter(item => !containerOf(item));
    context.heldCounts = Object.fromEntries([...crawlerBackpack, ...spaceVault].map(item => [item.id, contentsOf(item, { deep: true }).length]).filter(([, n]) => n > 0));

    // Whether a space upgrade is held, read before the search so a search does not hide its choice
    const holdsSpaceUpgrade = [...crawlerBackpack, ...spaceVault].some((i) => i.type === 'space_upgrade');

    // Filter by search
    if (this.searchCrawler) {
      const q = this.searchCrawler.toLowerCase().trim();
      crawlerBackpack = crawlerBackpack.filter(i => (i.name || '').toLowerCase().includes(q));
    }
    if (this.searchSpace) {
      const q = this.searchSpace.toLowerCase().trim();
      spaceVault = spaceVault.filter(i => (i.name || '').toLowerCase().includes(q));
    }

    // The "Show:" select: the kind filters of the item categories, plus Space upgrade
    const categories = [{ id: 'all', label: localiseKey('COG.ItemCategory.StashAll') }];
    for (const { id, categories: ids } of itemKindFilters()) {
      categories.push({ id, label: ids.length === 1 ? itemCategoryLabel(ids[0]) : setupKindLabel(id) });
    }
    if (holdsSpaceUpgrade) {
      categories.push({ id: 'space_upgrade', label: setupKindLabel('space_upgrade') });
    }
    // A selected choice that is no longer listed falls back to All.
    if (!categories.some((c) => c.id === this.selectedCategory)) this.selectedCategory = 'all';
    if (this.selectedCategory !== 'all') {
      crawlerBackpack = crawlerBackpack.filter(i => stashKindOf(i) === this.selectedCategory);
      spaceVault = spaceVault.filter(i => stashKindOf(i) === this.selectedCategory);
    }

    context.crawlerItems = crawlerBackpack;
    context.spaceItems = spaceVault;

    // Capacity calculations
    const maxCap = Number(this.space?.system?.effectiveStashCapacity ?? this.space?.system?.stashCapacity) || 100;
    const currentCount = spaceItems.filter(item => item.type !== 'space_upgrade').length;
    const isFull = currentCount >= maxCap;
    const capPct = Math.min(100, Math.round((currentCount / maxCap) * 100));

    context.stashCapacity = {
      current: currentCount,
      max: maxCap,
      isFull,
      pct: capPct,
      color: isFull ? 'var(--cog-danger)' : (capPct > 80 ? 'var(--cog-warning)' : 'var(--cog-success)')
    };

    context.selectedCategory = this.selectedCategory;
    context.categories = categories
      .map(c => ({ id: c.id, label: c.label, active: c.id === this.selectedCategory }));
    context.searchCrawler = this.searchCrawler;
    context.searchSpace = this.searchSpace;

    return context;
  }

  static async #onDeposit(event, target) {
    const itemId = target.dataset.itemId;
    if (!itemId || !this.crawler) return;
    await this.crawler.depositToPersonalSpace(itemId, 1, { space: this.space });
    await this.render();
  }

  static async #onWithdraw(event, target) {
    const itemId = target.dataset.itemId;
    if (!itemId || !this.crawler) return;
    await this.crawler.withdrawFromPersonalSpace(itemId, 1, { space: this.space });
    await this.render();
  }

  /** Deposit All Unequipped Loot. */
  static async #onDepositAll() {
    if (!this.crawler) return;
    const crawlerItems = this.crawler.items
      ? (Array.from(this.crawler.items ?? []))
      : [];
    const lootItems = crawlerItems.filter(i => i.type === 'loot' && !isBoxTemplate(i) && (globalThis.game?.user?.isGM || !isGmOnlyItem(i)) && !containerOf(i));
    for (const loot of lootItems) {
      const success = await this.crawler.depositToPersonalSpace(loot.id, 1, { space: this.space });
      if (!success) break;
    }
    await this.render();
  }

  /** The select gives its chosen `value`; a pill (the flag-off path) gives `data-category`. */
  static async #onSetCategory(event, target) {
    this.selectedCategory = target.value || 'all';
    await this.render();
  }

  static async #onSetSearchCrawler(event, target) {
    this.searchCrawler = target.value;
    await this.render({ parts: ['crawlerList'] });
  }

  static async #onSetSearchSpace(event, target) {
    this.searchSpace = target.value;
    await this.render({ parts: ['spaceList'] });
  }
}
