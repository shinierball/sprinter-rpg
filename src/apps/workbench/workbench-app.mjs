/**
 * Sprinter RPG: the Workbench, a visual item builder. One window over an in-memory weapon draft
 * (`ItemDraftHost`), as the advanced builder is: the draft's weapon is drawn from its own data by the shape its type tags pick
 * (`src/data/workbench/`), so a weapon from the setup page, a pack or the sheet is drawn alike. Create-only: nothing is
 * written to a world until Create, which goes through `createFromSpec` as every authored item does; the window's later
 * views (the parts bin, the sentences) read and write the same draft. What is not about a document (the bin, the drawing, the
 * sentences) is `WorkbenchMixin` (`bench-mixin.mjs`); this class keeps what is item-shaped: the draft host, conditions, row cards, the item drop
 * route, the copy rule, the builder switch and Create. "More options" hands the draft to the advanced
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
import { getTagDefinition } from '../../data/tag-definitions.mjs';
import { splitRoleTag } from '../../data/tag-vocabulary.mjs';
import { rolesOfArray } from '../../sheets/item/context-query.mjs';
import { addQueryTag, removeQueryTag } from '../../sheets/item/actions-tags.mjs';
import { CONDITION_ROW_ARRAYS, SEARCH_PART_PREFIX, conditionTagOn, planCondition, planFlip, searchConditions } from '../../data/workbench/conditions.mjs';
import { MARK_TEMPLATES } from '../../data/workbench/marks.mjs';
import { startingSeed } from '../../data/workbench/start-from.mjs';
import { hasWorkbench, workbenchKind } from '../../data/workbench/kinds.mjs';
import '../../data/workbench/kinds/index.mjs';
import '../../data/workbench/shapes/index.mjs';
import '../../data/workbench/parts/index.mjs';
import { workbenchControls } from './kinds.mjs';
import { debuffs } from './catalogs.mjs';
import { renderSearchChips } from './search-chips.mjs';
import { WorkbenchMixin } from './bench-mixin.mjs';

const TPL = `${SYSTEM_PATH}/templates/apps/workbench`;

/** The document this window drafts (a kind's `documentName` when it gives none). */
const ITEM_DOCUMENT = 'Item';

/** The create type a window opens on when none is given (the advanced builder's pseudo-type for a weapon). */
const DEFAULT_CREATE_TYPE = 'weapon';

/** The row path `system.<table>.<i>` after row `index` of `table` was deleted: the same row's new path, or '' when it was the one deleted. */
function rowPathAfterDelete(path, table, index) {
  const [root, at, i, ...rest] = String(path ?? '').split('.');
  if (root !== 'system' || at !== table || rest.length || String(Number(i)) !== i) return path;
  if (Number(i) === index) return '';
  return Number(i) > index ? `system.${table}.${Number(i) - 1}` : path;
}

/** The name of a create type in the redirect line: the kind's own `typeLabel`, else the registered Item type's name, else the id. */
function typeNameOf(createType) {
  const own = workbenchKind(createType)?.typeLabel;
  if (own) return t(own);
  const key = `TYPES.Item.${createType}`;
  const has = globalThis.game?.i18n?.has;
  return typeof has !== 'function' || has.call(globalThis.game.i18n, key) ? t(key) : createType;
}

export class COGWorkbenchApp extends WorkbenchMixin(COGDraftFormApp) {
  static DEFAULT_OPTIONS = {
    classes: ['cog-workbench-app', 'cog-sheet-window'],
    window: { title: 'COG.Workbench.Title', icon: 'fa-solid fa-hammer', resizable: true },
    position: { width: 1040, height: 620 },
    actions: {
      ...draftEditActionsOf(),
      // The mixin's actions are listed here too: `DEFAULT_OPTIONS` is a plain static, so code and tests that read
      // `COGWorkbenchApp.DEFAULT_OPTIONS.actions.<name>` see the whole table (10.62b review N2: removing it breaks them).
      ...super.DEFAULT_OPTIONS.actions,
      // The sheet's `deleteRow` is wrapped so a delete from the open card moves the window's row paths too.
      deleteRow: COGWorkbenchApp.#onDeleteRow,
      removeRow: COGWorkbenchApp.#onRemoveRow,
      removeCard: COGWorkbenchApp.#onRemoveCard,
      flipCondition: COGWorkbenchApp.#onFlipCondition,
      removeCondition: COGWorkbenchApp.#onRemoveCondition
    }
  };

  static PARTS = {
    // The three columns scroll on their own; listing them keeps each one's place across a render. The bench's three halves are partials.
    bench: {
      template: `${TPL}/bench.hbs`,
      scrollable: ['', '.cog-wb-bin', '.cog-wb-bench', '.cog-wb-sentences'],
      templates: [...MARK_TEMPLATES, `${TPL}/mode-switch.hbs`, `${TPL}/bin.hbs`, `${TPL}/description.hbs`, `${TPL}/drawing.hbs`, `${TPL}/sentences.hbs`]
    }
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
    // An Actor's kind (the mob's) has its own window (`COGMobWorkbenchApp`): this one drafts Items.
    if ((this.kind.documentName ?? ITEM_DOCUMENT) !== ITEM_DOCUMENT) throw new Error(`COGWorkbenchApp: the kind "${this.createType}" drafts ${this.kind.documentName}s; open it with its own window`);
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

  /** @override The draft's `system`, a clone (`ItemDraftHost`). */
  _draftSystem() {
    return this.host.toObject().system ?? {};
  }

  /** @override A write of the draft: the host updates and draws the window through its `onChange`. */
  async _writeDraft(update) {
    return this.host.update(update);
  }

  /** @override The name typed on the draft ('' until one is). */
  _typedName() {
    return this.host.name;
  }

  /**
   * @override Who is looking, built once per render (`itemViewer`, 10.60 section 5.1): what a kind's `binGroups` reads and what the draft's lines
   * are described for. The author reads their own draft, so `drafting` is true (Question 4822 (a)).
   */
  _viewer() {
    return this.#renderViewer ?? itemViewer({ actor: this.actor, drafting: true });
  }

  /** The viewer of the latest render, rebuilt at the start of each. */
  #renderViewer = null;

  /** @override The sheet's own context over the draft: the Skill pills and the hands options the two partials read, and the lists the parts' catalogs use. */
  async _documentContext(context) {
    if (this.ownResolver) this.resolver = worldSkillResolver();
    const host = this.host;
    Object.assign(context, { item: host, document: host, system: host.system, owner: true, editable: true, isDraft: true });
    this.#renderViewer = itemViewer({ actor: this.actor, drafting: true });
    await prepareItemContext(context, host, { viewer: this.#renderViewer });
    this.debuffs = debuffs(context);
    // The lists the kind's glue adds to the catalogs the parts read (`catalogs(context)`), laid over the base.
    this.glueCatalogs = this.controls?.catalogs?.(context) ?? {};
    this.tagGroups = context.rowEditors?.tagOptions ?? [];
  }

  /** @override The kind's own lines go before the describer's; one at a path the describer also fills is dropped. */
  _sentenceLines(context) {
    const described = context.summaryLines ?? [];
    const own = (this.kind.lines?.(context, t) ?? []).filter((line) => !described.some((other) => other.rowPath === line.rowPath));
    return [...own, ...described];
  }

  /** @override The row arrays the sheet's blocks edit: a sentence at one of them is a row. */
  _rowArrays(context) {
    return new Set((context.rowEditors?.blocks ?? []).map((block) => block.arrayKey));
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
   * The other tags the search box lists as condition chips: the sheet's own tag list narrowed by what is typed, read in the roles of
   * the row a chip would land on (a damage row or the gem's attack row, else the first row array a condition can limit).
   */
  #searchResult() {
    const destination = this.#conditionDestination('');
    const table = destination ? destination.split('.')[1] : this.#conditionArrays()[0];
    return searchConditions({ groups: this.tagGroups, query: this.query, roles: rolesOfArray(table) });
  }

  /** @override Draw the search's chips into the bin's region (the window is not drawn again, so the search box keeps focus). */
  _drawSearchChips() {
    renderSearchChips(this.element?.querySelector('[data-search-chips]'), this.#searchResult(), {
      title: t('COG.Workbench.SearchOther'),
      more: (count) => t('COG.Workbench.SearchMore', { count })
    });
  }

  /**
   * A chip the search listed, as a part that takes a condition: the tag is checked against the tag list, so only a registered
   * tag is taken from the page. A chip is written like a curated one (`_addCondition`), by the same either, and, except rule.
   * @param {string} partId `condition-search.<stored tag>`
   * @override
   * @returns {object|null}
   */
  _searchPart(partId) {
    if (!partId.startsWith(SEARCH_PART_PREFIX)) return null;
    const stored = partId.slice(SEARCH_PART_PREFIX.length);
    if (!getTagDefinition(splitRoleTag(stored)?.tag ?? stored)) return null;
    return { id: partId, conditionTag: stored, labelKey: 'COG.Workbench.Part.Condition.Label', labelData: { name: this._tagLabel(stored) } };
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
    return this._parts().filter((part) => part.takesConditions).flatMap((part) => part.find(system, this._findContext()).map((found) => found.path))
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
    return [t(key, { condition: this._tagLabel(tagId), row }), note === 'foreignAny' ? t('COG.Workbench.Condition.ForeignAny') : ''].filter(Boolean).join(' ');
  }

  /** @override Put a condition chip's tag on a row, in the list the rule picks (design 4.4). */
  async _addCondition(part, rowPath) {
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
   * play state or enchantments, and named "Copy of <name>" unless a name was typed here (that is kept). Nothing is written to the source.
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
    // A name already typed is kept; otherwise the copy is "Copy of <source>" (Question 5121 c), one rule for every kind.
    const typed = { name: this.host.name.trim() ? this.host.name : t('COG.Workbench.CopyOf', { name: String(data.name ?? '') }) };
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

  /** The x of a row's sentence: the sheet's own `deleteRow` (through this window's wrapper), with the status line. */
  static async #onRemoveRow(event, target) {
    this.status = t(this._word('removed'));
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
    this.status = t(this._word('removed'));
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
   * @override The mode switch's Advanced: the draft goes to the advanced builder, which opens where this window is. What goes along:
   * the draft as `toSpec()`, the actor, create options and callback, the suggested name (as the builder's placeholder) and the bin's
   * open groups (the builder keeps them for the way back).
   */
  async _switchToAdvanced(handOver) {
    const options = { kind: this.kind.setupKind ?? this.createType, ...handOver };
    await this.close();
    await COGItemBuilderApp.open(options);
  }

  /**
   * Close this window and open another create type's Workbench in its place, with the draft whole: `toSpec()` (or the `seed` given),
   * the actor, create options, callback and place of this window, as `_handOver` builds them (the one hand-over the mode switch uses
   * too). Not carried: the open groups (the bins differ, so the new window opens its first), the open card, the search text. The
   * suggested name is not carried either: the new window's follows its own noun. A loot window calls it when the loot type changes
   * (10.60 section 6.2.1); "Start from" calls it for a copy another window takes.
   * @param {string} createType the create type whose window opens
   * @param {{ seed?: object, status?: string }} [what] `seed` replaces the draft (a copy that starts another item); `status` is the line the window opens with
   */
  async reopenAs(createType, { seed = this.host.toSpec(), status = '' } = {}) {
    const { openGroups, ...handOver } = this._handOver({ seed, placeholder: '' });
    await this.close();
    await COGWorkbenchApp.open({ createType, ...handOver, status, handOver: true });
  }

  /**
   * @override Create the item through `createFromSpec` (it asks "Create anyway?" when something is broken). The window stays open
   * when that is declined.
   */
  async _create() {
    // `toSpec()` leaves a blank name out; the suggestion is what the author saw in the name box, so Create uses it.
    await this.controls?.beforeCreate?.(this);
    const spec = this.host.toSpec();
    if (!spec.name) spec.name = this._suggestion(this.host.toObject().system ?? {}, this._parts());
    const created = await createFromSpec(this.createType, spec, { actor: this.actor, options: this.createOptions });
    if (!created) return;
    await this.onCreated?.(created);
    await this.close();
  }
}

// The advanced builder's weapon pages reach the Workbench through this hook: the builder cannot import this module
// (this one imports the builder, and the two would form an import cycle).
COGItemBuilderApp.workbenchOpener = (options) => COGWorkbenchApp.open(options);
