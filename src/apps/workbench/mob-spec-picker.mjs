/**
 * src/apps/workbench/mob-spec-picker.mjs
 * "Start from one like it" on the mob bench (10.62 section 10, Question 5128 (b)): a pick window over the mobs a draft may start from.
 * The example mobs come first as the creator specs they are (the `listFirstSet` set before the rest), then the world's mobs, then
 * the catalog's compiled mobs (the system's compendium and Sourcery canon). A pick hands the entry to `onPick`; the Workbench copies
 * it into a new draft and never writes the source. Visibility: a GM sees every listed mob; a player sees the mobs whose pack they
 * can see (`mobPackVisible`, the attack picker's rule: an example set is visible when the pack its compiled mobs live in is) and the
 * world mobs they hold at Limited or better.
 */
import { COGToolApp } from '../tool-app.mjs';
import { CatalogBrowserMixin } from '../catalog-browser.mjs';
import { SYSTEM_PATH } from '../../constants.mjs';
import { searchRows } from '../../content/unified-catalog.mjs';
import { offeredEntries } from '../../utils/content-source.mjs';
import { EXAMPLE_ACTOR_SPECS } from '../../content/specs/examples/index.mjs';
import { mobSpecRows } from '../../data/workbench/mob-specs.mjs';
import { mobPackVisible } from './mob-attack-picker.mjs';
import { localiseKey as t } from '../../utils/lang-text.mjs';

const TPL = `${SYSTEM_PATH}/templates/apps/workbench/mob-spec-picker`;

/** A world mob a player may see: Limited or better. */
const worldMobVisible = (actor) => actor?.testUserPermission?.(globalThis.game?.user, 'LIMITED') === true;

export class COGMobSpecPicker extends CatalogBrowserMixin(COGToolApp) {
  /** `kind` names no `unifiedCatalog` kind: `catalogRows` is this window's own. */
  static CATALOG = {
    kind: 'mobSpec',
    list: 'catalogRows',
    search: { input: '.cog-sm-search', clear: '.cog-sm-search-clear', parts: ['list'] }
  };

  static DEFAULT_OPTIONS = {
    id: 'cog-mob-spec-picker',
    classes: ['cog-sheet-window', 'cog-skill-manager-window'],
    position: { width: 520, height: 560 },
    window: { title: 'COG.Workbench.Mob.Specs.Title', icon: 'fa-solid fa-copy', resizable: true },
    actions: { pickMob: COGMobSpecPicker.#onPickMob }
  };

  // The search box lives in `controls`; typing re-renders only `list`, so the input keeps focus and caret.
  static PARTS = {
    controls: { template: `${TPL}/controls.hbs` },
    list: { template: `${TPL}/list.hbs`, scrollable: [''] }
  };

  /**
   * The rows: example mobs (creator specs), world mobs, then the catalog's mobs (the compiled copies of the examples are left out: their
   * spec is listed), the `listFirstSet` set first (a stable sort, so each group keeps its order).
   */
  async catalogRows() {
    const gm = Boolean(globalThis.game?.user?.isGM);
    const specs = EXAMPLE_ACTOR_SPECS.filter((spec) => spec.type === 'mob');
    const exampleIds = new Set(specs.map((spec) => spec._id));
    const world = Array.from(globalThis.game?.actors ?? []).filter((actor) => actor.type === 'mob' && (gm || worldMobVisible(actor)));
    const catalog = offeredEntries('mobs').filter((entry) => !exampleIds.has(entry._id ?? entry.id));
    const rows = [
      ...mobSpecRows(specs, { visible: gm ? undefined : mobPackVisible }),
      ...mobSpecRows(world.map((actor) => actor.toObject()), {}),
      ...mobSpecRows(catalog, { visible: gm ? undefined : mobPackVisible })
    ];
    return this.listFirstSet ? rows.sort((a, b) => this.listFirstRank(a) - this.listFirstRank(b)) : rows;
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const rows = searchRows(await this.catalogRows(), this.searchQuery, (row) => [row.name]);
    context.rows = rows.map((row) => ({
      id: row.id,
      name: row.name,
      img: row.img,
      badge: row.sourceBadge,
      level: row.level,
      floor: row.floor,
      boss: row.boss,
      // The label under the name: "Level 4, Floor 3" and the boss tier after it.
      detail: t(row.boss ? 'COG.Workbench.Mob.Specs.DetailBoss' : 'COG.Workbench.Mob.Specs.Detail', { level: row.level, floor: row.floor, tier: row.boss })
    }));
    return context;
  }

  /** Hand the row's mob to the Workbench; with no `onPick` there is nothing to start. */
  static async #onPickMob(event, target) {
    if (!this.onPick) {
      globalThis.ui?.notifications?.warn?.(t('COG.Workbench.Mob.Specs.NoPick'));
      return;
    }
    const row = await this.rowById(target.dataset.rowId);
    if (row) await this.onPick(row.data, row);
  }
}
