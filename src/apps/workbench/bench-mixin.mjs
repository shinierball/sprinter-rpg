/**
 * Sprinter RPG: the document-free half of a Workbench window (10.62b). See `WorkbenchMixin`.
 */
import { localiseKey as t } from '../../utils/lang-text.mjs';
import { addCreatorFooter, cancelCreator, committing } from '../../utils/ui/creator-footer.mjs';
import { configuredDamageTypes } from '../../utils/ui/field-options.mjs';
import { getTagDefinition } from '../../data/tag-definitions.mjs';
import { splitRoleTag } from '../../data/tag-vocabulary.mjs';
import { benchView } from '../../data/workbench/bench-view.mjs';
import { groupParts, nameWordKeyOf, partMatchesSearch, suggestedName } from '../../data/workbench/bin.mjs';
import { BOX } from '../../data/workbench/geometry.mjs';
import { placeMarks, markPartial } from '../../data/workbench/marks.mjs';
import { shapeFor, workbenchParts } from '../../data/workbench/registry.mjs';
import { writeBlank } from '../../data/workbench/blanks.mjs';
import { buildSentences } from '../../data/workbench/sentences.mjs';
import { sentenceAttributes } from './kinds.mjs';
import { resolveBlankOptions, blankListNames } from './blank-options.mjs';
import { bindPartDrag } from './part-drag.mjs';
import { bindHoverLink } from './hover-link.mjs';

/** A part's note as status text: a lang key, or `{ key, data }` when its sentence has blanks to fill (the area a Rank break switches on); '' for none. */
const noteLine = (note) => (note && typeof note === 'object' ? t(note.key, note.data) : (note ? t(note) : ''));

/** The sheet's info badges that say how a target condition is read (against each target, or the first one): a sentence shows them as a note. */
const TARGET_BADGES = Object.freeze(['COG.Rows.Badge.FirstTarget', 'COG.Rows.Badge.PerTarget']);

/** The window's words for a kind that gives none of its own (the weapon's): a kind's `words` replaces any of these keys (10.57h G3). */
const DEFAULT_WORDS = Object.freeze({
  title: 'COG.Workbench.Title',
  stageHint: 'COG.Workbench.StageHint',
  startHint: 'COG.Workbench.Start.Hint',
  startStarted: 'COG.Workbench.Start.Started',
  startNotItem: 'COG.Workbench.Start.NotWeapon',
  noTarget: 'COG.Workbench.Condition.NoTarget',
  drawing: 'COG.Workbench.Drawing',
  nameFallback: 'COG.Workbench.NameFallback',
  remove: 'COG.Workbench.Sentences.Remove',
  removed: 'COG.Workbench.Sentences.Removed',
  controls: 'COG.Workbench.Controls'
});

/** What a kind that gives `words` but not these three reads as: neutral, never the weapon's. */
const NEUTRAL_WORDS = Object.freeze({
  remove: 'COG.Workbench.Sentences.RemoveHere',
  removed: 'COG.Workbench.Sentences.RemovedHere',
  controls: 'COG.Workbench.ControlsHere'
});

/**
 * `WorkbenchMixin(Base)` is the document-free half of a Workbench window (10.62b). It holds what
 * a bench does whatever it drafts: the bin (groups, search, drag, open groups), the drawing, the sentence join and blanks, part add and
 * remove, the status line, the suggested name, the mode-switch context and "Start from" through `libraryOpeners`. What reads a document
 * is a hook the class supplies:
 *
 *   `_draftSystem()`, `_writeDraft(update)`, `_documentContext(context)`, `_sentenceLines(context)`, `_rowArrays(context)`,
 *   `async _create()`, `async _switchToAdvanced(handOver)`, `_typedName()`, `_viewer()`
 *
 * and three that have a default for a window with no conditions: `_addCondition(part, rowPath)`, `_searchPart(partId)` and `_drawSearchChips()`.
 * The class also sets `kind`, `createType`, `controls` and `host` (the draft host, with `name`, `system`, `update` and `toSpec`) itself, and
 * `startFrom(data)` (a "Start from" pick). The class's own `PARTS` names the template and the partials below it.
 * Applied as `class X extends WorkbenchMixin(COGDraftFormApp)`. A `#private` member both halves need is `_`-prefixed here.
 * @template {typeof import('../tool-app.mjs').COGToolApp} T
 * @param {T} Base
 */
export function WorkbenchMixin(Base) {
  return class WorkbenchWindow extends Base {
    /** The lang key of the "Advanced" switch's hint; a window whose draft is not an item names its own. */
    static ADVANCED_HINT = 'COG.Workbench.Mode.AdvancedHint';

    static DEFAULT_OPTIONS = {
      actions: {
        addPart: WorkbenchWindow.#onAddPart,
        searchParts: WorkbenchWindow.#onSearchParts,
        filterPick: WorkbenchWindow.#onFilterPick,
        openRow: WorkbenchWindow.#onOpenRow,
        removePart: WorkbenchWindow.#onRemovePart,
        kindAction: WorkbenchWindow.#onKindAction,
        setBlank: WorkbenchWindow.#onSetBlank,
        toggleData: WorkbenchWindow.#onToggleData,
        startFrom: WorkbenchWindow.#onStartFrom,
        switchMode: WorkbenchWindow.#onSwitchMode,
        toggleAllGroups: WorkbenchWindow.#onToggleAllGroups,
        cancelCreator,
        create: committing(WorkbenchWindow.#onCreate)
      }
    };

    /** By library name (a kind's `startFrom.library`), the function that opens that library with the options given and returns its window; set by `src/hooks/handlebars.mjs` (the libraries import this window's neighbours, so this file cannot import them). */
    static libraryOpeners = {};

    /**
     * @param {{ status?: string, openGroups?: string[] }} [options] `status` is the line the status area opens with; `openGroups` (the mode
     *   switch's hand-over) the bin's open group ids
     */
    constructor(options = {}) {
      super(options);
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
      const own = this.kind?.words;
      return own?.[name] ?? (own ? NEUTRAL_WORDS[name] : undefined) ?? DEFAULT_WORDS[name];
    }

    /** @override The window's title is the kind's word. */
    get title() {
      return t(this._word('title'));
    }

    /** Whether the "Start from" button is drawn: only for a kind with a library to open. */
    _startFromShown() {
      return Boolean(this.constructor.libraryOpeners[this.kind.startFrom.library]);
    }

    /** The catalogs the parts read (`ctx` of `add`, `addNote` and the families): a homebrew damage type or debuff has a part of its own. */
    _catalogs() {
      return { damageTypes: configuredDamageTypes(), debuffs: this.debuffs, createType: this.createType, ...this.glueCatalogs };
    }

    /** The parts of this create type. */
    _parts() {
      return workbenchParts(this.createType, this._catalogs());
    }

    /** The name a stored condition tag is shown by: its registered label, with any role prefix left off. */
    _tagLabel(tagId) {
      return getTagDefinition(splitRoleTag(tagId)?.tag ?? tagId)?.label || tagId;
    }

    /** What a part's `find` is told besides the draft (as `benchView` tells it). */
    _findContext() {
      return { conditionArrays: this.kind.conditionArrays, createType: this.createType };
    }

    /**
     * The name suggested for the draft: the adjectives of the parts on it, then its noun ("Flaming Two-Handed Axe").
     * Authoring-time text, shown as the name input's placeholder; Create uses it when no name was typed.
     * @param {object} system the draft's `system`
     * @param {object[]} parts the bin's parts
     * @returns {string}
     */
    _suggestion(system, parts) {
      const words = groupParts(parts, this.kind.groups).flatMap((group) => group.parts)
        .map((part) => ({ part, found: part.find(system, this._findContext()) }))
        .filter(({ found }) => found.length)
        .map(({ part, found }) => {
          const key = nameWordKeyOf(part, found, this.kind.nameWords);
          return key ? t(key) : part.nameWordText;
        })
        .filter(Boolean);
      return suggestedName(words, this.kind.nameNoun(system, (tagId) => getTagDefinition(tagId)?.label || '') || t(this._word('nameFallback')));
    }

    /** Who is looking, for a kind's glue (the trap's strip reads the viewer's crawler and trap-making Skill). */
    get viewer() {
      return this._viewer();
    }

    /** @override */
    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      await this._documentContext(context);
      // The Workbench / Advanced switch, in the head of the bench (the footer has no other mode button).
      context.modes = [
        { id: 'workbench', label: t('COG.Workbench.Mode.Workbench'), pressed: true },
        { id: 'advanced', label: t('COG.Workbench.Mode.Advanced'), pressed: false, hint: t(this.constructor.ADVANCED_HINT) }
      ];
      context.controlPartials = (this.controls?.partials ?? []).map((path) => ({ path }));
      const system = this._draftSystem();
      const parts = this._parts();
      const suggestion = this._suggestion(system, parts);
      const name = this._typedName().trim() || suggestion;
      const view = benchView(system, {
        kind: this.kind,
        parts,
        shape: shapeFor(system.tags, { createType: this.createType, system, fallback: this.kind.fallbackShape, tagShape: (tagId) => getTagDefinition(tagId)?.workbenchShape }),
        claimOrder: groupParts(parts, this.kind.groups).flatMap((group) => group.parts)
      });
      this.foundParts = view.instances.length;
      context.name = name;
      context.typedName = this._typedName();
      context.suggestedName = suggestion;
      // After the name: the debuff's condition readout and its missing-condition note read it.
      this.controls?.context(context, this.host, this);
      context.query = this.query;
      context.status = this.status;
      context.stageHint = t(this._word('stageHint'));
      context.removeLabel = t(this._word('remove'));
      context.controlsLabel = t(this._word('controls'));
      context.startHint = t(this._word('startHint'));
      context.startFromShown = this._startFromShown();
      const counts = Object.fromEntries(parts.map((part) => [part.id, view.instances.filter((i) => i.partId === part.id).length]));
      // The groups the bin lists for this viewer; the bench and the sentences still see every part of the type.
      const listed = this.kind.binGroups?.(this._viewer()) ?? this.kind.groups;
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
        label: t(this._word('drawing'), { ...view.options, name }),
        // Drawn in this order: the weapon's body, its striking part, then what lies over it (a blade's fuller).
        layers: [
          ...view.drawing.body,
          { el: 'path', cls: view.drawing.strikeCls ?? 'steel', d: view.drawing.strike },
          ...view.drawing.over
        ],
        marks
      };
      return addCreatorFooter(context, () => ({ primary: { action: 'create', label: t('COG.Workbench.Create'), icon: 'fa-solid fa-check' } }));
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
     * The sentences beside the bench: the describer's lines (`_sentenceLines`) joined to the parts found on the draft, the open row's
     * card, and the GM's data view. The worth, the notes and the lines themselves come from the same context the sheet reads; nothing is
     * described or checked here.
     */
    #sentenceContext(context, system, parts, view) {
      const blocks = context.rowEditors?.blocks ?? [];
      const sentences = buildSentences({
        lines: this._sentenceLines(context),
        instances: view.instances,
        parts,
        rowArrays: this._rowArrays(context),
        system,
        openPath: this.openPath,
        cards: this.controls?.cards ?? [],
        // The choices of each select list the blank vocabulary names (`blanks.mjs`).
        blankOptions: resolveBlankOptions(context, this, this.controls, blankListNames(parts)),
        words: { text: t, tagLabel: (tagId) => this._tagLabel(tagId) }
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
      this._drawSearchChips();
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

    /** Draw the search's chips into the bin's region. A window with no condition chips draws none. */
    _drawSearchChips() {}

    /** A chip the search listed, as a part (the search's condition chips); a window with none finds none. */
    _searchPart() {
      return null;
    }

    /** Put a condition chip's tag on a row; a window with no conditions writes nothing and says it handled the part. */
    async _addCondition() {
      return true;
    }

    /**
     * Add a part to the draft: its `add` returns the update, exactly what the sheet would have written. The status line says
     * what was added. A part already on the draft is added again (a second flame is a second row); nothing is refused.
     * A condition chip writes nothing as a part: it goes on a row (`rowPath`, the sentence it was dropped on, else the most
     * recently added part that takes conditions). A part that makes no sense on this draft is added with a note, never refused.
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
      const part = this._parts().find((candidate) => candidate.id === partId) ?? this._searchPart(String(partId));
      if (!part) return false;
      this.#keepGroupOpen(part.id);
      const drop = zone ? this._parts().find((candidate) => candidate.id === zone)?.drop?.(this._draftSystem(), part, linePath, this._catalogs()) ?? null : null;
      if (drop) {
        this.status = t(drop.key, drop.data);
        if (Object.keys(drop.update).length) await this._writeDraft(drop.update);
        else await this.render();
        return true;
      }
      if (part.conditionTag) return this._addCondition(part, rowPath);
      const system = this._draftSystem();
      const catalogs = this._catalogs();
      // A note is a lang key, or `{ key, data }` when its sentence has blanks to fill (the area a Rank break switches on).
      const noteText = noteLine(part.addNote?.(system, catalogs));
      this.status = [t('COG.Workbench.Added', { part: t(part.labelKey, part.labelData) }), noteText].filter(Boolean).join(' ');
      await this._writeDraft(part.add(system, catalogs));
      // The row a part that takes conditions was written to is where the next condition chip lands.
      if (part.takesConditions) this.conditionTarget = part.find(this._draftSystem(), this._findContext()).at(-1)?.path ?? '';
      return true;
    }

    /** A part added never collapses its group. */
    #keepGroupOpen(partId) {
      if (!this.openGroups) return;
      const group = groupParts(this._parts(), this.kind.groups).find((candidate) => candidate.parts.some((part) => part.id === partId));
      if (group) this.openGroups.add(group.id);
    }

    /** The options "Start from" opens its library with: the kind's `optionsFor(draft system)` when it has one, else its fixed `options`. */
    _startFromOptions() {
      const { optionsFor, options } = this.kind.startFrom;
      return optionsFor ? optionsFor(this._draftSystem()) : options;
    }

    /** "Start from one like it": the item library in pick mode over weapons, the Weapon Bench set first; a pick starts the draft and closes the library. */
    static async #onStartFrom() {
      const open = this.constructor.libraryOpeners[this.kind.startFrom.library];
      if (!open) return;
      let picker = null;
      picker = await open({
        ...this._startFromOptions(),
        pickLabel: t('COG.Library.StartFromThis'),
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

    /** A control of the current kind (`data-kind-action`): only this window's own kind is asked, so two kinds' actions cannot collide. */
    static async #onKindAction(event, target) {
      const action = this.controls?.actions?.[String(target.dataset.kindAction ?? '')];
      if (typeof action === 'function') await action(this, event, target);
    }

    /** The x of a part found in a field of the draft (not a row): the part's own `remove` writes the undo (for the place it was found at). */
    static async #onRemovePart(event, target) {
      const part = this._parts().find((candidate) => candidate.id === target.dataset.partId);
      if (typeof part?.remove !== 'function') return;
      this.status = t(this._word('removed'));
      await this._writeDraft(part.remove(this._draftSystem(), String(target.dataset.path ?? '')));
    }

    /**
     * A blank beside a sentence changed: the part that owns it (`data-for-part`) writes it, converted as the blank vocabulary says
     * (`blanks.mjs`): the part's own `setBlank` for a blank it stores its own way (an on-hit debuff's moment moves it between
     * lists), else the one field of the draft the blank edits (`data-path`, a `system.` path).
     */
    static async #onSetBlank(event, target) {
      const path = String(target.dataset.path ?? '');
      if (!path.startsWith('system.')) return;
      const part = this._parts().find((candidate) => candidate.id === target.dataset.forPart) ?? null;
      const update = writeBlank(part, this._draftSystem(), String(target.dataset.at ?? path), String(target.dataset.key ?? ''), target.value, path, this._catalogs(), (note) => { this.status = noteLine(note); });
      if (Object.keys(update).length) await this._writeDraft(update);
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
      this._drawSearchChips();
    }

    /** "Open all" opens every group; when every group is open it closes them all. */
    static #onToggleAllGroups() {
      const ids = [...this.element.querySelectorAll('.cog-wb-bin details[data-group]')].map((group) => group.dataset.group);
      const allOpen = ids.length > 0 && ids.every((id) => this.openGroups?.has(id));
      this.openGroups = allOpen ? new Set() : new Set(ids);
      return this.render();
    }

    /** The mode switch: Advanced hands the draft over (`_switchToAdvanced`), which opens where this window is (the pressed Workbench does nothing). */
    static async #onSwitchMode(event, target) {
      if (String(target.dataset.mode ?? '') !== 'advanced') return;
      await this._switchToAdvanced(this._handOver());
    }

    /**
     * What this window hands to another window (the one builder of it, for the mode switch and a redirect): the draft as a seed
     * (`toSpec()`, or the `seed` given), the actor, create options and callback, the suggested name as the placeholder, the place
     * the window is at and the bin's open groups.
     * @param {{ seed?: object, placeholder?: string }} [what] `placeholder` is the name the other
     *   window carries until one is typed (the suggestion by default; '' for a draft that is another item)
     */
    _handOver({ seed = this.host.toSpec(), placeholder = this._suggestion(this._draftSystem(), this._parts()) } = {}) {
      const { left, top } = this.position ?? {};
      return {
        seed, actor: this.actor, createOptions: this.createOptions, onCreated: this.onCreated,
        placeholder,
        ...(Number.isFinite(left) && Number.isFinite(top) ? { position: { left, top } } : {}),
        ...(this.openGroups ? { openGroups: [...this.openGroups] } : {})
      };
    }

    static async #onCreate() {
      await this._create();
    }
  };
}
