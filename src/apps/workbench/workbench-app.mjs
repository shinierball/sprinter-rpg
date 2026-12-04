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
import { worldSkillResolver } from '../../utils/skill/weapon-skill-options.mjs';
import { configuredDamageTypes } from '../../utils/ui/field-options.mjs';
import { getTagDefinition } from '../../data/tag-definitions.mjs';
import { splitRoleTag } from '../../data/tag-vocabulary.mjs';
import { rolesOfArray } from '../../sheets/item/context-query.mjs';
import { identifierEntries } from '../../sheets/item/context-pick-list.mjs';
import { addQueryTag, removeQueryTag } from '../../sheets/item/actions-tags.mjs';
import { CONDITION_ROW_ARRAYS, SEARCH_PART_PREFIX, planCondition, planFlip, searchConditions } from '../../data/workbench/conditions.mjs';
import { benchView } from '../../data/workbench/bench-view.mjs';
import { groupParts, partMatchesSearch, suggestedName } from '../../data/workbench/bin.mjs';
import { BOX } from '../../data/workbench/geometry.mjs';
import { placeMarks, markPartial, MARK_TEMPLATES } from '../../data/workbench/marks.mjs';
import { shapeFor, workbenchParts } from '../../data/workbench/registry.mjs';
import { writeBlank } from '../../data/workbench/blanks.mjs';
import { buildSentences } from '../../data/workbench/sentences.mjs';
import { startingSeed } from '../../data/workbench/start-from.mjs';
import { workbenchKind } from '../../data/workbench/kinds.mjs';
import '../../data/workbench/kinds/index.mjs';
import '../../data/workbench/shapes/index.mjs';
import '../../data/workbench/parts/index.mjs';
import { workbenchControls } from './kinds.mjs';
import { resolveBlankOptions } from './blank-options.mjs';
import { bindPartDrag } from './part-drag.mjs';
import { bindHoverLink } from './hover-link.mjs';
import { renderSearchChips } from './search-chips.mjs';

const TPL = `${SYSTEM_PATH}/templates/apps/workbench`;

/** The create type of a weapon draft (the advanced builder's pseudo-type). */
const WEAPON = 'weapon';

/** The row path `system.<table>.<i>` after row `index` of `table` was deleted: the same row's new path, or '' when it was the one deleted. */
function rowPathAfterDelete(path, table, index) {
  const [root, at, i, ...rest] = String(path ?? '').split('.');
  if (root !== 'system' || at !== table || rest.length || String(Number(i)) !== i) return path;
  if (Number(i) === index) return '';
  return Number(i) > index ? `system.${table}.${Number(i) - 1}` : path;
}

/** The sheet's info badges that say how a target condition is read (against each target, or the first one): a sentence shows them as a note. */
const TARGET_BADGES = Object.freeze(['COG.Rows.Badge.FirstTarget', 'COG.Rows.Badge.PerTarget']);

export class COGWorkbenchApp extends COGDraftFormApp {
  static DEFAULT_OPTIONS = {
    classes: ['cog-workbench-app', 'cog-sheet-window'],
    window: { title: 'COG.Workbench.Title', icon: 'fa-solid fa-hammer', resizable: true },
    position: { width: 1040, height: 620 },
    actions: {
      ...draftEditActionsOf(),
      addPart: COGWorkbenchApp.#onAddPart,
      searchParts: COGWorkbenchApp.#onSearchParts,
      openRow: COGWorkbenchApp.#onOpenRow,
      // The sheet's `deleteRow` is wrapped so a delete from the open card moves the window's row paths too.
      deleteRow: COGWorkbenchApp.#onDeleteRow,
      removeRow: COGWorkbenchApp.#onRemoveRow,
      removePart: COGWorkbenchApp.#onRemovePart,
      flipCondition: COGWorkbenchApp.#onFlipCondition,
      removeCondition: COGWorkbenchApp.#onRemoveCondition,
      setBlank: COGWorkbenchApp.#onSetBlank,
      toggleData: COGWorkbenchApp.#onToggleData,
      startFrom: COGWorkbenchApp.#onStartFrom,
      moreOptions: COGWorkbenchApp.#onMoreOptions,
      cancel: COGWorkbenchApp.#onCancel,
      create: COGWorkbenchApp.#onCreate
    }
  };

  /** Opens the item library with the options given and returns its window; set by `src/hooks/handlebars.mjs` (the library imports this window's neighbours, so this file cannot import it). */
  static libraryOpener = null;

  static PARTS = {
    // The three columns scroll on their own; listing them keeps each one's place across a render.
    bench: { template: `${TPL}/bench.hbs`, scrollable: ['', '.cog-wb-bin', '.cog-wb-bench', '.cog-wb-sentences'], templates: [...MARK_TEMPLATES] }
  };

  /**
   * @param {{ seed?: object, actor?: object|null, createOptions?: object, onCreated?: Function }} [options] `seed` is a partial
   *   spec the draft starts from; `actor`, `createOptions` and `onCreated` are what a Create will use (the setup page hands
   *   them over, as it does to the advanced builder)
   */
  constructor(options = {}) {
    super(options);
    this.actor = options.actor ?? null;
    this.seed = options.seed ?? {};
    this.createOptions = options.createOptions ?? {};
    this.onCreated = options.onCreated ?? null;
    this.resolver = options.resolver ?? worldSkillResolver();
    /** What the create type supplies: its kind (pure rules) and its controls (the window's side; null when it has none). */
    this.kind = workbenchKind(WEAPON);
    this.controls = workbenchControls(WEAPON);
    this.host = this.#newHost(this.seed);
    /** What the bin's search box holds, and the line under the bench (what the last click or drop did). */
    this.query = '';
    this.status = '';
    /** The row path whose card is open under its sentence (one at a time, so no field name is on the page twice). */
    this.openPath = '';
    /** Whether the GM's data view shows the draft's spec as text. */
    this.showData = false;
    /** The debuffs the world has (read with the sheet's context at each render): the on-hit and Amazing Success parts. */
    this.debuffs = [];
    /** The sheet's own tag list (`rowEditors.tagOptions`), read with its context at each render: what the search lists as condition chips. */
    this.tagGroups = [];
    /** The row path of the most recently added part that takes conditions: where a condition chip lands when it is not dropped on a sentence. */
    this.conditionTarget = '';
    /** The describer's text for each row path, for the status line. */
    this.sentenceTexts = new Map();
  }

  /** A fresh draft from `seed`, whose changes draw this window. */
  #newHost(seed) {
    const host = new ItemDraftHost(WEAPON, seed, { onChange: () => this.#onDraftChange() });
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
    return { damageTypes: configuredDamageTypes(), debuffs: this.debuffs };
  }

  #parts() {
    return workbenchParts(WEAPON, this.#catalogs());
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
      .filter((part) => part.find(system).length)
      .map((part) => (part.nameWordKey ? t(part.nameWordKey) : part.nameWordText))
      .filter(Boolean);
    return suggestedName(words, this.kind.nameNoun(system, (tagId) => getTagDefinition(tagId)?.label || '') || t('COG.Workbench.NameFallback'));
  }

  /**
   * Open the Workbench (a new draft each time). A user who may not create Items gets a warning instead, as the advanced
   * builder gives.
   * @param {{ seed?: object, actor?: object|null, createOptions?: object, onCreated?: Function }} [options]
   */
  static open({ seed = {}, actor = null, createOptions = {}, onCreated = null } = {}) {
    if (!actor && !ensureCanCreateItems()) return null;
    return new COGWorkbenchApp({ seed, actor, createOptions, onCreated }).render({ force: true });
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const host = this.host;
    // The sheet's own context over the draft: the Skill pills and the hands options the two partials read.
    Object.assign(context, { item: host, document: host, system: host.system, owner: true, editable: true, isDraft: true });
    await prepareItemContext(context, host, {});
    this.controls?.context(context, host, this);
    context.controlPartials = (this.controls?.partials ?? []).map((path) => ({ path }));
    const system = this.host.toObject().system ?? {};
    this.debuffs = identifierEntries(context.availableDebuffs);
    this.tagGroups = context.rowEditors?.tagOptions ?? [];
    const parts = this.#parts();
    const suggestion = this.#suggestion(system, parts);
    const name = this.host.name.trim() || suggestion;
    const view = benchView(system, { parts, shape: shapeFor(system.tags), options: this.kind.drawOptions(system) });
    context.name = name;
    context.typedName = this.host.name;
    context.suggestedName = suggestion;
    context.query = this.query;
    context.status = this.status;
    const counts = Object.fromEntries(parts.map((part) => [part.id, view.instances.filter((i) => i.partId === part.id).length]));
    context.bin = groupParts(parts, this.kind.groups).map((group) => {
      const listed = group.parts.map((part) => {
        const label = t(part.labelKey, part.labelData);
        const hint = part.hintKey ? t(part.hintKey, part.labelData) : '';
        const search = `${label} ${hint} ${part.id}`;
        return { id: part.id, label, hint, search, colour: part.mark?.colour ?? '', condition: Boolean(part.conditionTag), count: counts[part.id], hidden: !partMatchesSearch(search, this.query) };
      });
      return { id: group.id, label: t(`COG.Workbench.Group.${group.id}`), parts: listed, hidden: listed.every((part) => part.hidden) };
    });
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
      label: t('COG.Workbench.Drawing', { name }),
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
      // The choices of each select list the blank vocabulary names (`blanks.mjs`).
      blankOptions: resolveBlankOptions(context, this, this.controls),
      words: { text: t, tagLabel: (tagId) => this.#tagLabel(tagId) }
    });
    this.sentenceTexts = new Map(sentences.filter((sentence) => sentence.isRow).map((sentence) => [sentence.path, sentence.text]));
    for (const sentence of sentences) {
      sentence.linkPathsText = sentence.linkPaths.join(' ');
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
    if (this._partDragBoundTo === this.element) return;
    this._partDragBoundTo = this.element;
    // A part dropped on a sentence that takes conditions (`data-drop="clause"`) goes to that row, and on a sentence that is a part's
    // zone (`data-drop="part"`, the aura's lines) to that part; anywhere else on the bench it takes its default place.
    bindPartDrag(this.element, {
      onDrop: (partId, zone) => this.addPart(partId, zone?.dataset?.drop === 'clause' ? String(zone.dataset.rowPath ?? '') : '', { zone: zone?.dataset?.drop === 'part' ? String(zone.dataset.dropPart ?? '') : '' })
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
   * @param {{ zone?: string }} [options] `zone`: the id of the part whose sentence the part was dropped on. That part's `drop` hook
   *   (the aura's, which takes an element, a debuff or a gem as what the aura does) answers; a part it does not take is added as anywhere else
   * @returns {Promise<boolean>} whether a part with that id was found
   */
  async addPart(partId, rowPath = '', { zone = '' } = {}) {
    // The window is drawn again and the chip the hint hangs from is replaced, so its mouse-leave never comes: close the hint now.
    globalThis.game?.tooltip?.deactivate?.();
    const part = this.#parts().find((candidate) => candidate.id === partId) ?? this.#searchPart(String(partId));
    if (!part) return false;
    const drop = zone ? this.#parts().find((candidate) => candidate.id === zone)?.drop?.(this.host.toObject().system ?? {}, part) ?? null : null;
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
    if (part.takesConditions) this.conditionTarget = part.find(this.host.toObject().system ?? {}).at(-1)?.path ?? '';
    return true;
  }

  /**
   * The other tags the search box lists as condition chips: the sheet's own tag list narrowed by what is typed, read in the roles of
   * the row a chip would land on (a damage row or the gem's attack row, else the first row array a condition can limit).
   */
  #searchResult() {
    const destination = this.#conditionDestination('');
    const table = destination ? destination.split('.')[1] : CONDITION_ROW_ARRAYS[0];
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

  /** The path of a row a condition can go on (`system.<array>.<index>`) when it exists in the draft, else ''. */
  #conditionRow(path) {
    const [root, table, index, ...rest] = String(path ?? '').split('.');
    const rows = this.host.toObject().system?.[table];
    return root === 'system' && !rest.length && CONDITION_ROW_ARRAYS.includes(table) && Array.isArray(rows) && rows[Number(index)] ? path : '';
  }

  /** The row a chip lands on: the one named, else the last row added that takes conditions, else the last such row on the weapon. */
  #conditionDestination(rowPath) {
    const named = this.#conditionRow(rowPath) || this.#conditionRow(this.conditionTarget);
    if (named) return named;
    const system = this.host.toObject().system ?? {};
    return this.#parts().filter((part) => part.takesConditions).flatMap((part) => part.find(system).map((found) => found.path))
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
      this.status = t('COG.Workbench.Condition.NoTarget');
      await this.render();
      return true;
    }
    const plan = planCondition(this.#conditionOf(destination), part.conditionTag);
    this.status = this.#conditionStatus('COG.Workbench.Condition.Added', part.conditionTag, destination, plan.note);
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
      this.status = t('COG.Workbench.Start.NotWeapon');
      await this.render();
      return false;
    }
    const typed = this.host.name.trim() ? { name: this.host.name } : {};
    this.seed = { ...seed, ...typed };
    this.host = this.#newHost(this.seed);
    this.openPath = '';
    this.conditionTarget = '';
    this.status = t('COG.Workbench.Start.Started', { name: String(data.name ?? '') });
    await this.render();
    return true;
  }

  /** "Start from one like it": the item library in pick mode over weapons, the Weapon Bench set first; a pick starts the draft and closes the library. */
  static async #onStartFrom() {
    let picker = null;
    picker = await COGWorkbenchApp.libraryOpener({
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
    const update = writeBlank(part, this.host.toObject().system ?? {}, String(target.dataset.at ?? path), String(target.dataset.key ?? ''), target.value, path);
    if (Object.keys(update).length) await this.host.update(update);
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
      group.toggleAttribute('hidden', ![...group.querySelectorAll('[data-part-id]')].some((part) => !part.hasAttribute('hidden')));
    }
    this.#drawSearchChips();
  }

  /**
   * Hand the draft to the advanced builder: this window closes and the builder opens on the weapon with `toSpec()` as its
   * seed, with the actor, create options and callback. Nothing is lost: the spec is the whole draft.
   */
  static async #onMoreOptions() {
    const options = { kind: WEAPON, seed: this.host.toSpec(), actor: this.actor, createOptions: this.createOptions, onCreated: this.onCreated };
    await this.close();
    await COGItemBuilderApp.open(options);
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
    const created = await createFromSpec(WEAPON, spec, { actor: this.actor, options: this.createOptions });
    if (!created) return;
    await this.onCreated?.(created);
    await this.close();
  }
}

// The advanced builder's weapon pages reach the Workbench through this hook: the builder cannot import this module
// (this one imports the builder, and the two would form an import cycle).
COGItemBuilderApp.workbenchOpener = (options) => COGWorkbenchApp.open(options);
