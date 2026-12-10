/**
 * Sprinter RPG: the browser behaviour the catalog managers share (skills, spells, conditions, items, achievements).
 * The merged list itself is `unifiedCatalog` (src/content); this mixin is the AppV2 side: the search contract, the
 * list with row lookup by id, add-to-actor, blank-document creation, the drag payload and the common context keys.
 */
import { withCompendiumLink } from '../utils/compendium/link-flags.mjs';
import { unifiedCatalog } from '../content/unified-catalog.mjs';
import { resolveCompendiumPacks, resolveFullItemData, resolveManagerSource } from '../content/catalog-source.mjs';
import { carrySourceStamp } from '../utils/content-source.mjs';

/**
 * Whether the user may see an item catalog row: a world item at Limited or better, or a compendium row listed in a pack
 * the user can see.
 * @param {{ id: string, isWorld?: boolean, source?: string }} row
 * @returns {boolean}
 */
export function itemRowVisible(row) {
  if (row.isWorld) return globalThis.game?.items?.get(row.id)?.testUserPermission?.(globalThis.game.user, 'LIMITED') === true;
  return row.source === 'compendium' && resolveCompendiumPacks('items').some((pack) => pack?.visible !== false && pack?.index?.has?.(row.id));
}

/**
 * Open the item setup window at `data`'s kind, seeded with `data` (its folder and starting values) and set to embed on
 * `app.actor` (`onActor`, default) or create a world item; the manager re-renders when the item is made. Nothing is created
 * until the window's Create. A weapon (gear with `isWeapon`) opens the weapon page.
 * A plain function so an action can run it with only `{ actor }` as `this`.
 * @param {{ actor?: object|null, render?: Function }} app
 * @param {object} data
 * @param {{ onActor?: boolean }} [options]
 */
export async function createBlankDocument(app, data, { onActor = true } = {}) {
  // Loaded here, not at the top: the setup window reaches the item sheets, which reach the managers, which use this file.
  const { COGItemSetupApp } = await import('./item-setup-app.mjs');
  const weapon = data.type === 'gear' && data.system?.isWeapon;
  return COGItemSetupApp.open({
    kind: weapon ? 'weapon' : data.type,
    actor: onActor ? app.actor : null,
    seed: data,
    onCreated: () => app.render?.()
  });
}

/**
 * The first key of the "list this set first" sort every library in pick mode shares (the Workbench's "Start from one like it"):
 * 0 for a row stamped with the set `listFirstSet` names, 1 for any other (and for every row when no set is asked). The achievement
 * manager, which is not built on the mixin, sorts with it too.
 * @param {string} listFirstSet the set id, or ''
 * @param {object} row a unified catalog row (`sourceBadge.set`)
 * @returns {0|1}
 */
export function listFirstRank(listFirstSet, row) {
  return listFirstSet && row?.sourceBadge?.set === listFirstSet ? 0 : 1;
}

/**
 * Applied as `class X extends CatalogBrowserMixin(COGToolApp)`; the subclass fills `static CATALOG`:
 * `{ kind, fields?, collection, list?, search?: { input, clear, parts } }`.
 * `kind` is a key of CATALOG_KINDS; `fields` the pack index fields; `collection` the `resolveFullItemData` pack name;
 * `list` the name of the method that returns the rows (default `catalogRows`), so a row action finds a row through the
 * same method the list is built by; `search` names the input and clear selectors and the parts re-rendered on typing.
 * @template {typeof import('./tool-app.mjs').COGToolApp} T
 * @param {T} Base
 */
export function CatalogBrowserMixin(Base) {
  return class CatalogBrowser extends Base {
    static CATALOG;

    static DEFAULT_OPTIONS = {
      actions: { setSearch: CatalogBrowser.#onSetSearch, clearSearch: CatalogBrowser.#onClearSearch }
    };

    constructor(options = {}) {
      super(options);
      this.actor = options.actor || null;
      /** Pick mode: `onPick(data, row)` receives a row's full document instead of an actor being given it. */
      this.onPick = typeof options.onPick === 'function' ? options.onPick : null;
      /** Pick mode: a function returning the documents already picked (creation data), so the list marks them. */
      this.pickedItems = typeof options.picked === 'function' ? options.picked : null;
      this.searchQuery = '';
      /** The id of an example set whose entries are listed before the rest (the Workbench's starting points); '' lists in the catalog's order. */
      this.listFirstSet = options.listFirstSet || '';
    }

    /** 0 for a row of the `listFirstSet` set, 1 for any other: the first key of a browser's sort. */
    listFirstRank(row) {
      return listFirstRank(this.listFirstSet, row);
    }

    /** The merged rows of the kind, each passed through `decorateRow`. Built on every call, so a row never goes stale. */
    async catalogRows() {
      const { kind, fields } = this.constructor.CATALOG;
      const owner = this.actor ?? (this.pickedItems ? { items: this.pickedItems() } : null);
      const rows = await unifiedCatalog(kind, { actor: owner, fields });
      const decorated = await Promise.all(rows.map((row) => this.decorateRow(row)));
      // A stable sort: the set's rows move up, every other order is the catalog's own.
      return this.listFirstSet ? decorated.sort((a, b) => this.listFirstRank(a) - this.listFirstRank(b)) : decorated;
    }

    /** Subclass hook: the kind's columns. Default: the row as it is. May be async. */
    decorateRow(row) { return row; }

    /** The row a button belongs to, by `id` (and `type` when given), never by name. */
    async rowById(id, type) {
      const key = String(id ?? '').trim();
      if (!key) return null;
      const rows = await this[this.constructor.CATALOG.list ?? 'catalogRows']();
      return rows.find((row) => String(row.id) === key && (!type || row.type === type)) ?? null;
    }

    /** @override */
    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      const game = globalThis.game;
      return Object.assign(context, {
        actor: this.actor,
        isActorPicker: Boolean(this.actor || this.onPick),
        canCreate: game ? Boolean(game.user?.isGM || game.user?.can?.('ITEM_CREATE')) : true,
        searchQuery: this.rawSearchQuery !== undefined ? this.rawSearchQuery : this.searchQuery
      });
    }

    /**
     * Embed `row` on `this.actor`: the full source document (`resolveFullItemData`), then `mutate(payload)`,
     * `createEmbeddedDocuments`, an info notice and a re-render. Warns and returns null with no actor.
     * In pick mode (`options.onPick`) the payload goes to `onPick(payload, row)` instead: nothing is embedded and no notice
     * is shown (the caller says what it did); the window stays open for the next pick.
     * @param {object} row
     * @param {{ mutate?: (payload: object) => object, message?: string, noActorMessage?: string, collection?: string,
     *   category?: string, notify?: boolean, render?: boolean, land?: (payload: object) => Promise<object|null> }} [options]
     *   `land`: creates the document instead of a plain embed (it returns the created item, or null when declined)
     *   `collection`/`category`: override the pack name and uuid-fallback category (a debuff is found in `debuffs`, packed in `buffs`)
     * @returns {Promise<object|null>} the created document
     */
    async addRowToActor(row, { mutate = (payload) => payload, message, noActorMessage = 'No actor bound to add this to.', collection, category, notify = true, render = true, land } = {}) {
      if (!this.actor && !this.onPick) {
        globalThis.ui?.notifications?.warn?.(noActorMessage);
        return null;
      }
      const source = collection ?? this.constructor.CATALOG.collection;
      const payload = mutate(await resolveFullItemData(row, source, { category: category ?? source }));
      if (this.onPick) {
        await this.onPick(payload, row);
        if (render && typeof this.render === 'function') this.render();
        return payload;
      }
      const created = land ? await land(payload) : (await this.actor.createEmbeddedDocuments('Item', [payload]))?.[0] ?? null;
      if (created && notify && message) globalThis.ui?.notifications?.info?.(message);
      if (render && typeof this.render === 'function') this.render();
      return created;
    }

    /**
     * Create a blank document: see {@link createBlankDocument}.
     * @param {object} data
     * @param {{ onActor?: boolean }} [options]
     */
    createBlankDocument(data, options) {
      return createBlankDocument(this, data, options);
    }

    /**
     * The drag data for a card: the source (a world item, else a registered definition) found by `id`, never by name.
     * @param {string} id
     * @param {string} name
     * @param {{ type?: string, img?: string, flags?: boolean }} [defaults]  `flags`: also write the source link flags
     */
    dragPayload(id, name, { type, img, flags = false } = {}) {
      const { data, uuid } = resolveManagerSource(this.constructor.CATALOG.collection, id);
      const payload = {
        name,
        type: data?.type || type,
        img: data?.img || img,
        system: data?.system ? structuredClone(data.system) : {}
      };
      if (flags) {
        payload.flags = withCompendiumLink({ flags: { core: { sourceId: uuid } } }, data?._id || data?.id, uuid).flags;
      }
      return { type: 'Item', name, uuid, data: carrySourceStamp(payload, data) };
    }

    // The search box lives in a part that is not re-rendered; typing re-renders only `search.parts`, so the input keeps focus and caret.
    static async #onSetSearch(event, target) {
      const { search } = this.constructor.CATALOG;
      const val = target.value ?? '';
      this.rawSearchQuery = val;
      this.searchQuery = String(val).toLowerCase().trim();
      // The clear control sits in the (not re-rendered) controls part: toggle it in place.
      this.element?.querySelector?.(search.clear)?.toggleAttribute('hidden', !val);
      await this.render({ parts: search.parts ?? ['list'] });
    }

    static async #onClearSearch() {
      const { search } = this.constructor.CATALOG;
      this.rawSearchQuery = '';
      this.searchQuery = '';
      await this.render();
      this.element?.querySelector?.(search.input)?.focus?.();
    }
  };
}
