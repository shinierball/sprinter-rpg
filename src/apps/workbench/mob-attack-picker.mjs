/**
 * src/apps/workbench/mob-attack-picker.mjs
 * "Start from one like it" on the attack bench: a pick window over the attacks of the mobs the content catalog offers, grouped under
 * their mob. A pick hands the attack's data to `onPick`; the Workbench copies it as the start of its draft. A GM sees every listed
 * mob; a player sees the mobs whose pack they can see.
 */
import { COGToolApp } from '../tool-app.mjs';
import { CatalogBrowserMixin } from '../catalog-browser.mjs';
import { SYSTEM_PATH } from '../../constants.mjs';
import { searchRows } from '../../content/unified-catalog.mjs';
import { contentRegistry } from '../../content/registry.mjs';
import { offeredEntries } from '../../utils/content-source.mjs';
import { mobAttackRows } from '../../data/workbench/mob-attacks.mjs';
import { localiseKey as t } from '../../utils/lang-text.mjs';

const TPL = `${SYSTEM_PATH}/templates/apps/workbench/mob-attack-picker`;

/** A mob a player may see: its catalog entry came from a pack the player can see (an entry with no pack, such as a module's, is shown). */
export function mobPackVisible(entry) {
  const origin = contentRegistry.getCatalogOrigin('mobs', entry._id ?? entry.id);
  return !origin || globalThis.game?.packs?.get?.(origin)?.visible !== false;
}

export class COGMobAttackPicker extends CatalogBrowserMixin(COGToolApp) {
  /** `kind` names no `unifiedCatalog` kind: `catalogRows` is this window's own. */
  static CATALOG = {
    kind: 'mobAttack',
    list: 'catalogRows',
    search: { input: '.cog-sm-search', clear: '.cog-sm-search-clear', parts: ['list'] }
  };

  static DEFAULT_OPTIONS = {
    id: 'cog-mob-attack-picker',
    classes: ['cog-sheet-window', 'cog-skill-manager-window'],
    position: { width: 520, height: 560 },
    window: { title: 'COG.Workbench.MobAttacks.Title', icon: 'fa-solid fa-hand-fist', resizable: true },
    actions: { pickAttack: COGMobAttackPicker.#onPickAttack }
  };

  // The search box lives in `controls`; typing re-renders only `list`, so the input keeps focus and caret.
  static PARTS = {
    controls: { template: `${TPL}/controls.hbs` },
    list: { template: `${TPL}/list.hbs`, scrollable: [''] }
  };

  /** The attack rows of the offered mobs, the `listFirstSet` set's mobs first (a stable sort, so the catalog's order holds inside each). */
  async catalogRows() {
    const visible = globalThis.game?.user?.isGM ? undefined : mobPackVisible;
    const rows = mobAttackRows(offeredEntries('mobs'), { visible });
    return this.listFirstSet ? rows.sort((a, b) => this.listFirstRank(a) - this.listFirstRank(b)) : rows;
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const found = searchRows(await this.catalogRows(), this.searchQuery, (row) => [row.mobName, row.name]);
    const groups = [];
    for (const row of found) {
      let group = groups.find((candidate) => candidate.mobId === row.mobId);
      if (!group) groups.push(group = { mobId: row.mobId, mobName: row.mobName, badge: row.sourceBadge, attacks: [] });
      group.attacks.push({ id: row.id, name: row.name, img: row.img, dice: row.dice });
    }
    context.groups = groups;
    return context;
  }

  /** Hand the row's attack to the Workbench; with no `onPick` there is nothing to start. */
  static async #onPickAttack(event, target) {
    if (!this.onPick) {
      globalThis.ui?.notifications?.warn?.(t('COG.Workbench.MobAttacks.NoPick'));
      return;
    }
    const row = await this.rowById(target.dataset.rowId);
    if (row) await this.onPick(row.data, row);
  }
}
