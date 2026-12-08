/**
 * Sprinter RPG: the Workbench, a visual item builder. One window over an in-memory weapon draft
 * (`ItemDraftHost`), as the advanced builder is: the draft's weapon is drawn from its own data by the shape its type tags pick
 * (`src/data/workbench/`), so a weapon from the setup page, a pack or the sheet is drawn alike. Create-only: nothing is
 * written to a world until Create, which goes through `createFromSpec` as every authored item does; the window's later
 * views (the parts bin, the sentences) read and write the same draft. "More options" hands the draft to the advanced
 * builder as a seed (two windows never share one host). Opened from the weapon setup page and the builder's weapon pages.
 */
import { SYSTEM_PATH } from '../../constants.mjs';
import { localiseKey as t } from '../../utils/lang-text.mjs';
import { COGDraftFormApp } from '../item-builder/draft-form-app.mjs';
import { ItemDraftHost } from '../item-builder/draft-host.mjs';
import { COGItemBuilderApp, draftEditActionsOf } from '../item-builder/item-builder-app.mjs';
import { createFromSpec, ensureCanCreateItems } from '../item-create.mjs';
import { prepareItemContext } from '../../sheets/item/prepare-context.mjs';
import { itemViewer } from '../../documents/actor/item-viewer.mjs';
import { getPath } from '../../utils/set-path.mjs';
import { itemDropRoute } from '../../sheets/item/drop-routing.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { worldSkillResolver } from '../../utils/skill/weapon-skill-options.mjs';
import { configuredDamageTypes } from '../../utils/ui/field-options.mjs';
import { getTagDefinition } from '../../data/tag-definitions.mjs';
import { splitRoleTag } from '../../data/tag-vocabulary.mjs';
import { rolesOfArray } from '../../sheets/item/context-query.mjs';
import { addQueryTag, removeQueryTag } from '../../sheets/item/actions-tags.mjs';
import { CONDITION_ROW_ARRAYS, SEARCH_PART_PREFIX, conditionTagOn, planCondition, planFlip, searchConditions } from '../../data/workbench/conditions.mjs';
import { benchView } from '../../data/workbench/bench-view.mjs';
import { groupParts, nameWordKeyOf, partMatchesSearch, suggestedName } from '../../data/workbench/bin.mjs';
import { BOX } from '../../data/workbench/geometry.mjs';
import { placeMarks, markPartial, MARK_TEMPLATES } from '../../data/workbench/marks.mjs';
import { shapeFor, workbenchParts } from '../../data/workbench/registry.mjs';
import { writeBlank } from '../../data/workbench/blanks.mjs';
import { buildSentences } from '../../data/workbench/sentences.mjs';
import { startingSeed } from '../../data/workbench/start-from.mjs';
import { hasWorkbench, workbenchKind } from '../../data/workbench/kinds.mjs';
import '../../data/workbench/kinds/index.mjs';
import '../../data/workbench/shapes/index.mjs';
import '../../data/workbench/parts/index.mjs';
import { workbenchControls, sentenceAttributes } from './kinds.mjs';
import { resolveBlankOptions, blankListNames } from './blank-options.mjs';
import { debuffs } from './catalogs.mjs';
import { bindPartDrag } from './part-drag.mjs';
import { bindHoverLink } from './hover-link.mjs';
import { renderSearchChips } from './search-chips.mjs';

const TPL = `${SYSTEM_PATH}/templates/apps/workbench`;

/** The create type a window opens on when none is given (the advanced builder's pseudo-type for a weapon). */
const DEFAULT_CREATE_TYPE = 'weapon';

/** The row path `system.<table>.<i>` after row `index` of `table` was deleted: the same row's new path, or '' when it was the one deleted. */
function rowPathAfterDelete(path, table, index) {
  const [root, at, i, ...rest] = String(path ?? '').split('.');
  if (root !== 'system' || at !== table || rest.length || String(Number(i)) !== i) return path;
  if (Number(i) === index) return '';
  return Number(i) > index ? `system.${table}.${Number(i) - 1}` : path;
}

/** The sheet's info badges that say how a target condition is read (against each target, or the first one): a sentence shows them as a note. */
const TARGET_BADGES = Object.freeze(['COG.Rows.Badge.FirstTarget', 'COG.Rows.Badge.PerTarget']);

/** The name of a create type in the redirect line: the kind's own `typeLabel`, else the registered Item type's name, else the id. */
function typeNameOf(createType) {
  const own = workbenchKind(createType)?.typeLabel;
  if (own) return t(own);
  const key = `TYPES.Item.${createType}`;
  const has = globalThis.game?.i18n?.has;
  return typeof has !== 'function' || has.call(globalThis.game.i18n, key) ? t(key) : createType;
}

/** The window's words for a kind that gives none of its own (the weapon's): a kind's `words` replaces any of these keys (10.57h G3). */
const DEFAULT_WORDS = Object.freeze({
  title: 'COG.Workbench.Title',
  stageHint: 'COG.Workbench.StageHint',
  startHint: 'COG.Workbench.Start.Hint',
  startStarted: 'COG.Workbench.Start.Started',
  startNotItem: 'COG.Workbench.Start.NotWeapon',
  noTarget: 'COG.Workbench.Condition.NoTarget',
  drawing: 'COG.Workbench.Drawing',
  nameFallback: 'COG.Workbench.NameFallback'
});

export class COGWorkbenchApp extends COGDraftFormApp {
  static DEFAULT_OPTIONS = {
    classes: ['cog-workbench-app', 'cog-sheet-window'],
    window: { title: 'COG.Workbench.Title', icon: 'fa-solid fa-hammer', resizable: true },
    position: { width: 1040, height: 620 },
    actions: {
      ...draftEditActionsOf(),
      addPart: COGWorkbenchApp.#onAddPart,
      searchParts: COGWorkbenchApp.#onSearchParts,
      filterPick: COGWorkbenchApp.#onFilterPick,
      openRow: COGWorkbenchApp.#onOpenRow,
      // The sheet's `deleteRow` is wrapped so a delete from the open card moves the window's row paths too.
      deleteRow: COGWorkbenchApp.#onDeleteRow,
      removeRow: COGWorkbenchApp.#onRemoveRow,
      removeCard: COGWorkbenchApp.#onRemoveCard,
      removePart: COGWorkbenchApp.#onRemovePart,
      kindAction: COGWorkbenchApp.#onKindAction,
      flipCondition: COGWorkbenchApp.#onFlipCondition,
      removeCondition: COGWorkbenchApp.#onRemoveCondition,
      setBlank: COGWorkbenchApp.#onSetBlank,
      toggleData: COGWorkbenchApp.#onToggleData,
      startFrom: COGWorkbenchApp.#onStartFrom,
      switchMode: COGWorkbenchApp.#onSwitchMode,
      toggleAllGroups: COGWorkbenchApp.#onToggleAllGroups,
      cancel: COGWorkbenchApp.#onCancel,
      create: COGWorkbenchApp.#onCreate
    }
  };

  /** By library name (a kind's `startFrom.library`), the function that opens that library with the options given and returns its window; set by `src/hooks/handlebars.mjs` (the libraries import this window's neighbours, so this file cannot import them). */
  static libraryOpeners = {};

  static PARTS = {
    // The three columns scroll on their own; listing them keeps each one's place across a render.
    bench: { template: `${TPL}/bench.hbs`, scrollable: ['', '.cog-wb-bin', '.cog-wb-bench', '.cog-wb-sentences'], templates: [...MARK_TEMPLATES, `${TPL}/mode-switch.hbs`] }
  };

  /**
   * @param {{ createType?: string, seed?: object, actor?: object|null, createOptions?: object, onCreated?: Function, status?: string, placeholder?: string, openGroups?: string[] }} [options]
   *   `createType` is the item type drafted (the weapon by default; its kind must be registered); `seed` is a partial
   *   spec the draft starts from, laid over the kind's `seed()`; `actor`, `createOptions` and `onCreated` are what a Create will use
   *   (the setup page hands them over, as it does to the advanced builder); `status` is the line the status area opens with.
   *   Internal, from the mode switch: `placeholder` is the name the draft carries until one is typed, `openGroups` the bin's open group ids
   */
  constructor(options = {}) {
    super(options);
    this.createType = options.createType ?? DEFAULT_CREATE_TYPE;
    this.kind = workbenchKind(this.createType);
    if (!this.kind) throw new Error(`COGWorkbenchApp: no Workbench kind is registered for "${this.createType}"`);
    this.controls = workbenchControls(this.createType);
    this.actor = options.actor ?? null;
    // A seed handed over (the mode switch, a redirect) is the other window's whole draft: only a new draft is laid over the kind's `seed()`.
    this.seed = options.handOver ? (options.seed ?? {}) : this.#seeded(options.seed ?? {});
    this.createOptions = options.createOptions ?? {};
    this.onCreated = options.onCreated ?? null;
    this.resolver = options.resolver ?? worldSkillResolver();
    /** A resolver handed in is the caller's; otherwise `_prepareContext` takes a fresh one each render (10.63). */
    this.ownResolver = !options.resolver;
    /** The name the draft carries until one is typed (the advanced builder's suggestion on the way back); '' is the type's default. */
    this.placeholder = String(options.placeholder ?? '');
    this.host = this.#newHost(this.seed);
    /**
     * The bin's open groups (ids), or null until the window first draws them (then the kind's first group, 10.57c). A list handed over by
     * the mode switch starts it; the switch hands it on again whichever mode the window is in.
     */
    this.openGroups = Array.isArray(options.openGroups) ? new Set(options.openGroups.map(String)) : null;
    /** What the bin's search box holds, and the line under the bench (what the last click or drop did). */
    this.query = '';
    this.status = String(options.status ?? '');
    /** What the kind's glue keeps between renders (the weapon's "Define a new type" form being open). */
    this.kindState = {};
    /** The row path whose card is open under its sentence (one at a time, so no field name is on the page twice). */
    this.openPath = '';
    /** Whether the GM's data view shows the draft's spec as text. */
    this.showData = false;
    /** The debuffs the world has (read with the sheet's context at each render): the on-hit and Amazing Success parts. */
    this.debuffs = [];
    /** What the kind's glue adds to the parts' catalogs (`catalogs(context)`), read with the sheet's context at each render. */
    this.glueCatalogs = {};
    /** The sheet's own tag list (`rowEditors.tagOptions`), read with its context at each render: what the search lists as condition chips. */
    this.tagGroups = [];
    /** The row path of the most recently added part that takes conditions: where a condition chip lands when it is not dropped on a sentence. */
    this.conditionTarget = '';
    /** The describer's text for each row path, for the status line. */
    this.sentenceTexts = new Map();
    /** How many parts the last render found on the draft: a draft with none and no typed name is untouched (a drop starts it at once). */
    this.foundParts = 0;
  }

  /** The lang key of one of the window's words: the kind's own (`words`), else the weapon's default. */
  _word(name) {
    return this.kind?.words?.[name] ?? DEFAULT_WORDS[name];
  }

  /** @override The window's title is the kind's word. */
  get title() {
    return t(this._word('title'));
  }

  /** Whether the "Start from" button is drawn: only for a kind with a library to open. */
  #startFromShown() {
    return Boolean(COGWorkbenchApp.libraryOpeners[this.kind.startFrom.library]);
  }

  /** A draft with a part found on it or a typed name has work in it that a start would replace. */
  #touched() {
    return this.foundParts > 0 || Boolean(this.host.name.trim());
  }

  /** The caller's seed laid over what the kind says a new draft starts from (the caller's keys win). */
  #seeded(seed) {
    const own = this.kind.seed?.();
    if (!own || !Object.keys(own).length) return seed;
    return { ...seed, system: foundry.utils.mergeObject(foundry.utils.deepClone(own), seed.system ?? {}, { inplace: false }) };
  }

  /** A fresh draft from `seed`, whose changes draw this window. */
  #newHost(seed) {
    const host = new ItemDraftHost(this.createType, seed, { onChange: () => this.#onDraftChange(), placeholder: this.placeholder });
    this.#before = structuredClone(host.toObject().system ?? {});
    return host;
  }

  /** The draft's `system` at its last change: what the controls' `onDraftChange` compares the new one to. */
  #before = {};

  /**
   * A change to the draft. The create type's controls may answer it with a write of their own (the weapon's first Skill sets its
   * type); that write draws the window. Otherwise the window is drawn, unless a multi-write change holds it.
   */
  async #onDraftChange() {
    const before = this.#before;
    this.#before = structuredClone(this.host.toObject().system ?? {});
    if (await this.controls?.onDraftChange?.(this, before)) return undefined;
    return this.#holdDraw ? undefined : this.render();
  }

  /** Whether a change to the draft waits to be drawn: a condition change is several writes, drawn once when the last is made. */
  #holdDraw = false;

  /** Run `write` (writes to the draft) and draw the window once afterwards, not once per write. */
  async #drawOnce(write) {
    this.#holdDraw = true;
    try {
      await write();
    } finally {
      this.#holdDraw = false;
    }
    await this.render();
  }

  /** The catalogs the parts read (`ctx` of `add`, `addNote` and the families): a homebrew damage type or debuff has a part of its own. */
  #catalogs() {
    return { damageTypes: configuredDamageTypes(), debuffs: this.debuffs, createType: this.createType, ...this.glueCatalogs };
  }

  /** The parts of this create type. */
  #parts() {
    return workbenchParts(this.createType, this.#catalogs());
  }

  /** The name a stored condition tag is shown by: its registered label, with any role prefix left off. */
  #tagLabel(tagId) {
    return getTagDefinition(splitRoleTag(tagId)?.tag ?? tagId)?.label || tagId;
  }

  /**
   * The name suggested for the draft's weapon: the adjectives of the parts on it, then its type ("Flaming Two-Handed Axe").
   * Authoring-time text, shown as the name input's placeholder; Create uses it when no name was typed.
   * @param {object} system the draft's `system`
   * @param {object[]} parts the bin's parts
   * @returns {string}
   */
  #suggestion(system, parts) {
    const words = groupParts(parts, this.kind.groups).flatMap((group) => group.parts)
      .map((part) => ({ part, found: part.find(system, this.#findContext()) }))
      .filter(({ found }) => found.length)
      .map(({ part, found }) => {
        const key = nameWordKeyOf(part, found, this.kind.nameWords);
        return key ? t(key) : part.nameWordText;
      })
      .filter(Boolean);
    return suggestedName(words, this.kind.nameNoun(system, (tagId) => getTagDefinition(tagId)?.label || '') || t(this._word('nameFallback')));
  }

  /**
   * Open the Workbench (a new draft each time). A user who may not create Items gets a warning instead, as the advanced
   * builder gives.
   * The kind's `redirect(seed)` is asked first: another create type whose kind is registered opens instead, with the same options.
   * @param {{ createType?: string, seed?: object, actor?: object|null, createOptions?: object, onCreated?: Function, placeholder?: string, position?: { left: number, top: number }, openGroups?: string[], status?: string, handOver?: boolean }} [options]
   *   `placeholder`, `position`, `openGroups`, `status` and `handOver` are internal: what the mode switch and a redirect hand over (the window opens in
   *   the other's place; `status` is the line it opens with; `handOver` says the seed is a whole draft, so the kind's `seed()` is not laid under it)
   */
  static open({ createType = DEFAULT_CREATE_TYPE, seed = {}, actor = null, createOptions = {}, onCreated = null, placeholder = '', position = null, openGroups = null, status = '', handOver = false } = {}) {
    if (!actor && !ensureCanCreateItems()) return null;
    const redirected = workbenchKind(createType)?.redirect?.(seed);
    const target = redirected && redirected !== createType && hasWorkbench(redirected) ? redirected : createType;
    const line = status || (target === createType ? '' : t('COG.Workbench.Redirected', { type: typeNameOf(target) }));
    return new COGWorkbenchApp({ createType: target, seed, actor, createOptions, onCreated, status: line, placeholder, openGroups, handOver, ...(position ? { position } : {}) }).render({ force: true });
  }

  /**
   * Who is looking, built once per render (`itemViewer`, 10.60 section 5.1): what a kind's `binGroups` reads and what the draft's lines
   * are described for. The author reads their own draft, so `drafting` is true (Question 4822 (a)).
   */
  #viewer() {
    return this.#renderViewer ?? itemViewer({ actor: this.actor, drafting: true });
  }

  /** The viewer of the latest render, rebuilt at the start of each. */
  #renderViewer = null;

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    if (this.ownResolver) this.resolver = worldSkillResolver();
    const host = this.host;
    // The sheet's own context over the draft: the Skill pills and the hands options the two partials read.
    Object.assign(context, { item: host, document: host, system: host.system, owner: true, editable: true, isDraft: true });
    this.#renderViewer = itemViewer({ actor: this.actor, drafting: true });
    await prepareItemContext(context, host, { viewer: this.#renderViewer });
    // The Workbench / Advanced switch, in the head of the bench (the footer has no other mode button).
    context.modes = [
      { id: 'workbench', label: t('COG.Workbench.Mode.Workbench'), pressed: true },
      { id: 'advanced', label: t('COG.Workbench.Mode.Advanced'), pressed: false, hint: t('COG.Workbench.Mode.AdvancedHint') }
    ];
    context.controlPartials = (this.controls?.partials ?? []).map((path) => ({ path }));
    const system = this.host.toObject().system ?? {};
    this.debuffs = debuffs(context);
    // The lists the kind's glue adds to the catalogs the parts read (`catalogs(context)`), laid over the base.
    this.glueCatalogs = this.controls?.catalogs?.(context) ?? {};
    this.tagGroups = context.rowEditors?.tagOptions ?? [];
    const parts = this.#parts();
    const suggestion = this.#suggestion(system, parts);
    const name = this.host.name.trim() || suggestion;
    const view = benchView(system, {
      kind: this.kind,
      parts,
      shape: shapeFor(system.tags, { createType: this.createType, system, fallback: this.kind.fallbackShape, tagShape: (tagId) => getTagDefinition(tagId)?.workbenchShape }),
      claimOrder: groupParts(parts, this.kind.groups).flatMap((group) => group.parts)
    });
    this.foundParts = view.instances.length;
    context.name = name;
    context.typedName = this.host.name;
    context.suggestedName = suggestion;
    // After the name: the debuff's condition readout and its missing-condition note read it.
    this.controls?.context(context, host, this);
    context.query = this.query;
    context.status = this.status;
    context.stageHint = t(this._word('stageHint'));
    context.startHint = t(this._word('startHint'));
    context.startFromShown = this.#startFromShown();
    const counts = Object.fromEntries(parts.map((part) => [part.id, view.instances.filter((i) => i.partId === part.id).length]));
    // The groups the bin lists for this viewer; the bench and the sentences still see every part of the type.
    const listed = this.kind.binGroups?.(this.#viewer()) ?? this.kind.groups;
    const order = this.kind.groups.filter((id) => listed.includes(id));
    context.binEmpty = !order.length;
    context.binEmptyText = t('COG.Workbench.BinEmpty');
    context.bin = groupParts(parts, order, this.kind.groups).map((group) => {
      const listed = group.parts.map((part) => {
        const label = t(part.labelKey, part.labelData);
        const hint = part.hintKey ? t(part.hintKey, part.labelData) : '';
        const search = `${label} ${hint} ${part.id}`;
        return { id: part.id, label, hint, search, colour: part.mark?.colour ?? '', condition: Boolean(part.conditionTag), count: counts[part.id], hidden: !partMatchesSearch(search, this.query) };
      });
      return { id: group.id, label: t(`COG.Workbench.Group.${group.id}`), parts: listed, hidden: listed.every((part) => part.hidden) };
    });
    this.#groupState(context);
    // One entry per drawn mark: the copies are placed along the part's slot, and the striking part is tinted under them.
    const strike = view.drawing.strike;
    const marks = view.instances.filter((instance) => instance.mark).map((instance) => ({
      path: instance.path,
      kind: instance.mark.kind,
      partial: markPartial(instance.mark.kind),
      colour: instance.mark.colour,
      tint: instance.slot === 'strike' ? strike : '',
      items: placeMarks(instance.points, instance.mark.kind)
    }));
    this.#sentenceContext(context, system, parts, view);
    context.bench = {
      shapeId: view.shapeId,
      viewBox: `${BOX.x} ${BOX.y} ${BOX.width} ${BOX.height}`,
      label: t(this._word('drawing'), { name }),
      // Drawn in this order: the weapon's body, its striking part, then what lies over it (a blade's fuller).
      layers: [
        ...view.drawing.body,
        { el: 'path', cls: view.drawing.strikeCls ?? 'steel', d: view.drawing.strike },
        ...view.drawing.over
      ],
      marks
    };
    return context;
  }

  /**
   * The bin's groups as collapsible sections (W3): how many parts each lists and how many of them are on the draft, and which are open.
   * The first listed group is open in a new window; what the author opens is kept in `openGroups`. While a search is typed a group
   * is open exactly when a part of it matches (`openGroups` is not changed); with the box empty each returns to the author's set.
   */
  #groupState(context) {
    const { bin } = context;
    this.openGroups ??= new Set(bin.slice(0, 1).map((group) => group.id));
    const searching = Boolean(this.query.trim());
    for (const group of bin) {
      group.onDraft = group.parts.reduce((sum, part) => sum + part.count, 0);
      group.open = searching ? !group.hidden : this.openGroups.has(group.id);
    }
    context.allOpen = bin.length > 0 && bin.every((group) => this.openGroups.has(group.id));
  }

  /** A group opened or closed by the author: kept (not while a search drives the groups). */
  #onGroupToggle = (event) => {
    const group = event.target;
    if (!this.openGroups || this.query.trim() || !group?.dataset?.group) return;
    if (group.hasAttribute('open')) this.openGroups.add(group.dataset.group); else this.openGroups.delete(group.dataset.group);
  };

  /**
   * The sentences beside the bench: the describer's lines (`summaryLines`, already in the sheet context) joined to the parts
   * found on the draft, the open row's card, and the GM's data view. The worth, the notes and the lines themselves come from
   * the same context the sheet reads; nothing is described or checked here.
   */
  #sentenceContext(context, system, parts, view) {
    const blocks = context.rowEditors?.blocks ?? [];
    // The kind's own lines go before the describer's; one at a path the describer also fills is dropped.
    const described = context.summaryLines ?? [];
    const own = (this.kind.lines?.(context, t) ?? []).filter((line) => !described.some((other) => other.rowPath === line.rowPath));
    const sentences = buildSentences({
      lines: [...own, ...described],
      instances: view.instances,
      parts,
      rowArrays: new Set(blocks.map((block) => block.arrayKey)),
      system,
      openPath: this.openPath,
      cards: this.controls?.cards ?? [],
      // The choices of each select list the blank vocabulary names (`blanks.mjs`).
      blankOptions: resolveBlankOptions(context, this, this.controls, blankListNames(parts)),
      words: { text: t, tagLabel: (tagId) => this.#tagLabel(tagId) }
    });
    this.sentenceTexts = new Map(sentences.filter((sentence) => sentence.isRow).map((sentence) => [sentence.path, sentence.text]));
    for (const sentence of sentences) {
      sentence.linkPathsText = sentence.linkPaths.join(' ');
      sentence.attrs = sentenceAttributes(this.controls, sentence, context);
      if (sentence.isCard) {
        // A card row of the glue: its card opens the glue's partial with the entry under this key.
        const card = (this.controls?.cards ?? []).find((candidate) => candidate.prefix === sentence.cardPrefix);
        const entry = sentence.open ? card?.entries(context)?.find((candidate) => String(candidate.key) === sentence.cardKey) : null;
        if (entry) sentence.cardRow = { partial: card.partial, entry };
        continue;
      }
      if (!sentence.isRow) continue;
      const block = blocks.find((candidate) => candidate.arrayKey === sentence.table);
      const row = block?.rows.find((candidate) => candidate.idx === sentence.index);
      // The sheet's own badges, so the note and the card cannot disagree about how a row's target condition is read.
      const notes = (row?.badges ?? []).filter((badge) => TARGET_BADGES.includes(badge.key)).map((badge) => t(badge.key));
      if (notes.length) sentence.note = notes.join(' ');
      if (sentence.open && row) sentence.card = { row, conditionHintKey: block.conditionHintKey };
    }
    context.sentences = sentences;
    context.cardTagOptions = context.rowEditors?.tagOptions ?? [];
    // The data view is the GM's: it is not in the context for a player at all.
    delete context.dataText;
    context.showData = Boolean(context.isGM) && this.showData;
    if (context.showData) context.dataText = JSON.stringify(this.host.toSpec(), null, 2);
  }

  /** @override The bin's parts can be dragged onto the bench with a pointer (a click does the same); sentences and marks link on hover. */
  async _onRender(context, options) {
    await super._onRender(context, options);
    this.#drawSearchChips();
    // `toggle` does not bubble, so each group is listened to (the same function each render, so none is bound twice).
    for (const group of this.element.querySelectorAll('.cog-wb-bin details[data-group]')) group.addEventListener('toggle', this.#onGroupToggle);
    if (this._partDragBoundTo === this.element) return;
    this._partDragBoundTo = this.element;
    // A part dropped on a sentence that takes conditions (`data-drop="clause"`) goes to that row, and on a sentence that is a part's
    // zone (`data-drop="part"`, the aura's lines) to that part; anywhere else on the bench it takes its default place.
    bindPartDrag(this.element, {
      onDrop: (partId, zone) => this.addPart(partId, zone?.dataset?.drop === 'clause' ? String(zone.dataset.rowPath ?? '') : '', {
        zone: zone?.dataset?.drop === 'part' ? String(zone.dataset.dropPart ?? '') : '',
        linePath: String(zone?.dataset?.rowPath ?? '')
      })
    });
    bindHoverLink(this.element);
  }

  /**
   * Add a part to the draft: its `add` returns the update, exactly what the sheet would have written. The status line says
   * what was added. A part already on the weapon is added again (a second flame is a second row); nothing is refused.
   * A condition chip writes nothing as a part: it goes on a row (`rowPath`, the sentence it was dropped on, else the most
   * recently added part that takes conditions). A part that makes no sense on this weapon is added with a note, never refused.
   * @param {string} partId
   * @param {string} [rowPath] the row a condition chip was dropped on
   * @param {{ zone?: string, linePath?: string }} [options] `zone`: the id of the part whose sentence the part was dropped on. That part's `drop` hook
   *   (the aura's, which takes an element, a debuff or a gem as what the aura does) answers; a part it does not take is added as anywhere else.
   *   `linePath`: the path of that sentence, the hook's third argument
   * @returns {Promise<boolean>} whether a part with that id was found
   */
  async addPart(partId, rowPath = '', { zone = '', linePath = '' } = {}) {
    // The window is drawn again and the chip the hint hangs from is replaced, so its mouse-leave never comes: close the hint now.
    globalThis.game?.tooltip?.deactivate?.();
    const part = this.#parts().find((candidate) => candidate.id === partId) ?? this.#searchPart(String(partId));
    if (!part) return false;
    this.#keepGroupOpen(part.id);
    const drop = zone ? this.#parts().find((candidate) => candidate.id === zone)?.drop?.(this.host.toObject().system ?? {}, part, linePath) ?? null : null;
    if (drop) {
      this.status = t(drop.key, drop.data);
      if (Object.keys(drop.update).length) await this.host.update(drop.update);
      else await this.render();
      return true;
    }
    if (part.conditionTag) return this.#addCondition(part, rowPath);
    const system = this.host.toObject().system ?? {};
    const catalogs = this.#catalogs();
    const note = part.addNote?.(system, catalogs) ?? '';
    this.status = [t('COG.Workbench.Added', { part: t(part.labelKey, part.labelData) }), note ? t(note) : ''].filter(Boolean).join(' ');
    await this.host.update(part.add(system, catalogs));
    // The row a part that takes conditions was written to is where the next condition chip lands.
    if (part.takesConditions) this.conditionTarget = part.find(this.host.toObject().system ?? {}, this.#findContext()).at(-1)?.path ?? '';
    return true;
  }

  /** A part added never collapses its group. */
  #keepGroupOpen(partId) {
    if (!this.openGroups) return;
    const group = groupParts(this.#parts(), this.kind.groups).find((candidate) => candidate.parts.some((part) => part.id === partId));
    if (group) this.openGroups.add(group.id);
  }

  /**
   * The other tags the search box lists as condition chips: the sheet's own tag list narrowed by what is typed, read in the roles of
   * the row a chip would land on (a damage row or the gem's attack row, else the first row array a condition can limit).
   */
  #searchResult() {
    const destination = this.#conditionDestination('');
    const table = destination ? destination.split('.')[1] : this.#conditionArrays()[0];
    return searchConditions({ groups: this.tagGroups, query: this.query, roles: rolesOfArray(table) });
  }

  /** Draw the search's chips into the bin's region (the window is not drawn again, so the search box keeps focus). */
  #drawSearchChips() {
    renderSearchChips(this.element?.querySelector('[data-search-chips]'), this.#searchResult(), {
      title: t('COG.Workbench.SearchOther'),
      more: (count) => t('COG.Workbench.SearchMore', { count })
    });
  }

  /**
   * A chip the search listed, as a part that takes a condition: the tag is checked against the tag list, so only a registered
   * tag is taken from the page. A chip is written like a curated one (`#addCondition`), by the same either, and, except rule.
   * @param {string} partId `condition-search.<stored tag>`
   * @returns {object|null}
   */
  #searchPart(partId) {
    if (!partId.startsWith(SEARCH_PART_PREFIX)) return null;
    const stored = partId.slice(SEARCH_PART_PREFIX.length);
    if (!getTagDefinition(splitRoleTag(stored)?.tag ?? stored)) return null;
    return { id: partId, conditionTag: stored, labelKey: 'COG.Workbench.Part.Condition.Label', labelData: { name: this.#tagLabel(stored) } };
  }

  /** What a part's `find` is told besides the draft (as `benchView` tells it). */
  #findContext() {
    return { conditionArrays: this.kind.conditionArrays, createType: this.createType };
  }

  /** The row arrays a condition chip can limit in this window. */
  #conditionArrays() {
    return this.kind.conditionArrays ?? CONDITION_ROW_ARRAYS;
  }

  /** The path of a row a condition can go on (`system.<array>.<index>`) when it exists in the draft, else ''. */
  #conditionRow(path) {
    const [root, table, index, ...rest] = String(path ?? '').split('.');
    const rows = this.host.toObject().system?.[table];
    return root === 'system' && !rest.length && this.#conditionArrays().includes(table) && Array.isArray(rows) && rows[Number(index)] ? path : '';
  }

  /** The row a chip lands on: the one named, else the last row added that takes conditions, else the last such row on the weapon. */
  #conditionDestination(rowPath) {
    const named = this.#conditionRow(rowPath) || this.#conditionRow(this.conditionTarget);
    if (named) return named;
    const system = this.host.toObject().system ?? {};
    return this.#parts().filter((part) => part.takesConditions).flatMap((part) => part.find(system, this.#findContext()).map((found) => found.path))
      .filter((path) => this.#conditionRow(path)).at(-1) ?? '';
  }

  /** The row's condition query as stored (a copy), empty lists when it has none. */
  #conditionOf(rowPath) {
    const [, table, index] = rowPath.split('.');
    const query = this.host.toObject().system?.[table]?.[Number(index)]?.condition;
    return { all: [...(query?.all ?? [])], any: [...(query?.any ?? [])], none: [...(query?.none ?? [])] };
  }

  /** Write a plan's steps through the sheet's own tag-query actions, so what is stored is what the sheet would write; the window is drawn once. */
  async #applyConditionOps(rowPath, ops) {
    const path = `${rowPath}.condition`;
    await this.#drawOnce(async () => {
      for (const { op, bucket, tag } of ops) {
        if (op === 'add') await addQueryTag(this.host, path, bucket, tag);
        else await removeQueryTag(this.host, path, bucket, tag);
      }
    });
  }

  /** What the status line says about a condition change: which condition, on which sentence, and the note when one applies. */
  #conditionStatus(key, tagId, rowPath, note = '') {
    const row = this.sentenceTexts.get(rowPath) || t('COG.Workbench.Condition.ThisRow');
    return [t(key, { condition: this.#tagLabel(tagId), row }), note === 'foreignAny' ? t('COG.Workbench.Condition.ForeignAny') : ''].filter(Boolean).join(' ');
  }

  /** Put a condition chip's tag on a row, in the list the rule picks (design 4.4). */
  async #addCondition(part, rowPath) {
    const destination = this.#conditionDestination(rowPath);
    if (!destination) {
      this.status = t(this._word('noTarget'));
      await this.render();
      return true;
    }
    // A creature chip is read in the other party's role of the row's array (`subject.` on a damage row, `attacker.` on a defense row).
    const tag = conditionTagOn(part.conditionTag, destination.split('.')[1]);
    if (!tag) {
      this.status = t(this._word('noTarget'));
      await this.render();
      return true;
    }
    const plan = planCondition(this.#conditionOf(destination), tag);
    this.status = this.#conditionStatus('COG.Workbench.Condition.Added', tag, destination, plan.note);
    this.conditionTarget = destination;
    await this.#applyConditionOps(destination, plan.ops);
    return true;
  }

  /**
   * Replace the draft with a copy of an existing weapon (Question 2990 (a), design D10): its data without its identifier,
   * play state or enchantments, and not its name (a name typed here is kept). Nothing is written to the source.
   * @param {object} data the picked weapon's creation data
   * @returns {Promise<boolean>} whether `data` was a weapon and the draft was replaced
   */
  async startFrom(data) {
    const seed = startingSeed(data, data?.type, this.kind);
    if (!seed) {
      this.status = t(this._word('startNotItem'));
      await this.render();
      return false;
    }
    const typed = this.host.name.trim() ? { name: this.host.name } : {};
    // A copy the kind says belongs to another create type opens that type's window with it (G6).
    const other = this.kind.redirect?.({ ...seed, ...typed });
    if (other && other !== this.createType && hasWorkbench(other)) {
      await this.reopenAs(other, { seed: { ...seed, ...typed }, status: t('COG.Workbench.Redirected', { type: typeNameOf(other) }) });
      return true;
    }
    this.seed = { ...seed, ...typed };
    this.host = this.#newHost(this.seed);
    this.openPath = '';
    this.conditionTarget = '';
    this.status = t(this._word('startStarted'), { name: String(data.name ?? '') });
    await this.render();
    return true;
  }

  /**
   * An Item dropped on the bench. Where the sheet already gives the drop a meaning (a zone of the draft window, or a route of
   * `itemDropRoute`) the sheet's rule runs; otherwise an Item the kind's `startFrom.accepts` is a "Start from": at once on an
   * untouched draft, after a confirm on one with parts or a typed name (declining changes nothing). Any other drop routes as before.
   * @override
   */
  async _onDropItem(event, item) {
    const data = item?.toObject?.() ?? item;
    const zone = event?.target?.closest?.('[data-deity-drop]');
    if (zone || itemDropRoute(this.host, data)) return super._onDropItem(event, item);
    if (!this.kind.startFrom.accepts(data)) {
      // An item this bench cannot start from (an armour on the weapon bench) is not used; say so instead of ignoring it.
      this.status = t(this._word('startNotItem'));
      await this.render();
      return super._onDropItem(event, item);
    }
    if (this.#touched()) {
      const name = String(data.name ?? '');
      const yes = await globalThis.foundry.applications.api.DialogV2.confirm({
        window: { title: t('COG.Workbench.Start.ReplaceTitle') },
        content: `<p>${escapeAttr(t('COG.Workbench.Start.Replace', { name }))}</p>`,
        modal: true
      });
      if (!yes) {
        this.status = t('COG.Workbench.Start.Kept');
        await this.render();
        return null;
      }
    }
    return this.startFrom(data);
  }

  /** "Start from one like it": the item library in pick mode over weapons, the Weapon Bench set first; a pick starts the draft and closes the library. */
  static async #onStartFrom() {
    const open = COGWorkbenchApp.libraryOpeners[this.kind.startFrom.library];
    if (!open) return;
    let picker = null;
    picker = await open({
      ...this.kind.startFrom.options,
      onPick: async (data) => {
        if (await this.startFrom(data)) await picker?.close();
      }
    });
  }

  /** A click on a part in the bin (a drag that ended on the bench has already added it). */
  static async #onAddPart(event, target) {
    if (target.dataset.dragged) { delete target.dataset.dragged; return; }
    await this.addPart(target.dataset.partId);
  }

  /** A click on a row's sentence opens its card under it, or closes it when it is the open one. */
  static #onOpenRow(event, target) {
    const path = String(target.dataset.path ?? '');
    this.openPath = this.openPath === path ? '' : path;
    return this.render();
  }

  /** The x of a row's sentence: the sheet's own `deleteRow` (through this window's wrapper), with the status line. */
  static async #onRemoveRow(event, target) {
    this.status = t('COG.Workbench.Sentences.Removed');
    await COGWorkbenchApp.#onDeleteRow.call(this, event, target);
  }

  /**
   * The x of a card row (`cards` of the glue): the card's own `remove` writes the undo. An array card shifts the entries after it, so
   * the open card closes; a keyed card closes only when it was the one removed.
   */
  static async #onRemoveCard(event, target) {
    const path = String(target.dataset.path ?? '');
    const card = (this.controls?.cards ?? []).find((candidate) => path.startsWith(candidate.prefix));
    if (!card) return;
    const system = this.host.toObject().system ?? {};
    const keyed = !Array.isArray(getPath({ system }, card.prefix.slice(0, -1)));
    this.status = t('COG.Workbench.Sentences.Removed');
    if (!keyed || this.openPath === path) this.openPath = '';
    await this.host.update(card.remove(system, path));
  }

  /**
   * A row deleted, from the sentence's x or from the open card: the sheet's own `deleteRow`, then the row paths this window
   * keeps (the open card and the condition target) follow their rows. Rows after the deleted one have moved up by one; a
   * path that named the deleted row itself is dropped.
   */
  static async #onDeleteRow(event, target) {
    const table = String(target.dataset.rowTable ?? '');
    const index = Number(target.dataset.index);
    const rows = this.host.toObject().system?.[table];
    const found = Array.isArray(rows) && Number.isInteger(index) && index >= 0 && index < rows.length;
    await draftEditActionsOf().deleteRow.call(this, event, target);
    if (!found) return;
    this.openPath = rowPathAfterDelete(this.openPath, table, index);
    this.conditionTarget = rowPathAfterDelete(this.conditionTarget, table, index);
  }

  /** A control of the current kind (`data-kind-action`): only this window's own kind is asked, so two kinds' actions cannot collide. */
  static async #onKindAction(event, target) {
    const action = this.controls?.actions?.[String(target.dataset.kindAction ?? '')];
    if (typeof action === 'function') await action(this, event, target);
  }

  /** The x of a part found in a field of the draft (not a row): the part's own `remove` writes the undo (for the place it was found at). */
  static async #onRemovePart(event, target) {
    const part = this.#parts().find((candidate) => candidate.id === target.dataset.partId);
    if (typeof part?.remove !== 'function') return;
    this.status = t('COG.Workbench.Sentences.Removed');
    await this.host.update(part.remove(this.host.toObject().system ?? {}, String(target.dataset.path ?? '')));
  }

  /** A click on a condition chip on a sentence: "and" / "either" becomes "except", and back. */
  static async #onFlipCondition(event, target) {
    const rowPath = String(target.dataset.rowPath ?? '');
    const tag = String(target.dataset.tag ?? '');
    if (!this.#conditionRow(rowPath) || !tag) return;
    const plan = planFlip(this.#conditionOf(rowPath), tag);
    this.status = this.#conditionStatus('COG.Workbench.Condition.Flipped', tag, rowPath);
    await this.#applyConditionOps(rowPath, plan.ops);
  }

  /** The x of a condition chip: the tag leaves its list through the sheet's own `removeQueryTag`. */
  static async #onRemoveCondition(event, target) {
    const rowPath = String(target.dataset.rowPath ?? '');
    if (!this.#conditionRow(rowPath)) return;
    this.status = this.#conditionStatus('COG.Workbench.Condition.Removed', String(target.dataset.tag ?? ''), rowPath);
    await this.#drawOnce(() => removeQueryTag(this.host, `${rowPath}.condition`, String(target.dataset.bucket ?? ''), String(target.dataset.tag ?? '')));
  }

  /**
   * A blank beside a sentence changed: the part that owns it (`data-for-part`) writes it, converted as the blank vocabulary says
   * (`blanks.mjs`): the part's own `setBlank` for a blank it stores its own way (an on-hit debuff's moment moves it between
   * lists), else the one field of the draft the blank edits (`data-path`, a `system.` path).
   */
  static async #onSetBlank(event, target) {
    const path = String(target.dataset.path ?? '');
    if (!path.startsWith('system.')) return;
    const part = this.#parts().find((candidate) => candidate.id === target.dataset.forPart) ?? null;
    const update = writeBlank(part, this.host.toObject().system ?? {}, String(target.dataset.at ?? path), String(target.dataset.key ?? ''), target.value, path, this.#catalogs());
    if (Object.keys(update).length) await this.host.update(update);
  }

  /**
   * Narrow the options of a `pick` blank as the author types in its filter box. The options are hidden in place, not re-drawn, so
   * the box keeps focus; the chosen option always stays.
   */
  static #onFilterPick(event, target) {
    const select = target.closest('[data-pick]')?.querySelector('select');
    if (!select) return;
    for (const option of select.querySelectorAll('option')) {
      option.toggleAttribute('hidden', option.value !== '' && !option.selected && !partMatchesSearch(`${option.textContent} ${option.value}`, target.value));
    }
    for (const group of select.querySelectorAll('optgroup')) {
      group.toggleAttribute('hidden', ![...group.querySelectorAll('option')].some((option) => !option.hasAttribute('hidden')));
    }
  }

  /** The GM's data view: the draft's spec as text, off by default. */
  static #onToggleData() {
    if (!globalThis.game?.user?.isGM) return undefined;
    this.showData = !this.showData;
    return this.render();
  }

  /**
   * Narrow the bin as the author types. The list is hidden in place, not re-drawn, so the search box keeps focus; the
   * query is kept for the next draw.
   */
  static #onSearchParts(event, target) {
    this.query = String(target.value ?? '');
    for (const part of this.element.querySelectorAll('.cog-wb-bin [data-group] [data-part-id]')) {
      part.toggleAttribute('hidden', !partMatchesSearch(part.dataset.search, this.query));
    }
    for (const group of this.element.querySelectorAll('[data-group]')) {
      const matches = [...group.querySelectorAll('[data-part-id]')].some((part) => !part.hasAttribute('hidden'));
      group.toggleAttribute('hidden', !matches);
      // A typed search opens exactly the groups with a match; an empty box returns each to the author's set.
      group.toggleAttribute('open', this.query.trim() ? matches : Boolean(this.openGroups?.has(group.dataset.group)));
    }
    this.#drawSearchChips();
  }

  /** "Open all" opens every group; when every group is open it closes them all. */
  static #onToggleAllGroups() {
    const ids = [...this.element.querySelectorAll('.cog-wb-bin details[data-group]')].map((group) => group.dataset.group);
    const allOpen = ids.length > 0 && ids.every((id) => this.openGroups?.has(id));
    this.openGroups = allOpen ? new Set() : new Set(ids);
    return this.render();
  }

  /**
   * The mode switch: Advanced hands the draft to the advanced builder, which opens where this window is (the pressed Workbench does nothing).
   * What goes along: the draft as `toSpec()`, the actor, create options and callback, the suggested name (as the builder's placeholder)
   * and the bin's open groups (the builder keeps them for the way back).
   */
  static async #onSwitchMode(event, target) {
    if (String(target.dataset.mode ?? '') !== 'advanced') return;
    const options = { kind: this.kind.setupKind ?? this.createType, ...this.#handOver() };
    await this.close();
    await COGItemBuilderApp.open(options);
  }

  /**
   * What this window hands to another window (the one builder of it, for the mode switch and a redirect): the draft as a seed
   * (`toSpec()`, or the `seed` given), the actor, create options and callback, the suggested name as the placeholder, the place
   * the window is at and the bin's open groups.
   * @param {{ seed?: object, placeholder?: string }} [what] `placeholder` is the name the other
   *   window carries until one is typed (the suggestion by default; '' for a draft that is another item)
   */
  #handOver({ seed = this.host.toSpec(), placeholder = this.#suggestion(this.host.toObject().system ?? {}, this.#parts()) } = {}) {
    const { left, top } = this.position ?? {};
    return {
      seed, actor: this.actor, createOptions: this.createOptions, onCreated: this.onCreated,
      placeholder,
      ...(Number.isFinite(left) && Number.isFinite(top) ? { position: { left, top } } : {}),
      ...(this.openGroups ? { openGroups: [...this.openGroups] } : {})
    };
  }

  /**
   * Close this window and open another create type's Workbench in its place, with the draft whole: `toSpec()` (or the `seed` given),
   * the actor, create options, callback and place of this window, as `#handOver` builds them (the one hand-over the mode switch uses
   * too). Not carried: the open groups (the bins differ, so the new window opens its first), the open card, the search text. The
   * suggested name is not carried either: the new window's follows its own noun. A loot window calls it when the loot type changes
   * (10.60 section 6.2.1); "Start from" calls it for a copy another window takes.
   * @param {string} createType the create type whose window opens
   * @param {{ seed?: object, status?: string }} [what] `seed` replaces the draft (a copy that starts another item); `status` is the line the window opens with
   */
  async reopenAs(createType, { seed = this.host.toSpec(), status = '' } = {}) {
    const { openGroups, ...handOver } = this.#handOver({ seed, placeholder: '' });
    await this.close();
    await COGWorkbenchApp.open({ createType, ...handOver, status, handOver: true });
  }

  static async #onCancel() {
    await this.close();
  }

  /**
   * Create the weapon through `createFromSpec` (it asks "Create anyway?" when something is broken). The window stays open
   * when that is declined.
   */
  static async #onCreate() {
    // `toSpec()` leaves a blank name out; the suggestion is what the author saw in the name box, so Create uses it.
    const spec = this.host.toSpec();
    if (!spec.name) spec.name = this.#suggestion(this.host.toObject().system ?? {}, this.#parts());
    const created = await createFromSpec(this.createType, spec, { actor: this.actor, options: this.createOptions });
    if (!created) return;
    await this.onCreated?.(created);
    await this.close();
  }
}

// The advanced builder's weapon pages reach the Workbench through this hook: the builder cannot import this module
// (this one imports the builder, and the two would form an import cycle).
COGItemBuilderApp.workbenchOpener = (options) => COGWorkbenchApp.open(options);
