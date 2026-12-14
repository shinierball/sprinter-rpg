/**
 * Sprinter RPG: the browser behaviour the catalog managers share (skills, spells, conditions, items, achievements).
 * The merged list itself is `unifiedCatalog` (src/content); this mixin is the AppV2 side: the search contract, the
 * list with row lookup by id, add-to-actor, the drag payload and the common context keys.
 */
import { withCompendiumLink } from '../utils/compendium/link-flags.mjs';
import { unifiedCatalog } from '../content/unified-catalog.mjs';
import { resolveCompendiumPacks, resolveFullItemData, resolveManagerSource } from '../content/catalog-source.mjs';
import { carrySourceStamp } from '../utils/content-source.mjs';
import { localiseKey as t } from '../utils/lang-text.mjs';
import { setupKindsOfLibrary } from '../data/item-setup/essentials.mjs';
import { setupKindLabel } from '../data/item-setup/words.mjs';
import { itemDefinitionContext, definitionAccess } from '../utils/item-describer/definition-context.mjs';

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
 * Make a new world item from a library: Create New Item on `kind`, or, with only `kinds`, its grouped picker narrowed to
 * them; the library re-renders when the item is made. Never on an actor (Question 5355 a).
 * @param {{ render?: Function }} app
 * @param {{ kind?: string|null, kinds?: string[], seed?: object }} request
 */
async function newLibraryItem(app, { kind = null, kinds = [], seed = {} } = {}) {
  // Loaded here, not at the top: the setup window reaches the item sheets, which reach the managers, which use this file.
  const { COGItemSetupApp } = await import('./item-setup-app.mjs');
  const onCreated = () => app.render?.();
  return COGItemSetupApp.open(kind ? { kind, seed, onCreated } : { kinds, seed, onCreated });
}

const byName = (a, b) => String(a?.name ?? '').localeCompare(String(b?.name ?? ''));

/** The Name column every library's sort starts with; a window's own columns follow it (`CATALOG.sortColumns`). */
const NAME_COLUMN = Object.freeze({ id: 'name', labelKey: 'COG.Library.Sort.name', firstDirection: 'asc', compare: byName });

const ARIA_SORT = Object.freeze({ asc: 'ascending', desc: 'descending' });

/**
 * The first key of the "list this set first" sort every library in pick mode shares (the Workbench's "Start from one like it"):
 * 0 for a row stamped with the set `listFirstSet` names, 1 for any other (and for every row when no set is asked). The achievement
 * manager, which is not built on the mixin, sorts with it too.
 * @param {string} listFirstSet the set id, or ''
 * @param {object} row a unified catalog row (`sourceBadge.set`)
 * @returns {0|1}
 */
function listFirstRank(listFirstSet, row) {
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
      actions: {
        setSearch: CatalogBrowser.#onSetSearch,
        clearSearch: CatalogBrowser.#onClearSearch,
        toggleDefinition: CatalogBrowser.#onToggleDefinition,
        editItem: CatalogBrowser.#onEditItem,
        setSort: CatalogBrowser.#onSetSort,
        pickRow: CatalogBrowser.#onPickRow,
        newItem: CatalogBrowser.#onNewItem
      }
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
      /** Sort column and direction: window state, never stored; a new window opens on Name, A to Z. */
      this.sortState = { column: NAME_COLUMN.id, direction: NAME_COLUMN.firstDirection };
      /** The `<type>:<id>` keys of the rows whose definition is open. */
      this.openDefinitions = new Set();
      /** The word of a pick button (the opener's `pickLabel`); '' reads "Pick". */
      this.pickLabel = String(options.pickLabel ?? '');
    }

    /** A library serves a request only when both it and the request are plain; any binding replaces the window. */
    retarget(options = {}) {
      return this.retargetPlain(options);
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
      Object.assign(context, {
        actor: this.actor,
        isActorPicker: Boolean(this.actor || this.onPick),
        canCreate: game ? Boolean(game.user?.isGM || game.user?.can?.('ITEM_CREATE')) : true,
        searchQuery: this.rawSearchQuery !== undefined ? this.rawSearchQuery : this.searchQuery
      });
      // After the keys above: the New button reads `canCreate`.
      return Object.assign(context, this.#libraryContext(context));
    }

    /** The keys the shared library partials read: the New button, the sort columns and the pick button's word. */
    #libraryContext(context) {
      const sortColumns = this.sortColumnsContext(context);
      return {
        newItem: this.newItemContext(context),
        sortColumns,
        sortColumn: Object.fromEntries(sortColumns.map((column) => [column.id, column])),
        pickMode: Boolean(this.onPick),
        pickLabel: this.pickLabel || t('COG.Library.Pick')
      };
    }

    // --- New: one button, a world item ---------------------------------------------------------------------

    /** The setup kinds this library's window makes, in picker order. */
    libraryKinds() {
      return setupKindsOfLibrary(this.constructor.CATALOG.library);
    }

    /** Hook: the kinds the active filter holds. Default: every kind of the library. */
    newItemKinds() {
      return this.libraryKinds();
    }

    /** Hook: the seed the new item starts from; `kind` is the one kind the button makes (null on several). Default: none. May be async. */
    newItemSeed(kind) {
      return {};
    }

    /**
     * The New button: `null` unless the user may create items, the window is not picking and the filter holds a kind; else
     * `{ kind, label, hint }` ("New {kind}" for one kind; "New…" with a hint listing them for several).
     * @param {{ canCreate?: boolean }} context
     */
    newItemContext(context) {
      const kinds = this.newItemKinds();
      if (!context.canCreate || this.onPick || !kinds.length) return null;
      if (kinds.length === 1) return { kind: kinds[0], label: t('COG.Library.New', { kind: setupKindLabel(kinds[0]) }), hint: '' };
      return { kind: null, label: t('COG.Library.NewChoice'), hint: t('COG.Library.NewChoiceHint', { kinds: kinds.map(setupKindLabel).join(', ') }) };
    }

    // --- Sort: column headers --------------------------------------------------------------------------------

    /** Hook: the ids of the sort columns not drawn this render. Default: none. */
    hiddenSortColumns() {
      return [];
    }

    /** Name, then the window's own columns, minus the hidden ones. */
    #sortColumnsDrawn(context) {
      const hidden = this.hiddenSortColumns(context);
      this.hiddenSort = hidden;
      return [NAME_COLUMN, ...(this.constructor.CATALOG.sortColumns ?? [])].filter((column) => !hidden.includes(column.id));
    }

    /**
     * The column and direction in force: the window's `sortState`, or Name A to Z when its column is not drawn. Never writes
     * `sortState` back (a hidden column comes back when it is drawn again).
     * @returns {{ column: string, direction: 'asc'|'desc' }}
     */
    activeSort(context) {
      const drawn = this.#sortColumnsDrawn(context);
      return drawn.some((column) => column.id === this.sortState.column) ? { ...this.sortState } : { column: NAME_COLUMN.id, direction: NAME_COLUMN.firstDirection };
    }

    /** One entry per drawn column for the sort buttons: `{ id, label, active, direction, pressed, ariaSort, ariaLabel, icon }`. */
    sortColumnsContext(context) {
      const active = this.activeSort(context);
      return this.#sortColumnsDrawn(context).map((column) => {
        const label = t(column.labelKey);
        const isActive = column.id === active.column;
        return {
          id: column.id,
          label,
          active: isActive,
          direction: isActive ? active.direction : '',
          pressed: String(isActive),
          ariaSort: isActive ? ARIA_SORT[active.direction] : '',
          ariaLabel: isActive ? t('COG.Library.Sort.State', { column: label, direction: t(`COG.Library.Sort.${active.direction}`) }) : label,
          icon: isActive ? (active.direction === 'asc' ? 'fa-sort-up' : 'fa-sort-down') : 'fa-sort'
        };
      });
    }

    /**
     * Order `rows` in place: the list-first set on top (never reversed), then the active column (reversed for `desc`), then the
     * name A to Z.
     * @returns {object[]} `rows`
     */
    sortRows(rows, context) {
      const { column, direction } = this.activeSort(context);
      const { compare } = this.#sortColumnsDrawn(context).find((candidate) => candidate.id === column);
      const sign = direction === 'desc' ? -1 : 1;
      return rows.sort((a, b) => this.listFirstRank(a) - this.listFirstRank(b) || sign * compare(a, b) || byName(a, b));
    }

    // --- Preview: the definition under the row ---------------------------------------------------------------

    /** The key a row's open state is kept under: a buff and a debuff may share an id. */
    rowKey(row) {
      return `${row.type ?? this.constructor.CATALOG.kind}:${row.id}`;
    }

    /** Hook: the full source document of a row (a world item, else the pack or registered definition). */
    async definitionSource(row) {
      return row.isWorld ? globalThis.game.items.get(row.id) : resolveFullItemData(row, this.constructor.CATALOG.collection);
    }

    /**
     * Mark each listed row's open state and build the open ones' definition from the full source document (the index row lacks
     * rank breaks and notes). Open keys that are no longer listed are dropped.
     * @param {object[]} rows
     */
    async attachDefinitions(rows) {
      const listed = new Set(rows.map((row) => this.rowKey(row)));
      for (const key of [...this.openDefinitions]) if (!listed.has(key)) this.openDefinitions.delete(key);
      for (const row of rows) {
        row.definitionOpen = this.openDefinitions.has(this.rowKey(row));
        if (!row.definitionOpen) continue;
        const full = await this.definitionSource(row);
        // A world row's Notes are for its owner and the GM (the chat card's definition follows the same rule); the sheet opens for a user who may see it.
        const access = row.isWorld ? definitionAccess(full, globalThis.game?.user) : null;
        row.definition = await itemDefinitionContext(full ?? row, { itemId: row.id, canEdit: Boolean(access?.canOpenSheet), showNotes: !access || access.showNotes });
      }
    }

    // --- Pick -------------------------------------------------------------------------------------------------

    /** Hook: what a pick button does with its row. Default: the full document to `onPick` (or onto the actor). */
    pickRow(row) {
      return this.addRowToActor(row);
    }

    static async #onToggleDefinition(event, target) {
      const id = String(target?.dataset?.rowId ?? '').trim();
      if (!id) return;
      const key = this.rowKey({ id, type: target.dataset.rowType || undefined });
      if (!this.openDefinitions.delete(key)) this.openDefinitions.add(key);
      await this.render({ parts: this.constructor.CATALOG.search?.parts ?? ['list'] });
    }

    static async #onEditItem(event, target) {
      globalThis.game?.items?.get(target?.dataset?.itemId)?.sheet?.render(true);
    }

    static async #onSetSort(event, target) {
      const id = String(target?.dataset?.column ?? '');
      const column = [NAME_COLUMN, ...(this.constructor.CATALOG.sortColumns ?? [])].find((candidate) => candidate.id === id);
      if (!column) return;
      // A state left on a column that is not drawn counts as Name, as `activeSort` shows it.
      const current = (this.hiddenSort ?? []).includes(this.sortState.column) ? NAME_COLUMN.id : this.sortState.column;
      this.sortState = current === column.id
        ? { column: column.id, direction: this.sortState.direction === 'asc' ? 'desc' : 'asc' }
        : { column: column.id, direction: column.firstDirection };
      await this.render({ parts: this.constructor.CATALOG.search?.parts ?? ['list'] });
      this.element?.querySelector?.(`[data-action="setSort"][data-column="${column.id}"]`)?.focus?.();
    }

    static async #onPickRow(event, target) {
      const row = await this.rowById(target?.dataset?.rowId, target?.dataset?.rowType || undefined);
      if (row) await this.pickRow(row);
    }

    static async #onNewItem() {
      const kinds = this.newItemKinds();
      const kind = kinds.length === 1 ? kinds[0] : null;
      const seed = (await this.newItemSeed(kind)) ?? {};
      await newLibraryItem(this, kind ? { kind, seed } : { kinds, seed });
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
      await this._onSetSearch(target);
    }

    static async #onClearSearch() {
      await this._onClearSearch();
    }

    /** The body of the `setSearch` action, for a window that keeps a `setSearch` action of its own. */
    async _onSetSearch(target) {
      const { search } = this.constructor.CATALOG;
      const val = target.value ?? '';
      this.rawSearchQuery = val;
      this.searchQuery = String(val).toLowerCase().trim();
      // The clear control sits in the (not re-rendered) controls part: toggle it in place.
      this.element?.querySelector?.(search.clear)?.toggleAttribute('hidden', !val);
      await this.render({ parts: search.parts ?? ['list'] });
    }

    /** The body of the `clearSearch` action. */
    async _onClearSearch() {
      const { search } = this.constructor.CATALOG;
      this.rawSearchQuery = '';
      this.searchQuery = '';
      await this.render();
      this.element?.querySelector?.(search.input)?.focus?.();
    }
  };
}
