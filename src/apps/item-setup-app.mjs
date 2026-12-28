/**
 * Sprinter RPG: the item setup window. Page 1 is the type picker; page 2 asks that kind's essentials in plain words
 * (each kind registers itself under `src/data/item-setup/kinds/`, and its fields render generically, see
 * `item-setup/field-views.mjs`); Create hands the spec to `createFromSpec`, the one create path.
 * A creator, so it drafts in memory and creates once; the item's sheet is where every later edit happens. Race and class
 * open their studios instead. `open({ kind })` starts on that kind's page: the managers' and the crawler sheet's "new"
 * buttons pass their folder or starting values (`seed`), the `actor` to embed on and the `createOptions` for Foundry's create call.
 */
import { COGToolApp } from './tool-app.mjs';
import { createFromSpec } from './item-create.mjs';
import { COGPrizeWriterApp } from './prize-writer-app.mjs';
import { prizeWriterAvailable } from '../utils/item-from-words/prize-writer-access.mjs';
import { COGItemBuilderApp } from './item-builder/item-builder-app.mjs';
import { COGWorkbenchApp } from './workbench/workbench-app.mjs';
import { STUDIO_APPS } from './item-setup/studio-apps.mjs';
import { fieldView, readField, loadCatalogs, chipSelection } from './item-setup/field-views.mjs';
import { SYSTEM_PATH } from '../constants.mjs';
import { essentialsFor, setupKindGroups, visibleFields, kindSeed, neutralSeed } from '../data/item-setup/essentials.mjs';
import { setupKindLabel, setupKindHint, setupGroupLabel } from '../data/item-setup/words.mjs';
import { idList } from '../data/item-setup/answers.mjs';
import { worldSkillResolver } from '../utils/skill/weapon-skill-options.mjs';
import { toStringList } from '../utils/first-scalar.mjs';
import { hasWorkbench } from '../data/workbench/kinds.mjs';
import { addCreatorFooter, cancelCreator, committing } from '../utils/ui/creator-footer.mjs';

const t = (key) => globalThis.game?.i18n?.localize?.(key) ?? key;

/**
 * The create type whose Workbench takes this setup kind, or '' when the kind keeps its essentials page (a studio or no Workbench).
 * @param {string|null|undefined} kind a setup kind
 * @returns {string}
 */
function workbenchTypeFor(kind) {
  if (!kind) return '';
  const essentials = essentialsFor(kind);
  return !essentials.studio && hasWorkbench(essentials.createType) ? essentials.createType : '';
}

/** The grouped picker's width and the width of a kind's page. */
const PICKER_WIDTH = 720;
const PAGE_WIDTH = 460;

/** The Workbench's options for a setup window's (or `open`'s) own: the seed without its `type` key, under the kind's own seed, the actor, create options and callback. */
function workbenchOptions(kind, createType, { seed, actor, createOptions, onCreated }) {
  const own = structuredClone(seed ?? {});
  delete own.type;
  return { createType, seed: kindSeed(kind, own), actor: actor ?? null, createOptions: createOptions ?? {}, onCreated: onCreated ?? null };
}

const lower = (v) => String(v ?? '').trim().toLowerCase();

export class COGItemSetupApp extends COGToolApp {
  static DEFAULT_OPTIONS = {
    id: 'cog-item-setup',
    classes: ['cog-sheet-window', 'cog-item-setup-window'],
    position: { width: 460, height: 'auto' },
    window: { title: 'COG.ItemSetup.Title', icon: 'fa-solid fa-plus', resizable: true },
    actions: {
      pickKind: COGItemSetupApp.#onPickKind,
      switchMode: COGItemSetupApp.#onSwitchMode,
      back: COGItemSetupApp.#onBack,
      setChoice: COGItemSetupApp.#onSetChoice,
      addListEntry: COGItemSetupApp.#onAddListEntry,
      removeListEntry: COGItemSetupApp.#onRemoveListEntry,
      moveListEntry: COGItemSetupApp.#onMoveListEntry,
      toggleChip: COGItemSetupApp.#onToggleChip,
      writeWithClaude: COGItemSetupApp.#onWriteWithClaude,
      createItem: committing(COGItemSetupApp.#onCreate),
      cancelCreator
    }
  };

  static PARTS = {
    body: { template: `${SYSTEM_PATH}/templates/apps/item-setup.hbs`, scrollable: [''], templates: [`${SYSTEM_PATH}/templates/apps/workbench/mode-switch.hbs`, `${SYSTEM_PATH}/templates/apps/item-setup/kind-groups.hbs`] }
  };

  /**
   * Open the window. With `kind` it starts on that kind's page (a fresh window, replacing one already open); a studio kind
   * opens its studio.
   * @param {{ kind?: string, kinds?: string[], actor?: object|null, seed?: object, createOptions?: object, onCreated?: Function }} [options]
   *   `kinds` narrows the type picker to those kinds (no `kind`)
   *   `actor` embeds the new item on it; `createOptions` go to Foundry's create call; `seed` is a partial spec laid under
   *   the answers (a folder, starting values); `onCreated(item)` runs once the item exists
   */
  static async open(options = {}) {
    const studio = options.kind ? essentialsFor(options.kind).studio : null;
    if (studio) return STUDIO_APPS[studio].open({ actor: options.actor ?? null, createOptions: options.createOptions ?? {} });
    const createType = workbenchTypeFor(options.kind);
    if (createType) return COGWorkbenchApp.open(workbenchOptions(options.kind, createType, options));
    if (Object.keys(options).length) {
      const existing = foundry.applications.instances.get(this.DEFAULT_OPTIONS.id);
      if (existing instanceof this) await existing.close();
    }
    return super.open(options);
  }

  constructor(options = {}) {
    const width = options.kind ? PAGE_WIDTH : PICKER_WIDTH;
    super({ ...options, position: { width, ...options.position } });
    /** @type {string|null} the kind being set up; null is the type picker */
    this.kind = null;
    /** The answers drafted so far (`essentialsFor(kind).start()`), kept across re-renders; nothing is created until Create. */
    this.answers = {};
    /** The ids of the collapsed sections the creator opened (kept across re-renders). */
    this.openFields = new Set();
    /** The catalogs the weapon rows and type chips read; made when the window opens so a re-render is consistent. */
    this.resolver = options.resolver ?? worldSkillResolver();
    /** The option catalogs the fields name (`loadCatalogs`), read once per window. */
    this.catalogs = {};
    /** @type {object|null} the actor the item is embedded on */
    this.actor = options.actor ?? null;
    /** The kind ids the type picker is narrowed to (a library's New on a filter of several kinds); null shows every kind. */
    this.onlyKinds = Array.isArray(options.kinds) ? options.kinds.map(String) : null;
    /** A partial spec laid under the answers' spec, so a manager's folder or starting values reach the item. */
    this.seed = options.seed ?? {};
    /** @type {string|null} the kind the window was opened on: the seed was made for it (a manager's "New gear" seeds gear) */
    this.openedKind = options.kind ?? null;
    /** Options for Foundry's create call (`{ cogHomebrew: true }` from a crawler sheet). */
    this.createOptions = options.createOptions ?? {};
    /** @type {Function|null} called with the new item once it exists */
    this.onCreated = options.onCreated ?? null;
    if (options.kind && !essentialsFor(options.kind).studio) this.#startKind(options.kind);
  }

  /**
   * @override A window bound to an actor, a seed, creation options or a callback is not reused by a request for a plain
   * one (the Items directory's Create): it would embed the item where the first caller asked.
   */
  retarget(options = {}) {
    const bound = this.actor || this.onCreated || Object.keys(this.seed).length || Object.keys(this.createOptions).length;
    return !bound && !Object.keys(options).length;
  }

  #startKind(kind) {
    this.kind = kind;
    this.answers = essentialsFor(kind).start(this.seed);
    this.openFields = new Set();
  }

  /** What `fieldView` needs besides the field and the answers. */
  #deps() {
    return { resolver: this.resolver, catalogs: this.catalogs, openFields: this.openFields, rootId: this.id };
  }

  /** The fields shown for the current answers. */
  #visibleFields() {
    return visibleFields(essentialsFor(this.kind), this.answers);
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.isPicker = this.kind === null;
    if (context.isPicker) return addCreatorFooter(this.#groupedPicker(context), () => ({}));
    const fields = this.#visibleFields();
    await loadCatalogs(fields.map((f) => f.catalog).filter(Boolean), this.catalogs);
    const kind = essentialsFor(this.kind);
    Object.assign(context, {
      kindIcon: kind?.icon ?? 'fa-plus',
      kindLabel: setupKindLabel(this.kind),
      kindHint: setupKindHint(this.kind),
      fields: fields.map((field) => fieldView(this.kind, field, this.answers, this.#deps()))
    });
    // A kind's page is its Quick mode: the switch reaches the builder.
    context.modes = [
      { id: 'quick', label: t('COG.Workbench.Mode.Quick'), pressed: true, hint: t('COG.Workbench.Mode.QuickHint') },
      { id: 'advanced', label: t('COG.Workbench.Mode.Advanced'), pressed: false, hint: t('COG.Workbench.Mode.AdvancedHint') }
    ];
    return addCreatorFooter(context, () => ({
      back: { action: 'back' },
      primary: { action: 'createItem', label: t('COG.ItemSetup.Create'), icon: 'fa-solid fa-check' }
    }));
  }

  /**
   * The grouped picker's context: every group with a kind to show, each kind with its words.
   * A module's own Item type (no registered kind covers it) is listed under Other, sorted by name.
   */
  #groupedPicker(context) {
    const baseType = globalThis.CONST?.BASE_DOCUMENT_TYPE;
    const types = (globalThis.game?.documentTypes?.Item ?? []).filter((type) => type !== baseType);
    context.rootId = this.id;
    context.prizeWriter = prizeWriterAvailable() ? { label: t('COG.PrizeWriter.Button'), hint: t('COG.PrizeWriter.ButtonHint') } : null;
    context.groups = setupKindGroups({ actor: this.actor, types, only: this.onlyKinds }).map(({ id, kinds }) => {
      const tiles = kinds.map((kind) => ({ id: kind.id, icon: kind.icon, label: setupKindLabel(kind.id), hint: setupKindHint(kind.id) }));
      if (id === 'other') tiles.sort((a, b) => a.label.localeCompare(b.label));
      return { id, label: setupGroupLabel(id), kinds: tiles };
    });
    if (context.groups[0]) context.groups[0].kinds[0].first = true;
    return context;
  }

  /** Copy what is typed on screen into the answers (before any re-render or Create). */
  #readForm() {
    const root = this.element;
    if (!root || this.kind === null) return;
    const read = this.#visibleFields().map((field) => [field, readField(root, field, this.answers)]);
    for (const [field, value] of read) {
      if (value !== undefined) this.answers[field.id] = value;
    }
    for (const details of root.querySelectorAll('details[data-section]')) {
      if (details.hasAttribute('open')) this.openFields.add(details.dataset.section); else this.openFields.delete(details.dataset.section);
    }
  }

  /** The spec the current answers make, for the kind being set up. */
  buildSpec() {
    const essentials = essentialsFor(this.kind);
    return { type: essentials.createType, spec: essentials.toSpec(this.answers, this.resolver) };
  }

  /** The Prize Writer takes over from the kind picker: the GM describes the prize in words instead of picking a kind. */
  static async #onWriteWithClaude() {
    await COGPrizeWriterApp.open();
    return this.close();
  }

  static async #onPickKind(event, target) {
    const kind = String(target.dataset.kind ?? '');
    const essentials = essentialsFor(kind);
    const createType = workbenchTypeFor(kind);
    if (createType) {
      await this.close();
      // A seed made for the kind the window opened on is not another kind's: the Workbench seeds itself from the picked kind.
      const seed = this.openedKind && this.openedKind !== kind ? neutralSeed(this.seed) : this.seed;
      await COGWorkbenchApp.open(workbenchOptions(kind, createType, { seed, actor: this.actor, createOptions: this.createOptions, onCreated: this.onCreated }));
      return;
    }
    if (essentials.studio) {
      await this.close();
      await STUDIO_APPS[essentials.studio].open({ actor: this.actor, createOptions: this.createOptions });
      return;
    }
    this.#startKind(kind);
    this.setPosition?.({ width: PAGE_WIDTH });
    await this.render();
  }

  /** The switch: Advanced is the hand-over, kept at this window's place; the pressed Quick does nothing. */
  static async #onSwitchMode(event, target) {
    if (String(target.dataset.mode ?? '') !== 'advanced' || this.kind === null) return;
    const { left, top } = this.position ?? {};
    await this.#handOver(Number.isFinite(left) && Number.isFinite(top) ? { position: { left, top } } : {});
  }

  /** Close this window and open the item builder in its place. */
  async #handOver(extra = {}) {
    const options = { ...extra, actor: this.actor, createOptions: this.createOptions, onCreated: this.onCreated, kind: this.kind, seed: this.#seedWithAnswers() };
    await this.close();
    await COGItemBuilderApp.open(options);
  }

  /** The window's seed with this page's answers laid over it (as Create merges them): what a hand-over to another window starts from. */
  #seedWithAnswers() {
    this.#readForm();
    const seed = structuredClone(this.seed);
    delete seed.type;
    return foundry.utils.mergeObject(seed, this.buildSpec().spec, { inplace: false });
  }

  static async #onBack() {
    this.kind = null;
    this.setPosition?.({ width: PICKER_WIDTH });
    await this.render();
  }

  /** A choice other fields depend on changed: keep what is typed and draw the page again. */
  static async #onSetChoice() {
    this.#readForm();
    await this.render();
  }

  static async #onAddListEntry(event, target) {
    this.#readForm();
    const value = String(target.value ?? '').trim();
    if (!value) return;
    const list = target.dataset.list;
    this.answers[list] = idList([...toStringList(this.answers[list]), value]);
    await this.render();
  }

  static async #onRemoveListEntry(event, target) {
    this.#readForm();
    const list = target.dataset.list;
    const needle = lower(target.dataset.entry);
    this.answers[list] = toStringList(this.answers[list]).filter((entry) => lower(entry) !== needle);
    await this.render();
  }

  static async #onMoveListEntry(event, target) {
    this.#readForm();
    const list = target.dataset.list;
    const entries = toStringList(this.answers[list]);
    const from = Number(target.dataset.index);
    const to = target.dataset.direction === 'up' ? from - 1 : from + 1;
    if (!Number.isInteger(from) || to < 0 || to >= entries.length || from < 0 || from >= entries.length) return;
    [entries[from], entries[to]] = [entries[to], entries[from]];
    this.answers[list] = entries;
    await this.render();
  }

  static async #onToggleChip(event, target) {
    this.#readForm();
    const field = this.#visibleFields().find((f) => f.id === target.dataset.chips);
    if (!field) return;
    const id = String(target.dataset.tag ?? '');
    const current = chipSelection(field, this.answers);
    this.answers[field.id] = current.some((tag) => lower(tag) === lower(id)) ? current.filter((tag) => lower(tag) !== lower(id)) : [...current, id];
    await this.render();
  }

  static async #onCreate() {
    this.#readForm();
    const { type, spec } = this.buildSpec();
    const seed = structuredClone(this.seed);
    delete seed.type;
    const full = foundry.utils.mergeObject(seed, spec, { inplace: false });
    const created = await createFromSpec(type, full, { actor: this.actor, options: this.createOptions });
    if (!created) return;
    await this.onCreated?.(created);
    await this.close();
  }
}
