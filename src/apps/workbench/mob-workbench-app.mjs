/**
 * Sprinter RPG: the mob Workbench (10.62 D2, D4, D6). One window over an in-memory `MobDraft`, the Mob Creator's own draft: the
 * bin, the drawing and the sentences are `WorkbenchMixin` (`bench-mixin.mjs`), the draft is read and written through a `MobSpecHost`
 * (each write goes through the `MobDraft` setter that owns it, so the creator's coercions stay the one rule), the sentences are
 * `describeMobDraft`'s and Create is `createMobFromDraft`, the one create both windows call. The cards under a row's sentence are the
 * creator's own card partials, acting through the creator's own actions on the same draft. Create-only: nothing is written to a world
 * until Create, and no saved mob is ever opened (Principle 3). The Mob Creator is its Advanced mode: the switch hands it this
 * `MobDraft` itself.
 */
import { SYSTEM_PATH } from '../../constants.mjs';
import { localiseKey as t } from '../../utils/lang-text.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { COGToolApp } from '../tool-app.mjs';
import { MobDraft } from '../../data/mob-creator/draft.mjs';
import { MobSpecHost } from '../../data/mob-creator/spec-host.mjs';
import { copyOfCreatorSpec, isMobCreatorSpec, isMobDocument } from '../../data/workbench/mob-specs.mjs';
import { mobSpecFromActor } from '../../data/workbench/mob-spec-from-actor.mjs';
import { describeMobDraft } from '../../data/mob-creator/describe.mjs';
import { workbenchKind } from '../../data/workbench/kinds.mjs';
import '../../data/workbench/kinds/index.mjs';
import '../../data/workbench/shapes/index.mjs';
import '../../data/workbench/parts/index.mjs';
import { MOB_BENCH_KEY } from '../../data/workbench/kinds/mob.mjs';
import { MARK_TEMPLATES } from '../../data/workbench/marks.mjs';
import { workbenchControls } from './kinds.mjs';
import './kinds/mob.mjs';
import { debuffs } from './catalogs.mjs';
import { WorkbenchMixin } from './bench-mixin.mjs';
import { COGMobCreatorV2App } from '../mob-creator-v2/app.mjs';
import { createMobFromDraft } from '../mob-creator-v2/create.mjs';
import { isStage, statBlock } from '../mob-creator-v2/context.mjs';
import { DEFAULT_FILL_FOCUS } from '../mob-creator-v2/stages/stats.mjs';
import { ATTACKS_STAGE, attackCard, debuffChoices } from '../mob-creator-v2/stages/attacks.mjs';
import { ABILITIES_STAGE, abilitySummaries, itemRow, traitRow } from '../mob-creator-v2/stages/abilities.mjs';
import { LORE_STAGE, trophies } from '../mob-creator-v2/stages/lore.mjs';
import { REVIEW_STAGE } from '../mob-creator-v2/stages/review.mjs';
import { PICK_LIST_ACTIONS } from '../mob-creator-v2/stages/pick-lists.mjs';
import { dropOnto, readDragData, natureLookup } from '../mob-creator-v2/picks.mjs';
import { launcher } from '../../data/launchers.mjs';

const LAUNCHER = launcher('mob-workbench');

const TPL = `${SYSTEM_PATH}/templates/apps/workbench`;
const CREATOR_TPL = `${SYSTEM_PATH}/templates/apps/mob-creator-v2`;

/** The creator's own card controls (the ones the four cards use), by action name, each with what it does to the open row's path first. */
const CARD_ACTIONS = Object.freeze({
  setAttackField: ATTACKS_STAGE.actions.setAttackField,
  moveAttack: ATTACKS_STAGE.actions.moveAttack,
  removeAttack: ATTACKS_STAGE.actions.removeAttack,
  setItemRank: ATTACKS_STAGE.actions.setItemRank,
  removeItem: ATTACKS_STAGE.actions.removeItem,
  removeTrait: ABILITIES_STAGE.actions.removeTrait,
  setTraitField: ABILITIES_STAGE.actions.setTraitField,
  removeLoot: LORE_STAGE.actions.removeLoot,
  setLootField: LORE_STAGE.actions.setLootField,
  setItemQuantity: LORE_STAGE.actions.setItemQuantity,
  addPick: PICK_LIST_ACTIONS.addPick,
  addCustomPick: PICK_LIST_ACTIONS.addCustomPick,
  removePick: PICK_LIST_ACTIONS.removePick
});

/** The row paths of each list a card's x or trash can shift (the open card closes; a move makes the open row follow). */
const ROW_LISTS = Object.freeze({ removeAttack: 'attacks', removeTrait: 'traits', removeLoot: 'loot', removeItem: 'items' });
/** The creator's stage each list's cards live on. */
const CARD_STAGES = Object.freeze({ attacks: ATTACKS_STAGE.id, traits: ABILITIES_STAGE.id, items: ABILITIES_STAGE.id, loot: LORE_STAGE.id });
const ROW_OF = Object.freeze({ attacks: '[data-attack-card]', traits: '[data-trait-row]', loot: '[data-loot-card]', items: '[data-item-card]' });

/**
 * The creator's action as this window's: it runs with a view that is the creator's `this` as far as a card control reads it (`draft`,
 * `render`; `_parts()` is empty because the bench is one part), so no card control is written twice.
 * @param {string} name
 * @param {Function} handler
 */
function cardAction(name, handler) {
  return async function bridged(event, target) {
    const list = ROW_LISTS[name];
    if (list) this.openPath = '';
    if (name === 'moveAttack') this._followMove(target);
    const view = { draft: this.draft, fillFocus: this.fillFocus, _parts: () => [], render: () => this.render() };
    await handler.call(view, event, target);
  };
}

export class COGMobWorkbenchApp extends WorkbenchMixin(COGToolApp) {
  /** @override The Advanced switch opens the staged Mob Workbench window, not the item builder. */
  static ADVANCED_HINT = 'COG.MobCreator.Switch.AdvancedHint';

  static LAUNCHER = LAUNCHER;
  static DEFAULT_OPTIONS = {
    classes: ['cog-workbench-app', 'cog-mob-workbench-app', 'cog-sheet-window'],
    window: { title: LAUNCHER.titleKey, icon: LAUNCHER.icon, resizable: true },
    position: { width: 1040, height: 680 },
    actions: {
      // The mixin's actions are listed here too, as `COGWorkbenchApp` does: `DEFAULT_OPTIONS` is a plain static.
      ...super.DEFAULT_OPTIONS.actions,
      ...Object.fromEntries(Object.entries(CARD_ACTIONS).map(([name, handler]) => [name, cardAction(name, handler)])),
      removeCard: COGMobWorkbenchApp.#onRemoveCard
    }
  };

  static PARTS = {
    // The bench's three halves and the mob's strip, stat block and cards are partials.
    bench: {
      template: `${TPL}/mob-bench.hbs`,
      scrollable: ['', '.cog-wb-bin', '.cog-wb-bench', '.cog-wb-sentences'],
      templates: [
        ...MARK_TEMPLATES, `${TPL}/mode-switch.hbs`, `${TPL}/bin.hbs`, `${TPL}/drawing.hbs`, `${TPL}/sentences.hbs`, `${TPL}/mob-strip.hbs`,
        ...['attack', 'trait', 'trophy', 'held-item'].flatMap((card) => [`${TPL}/mob-cards/${card}.hbs`, `${CREATOR_TPL}/cards/${card}.hbs`]),
        `${CREATOR_TPL}/preview.hbs`
      ]
    }
  };

  /**
   * @param {{ draft?: MobDraft|null, stage?: string|null, status?: string, openGroups?: string[] }} [options] `draft` is the `MobDraft` the Mob Creator hands over
   *   (used as it is, never copied; none: a new draft from the other options, a Level 1 Tiny mob on Floor 1), `stage` the creator's stage, kept
   *   unread and given back at the switch; the rest are Application options and the draft's starting values (the creator's)
   */
  constructor({ draft = null, stage = null, ...options } = {}) {
    super(options);
    this.createType = MOB_BENCH_KEY;
    this.kind = workbenchKind(MOB_BENCH_KEY);
    if (!this.kind) throw new Error(`COGMobWorkbenchApp: no Workbench kind is registered for "${MOB_BENCH_KEY}"`);
    if (this.kind.documentName !== 'Actor') throw new Error(`COGMobWorkbenchApp: the kind "${this.createType}" drafts ${this.kind.documentName ?? 'Item'}s, not Actors`);
    this.controls = workbenchControls(MOB_BENCH_KEY);
    this.draft = draft instanceof MobDraft ? draft : new MobDraft(options);
    /** The creator's stage this window was opened from: not read here, given back at the switch. */
    this.stage = isStage(stage) ? stage : null;
    this.fillFocus = DEFAULT_FILL_FOCUS;
    this.host = this.#hostOf(this.draft);
    /** The describer's lines of the draft at the last render. */
    this.mobLines = [];
  }

  /** The host of `draft`: a write draws the window once, unless `_writeDraft` is mid-write (it draws, with its status). */
  #hostOf(draft) {
    return new MobSpecHost(draft, { onChange: () => (this.#writing ? undefined : this.render()) });
  }

  /** Whether `_writeDraft` is mid-write: the window is then drawn once, by `_writeDraft`, with the status it sets. */
  #writing = false;

  /** @override The draft's live spec: parts never change what they are given (D4). */
  _draftSystem() {
    return this.host.system;
  }

  /** @override A write of the draft: the host routes each path to the setter that owns it and draws the window; what it refused or turned away is said. */
  async _writeDraft(update) {
    this.#writing = true;
    let result;
    try {
      result = await this.host.update(update);
    } finally {
      this.#writing = false;
    }
    const { applied, refused, skipped } = result;
    if (refused.length) this.status = t('COG.Workbench.Mob.SetInAdvanced', { path: refused[0] });
    else if (skipped.length) this.status = t('COG.Workbench.Mob.NotAdded', { name: skipped[0].name });
    else if (!applied.length) return;
    await this.render();
  }

  /** @override The name typed on the draft ('' until one is). */
  _typedName() {
    return this.host.name;
  }

  /** @override Who is looking: the GM, or the user making the mob (a bin group may be limited to one; the mob kind gives none). */
  _viewer() {
    return { isGM: Boolean(globalThis.game?.user?.isGM), user: globalThis.game?.user ?? null };
  }

  /**
   * @override What the window reads of the draft: its lines, the stat block, the notes, and the card of the open row (the creator's own
   * card context, built for that one row).
   */
  async _documentContext(context) {
    const draft = this.draft;
    this.mobLines = await describeMobDraft(draft, (key, data) => t(key, data));
    const availableDebuffs = await debuffChoices();
    // The item kinds read the world's debuffs from the sheet's context (`prepareItemContext`); the shared providers read the same key.
    context.availableDebuffs = availableDebuffs;
    this.debuffs = debuffs(context);
    context.isDraft = true;
    context.block = statBlock(draft);
    context.notes = this.#notes(await natureLookup(draft.spec.nature));
    context.mobCards = await this.#openCard(availableDebuffs, context.rootId);
  }

  /** The Rule Breaks, warnings and numbers set over the rules (the creator's Review list), as the notes under the bench. */
  #notes(natureDebuffs) {
    const review = REVIEW_STAGE.context(this.draft, { natureDebuffs });
    return [
      ...review.ruleBreaks.map((text) => ({ text, broken: true })),
      ...review.warnings.map((text) => ({ text, broken: false })),
      ...review.custom.map((text) => ({ text, broken: false })),
      ...(review.note ? [{ text: review.note, broken: false }] : [])
    ];
  }

  /** The creator's card context of the open row only: `{ attacks, traits, loot, items, nature }`, each a list of `{ key, ... }` (none for the rest). */
  async #openCard(availableDebuffs, rootId) {
    const cards = { attacks: [], traits: [], loot: [], items: [], nature: [] };
    const [, list, index] = String(this.openPath).split('.');
    const at = Number(index);
    const { draft } = this;
    const row = draft.spec[list]?.[at];
    if (!row || !Object.hasOwn(cards, list)) return cards;
    const key = String(at);
    if (list === 'attacks') cards.attacks.push({ key, ...attackCard(draft, row, at, { debuffs: availableDebuffs, evadeBase: draft.readouts().evade.base, rootId }) });
    if (list === 'traits') cards.traits.push({ key, ...traitRow(row, at, rootId) });
    if (list === 'loot') cards.loot.push({ key, ...trophies(draft)[at] });
    if (list === 'items') cards.items.push({ key, ...itemRow(draft, row, at, await abilitySummaries(draft)) });
    return cards;
  }

  /** @override The describer's lines of the mob (no kind `lines`: every line is the describer's). */
  _sentenceLines() {
    return this.mobLines;
  }

  /** @override A mob has no row arrays: its rows are the glue's cards. */
  _rowArrays() {
    return new Set();
  }

  /** Items dropped on the window (from a compendium, the sidebar or a mob's sheet) join the draft, as on the creator. @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    if (this._dropWired || !this.element?.addEventListener) return;
    this._dropWired = true;
    this.element.addEventListener('dragover', (event) => event.preventDefault());
    this.element.addEventListener('drop', (event) => this.#onDrop(event));
  }

  /**
   * A document dropped on the bench: an Item goes to the draft as on the creator (`dropOnto`); a mob starts a new draft as a copy
   * (`startFrom`, the one reader of Question 5128 (b)); anything else is said and used for nothing.
   */
  async #onDrop(event) {
    event.preventDefault();
    const dragData = readDragData(event);
    if (dragData?.type === 'Actor') {
      const ActorClass = globalThis.CONFIG?.Actor?.documentClass ?? globalThis.Actor;
      const actor = await ActorClass?.fromDropData?.(dragData);
      await this.startFrom(actor?.toObject?.() ?? actor);
      return;
    }
    const result = dragData?.type === 'Item' ? await dropOnto(this.draft, dragData) : null;
    if (result?.added) this.status = t('COG.Workbench.Mob.DropAdded');
    // An Item the draft turned away (a duplicate, a type a mob cannot hold) has said why in its own notice; anything else is not an Item.
    else if (result) this.status = t('COG.Workbench.Mob.NotAdded', { name: dragData.name || t('COG.Workbench.Mob.ThatItem') });
    else this.status = t(this._word('startNotItem'));
    await this.render();
  }

  /** A draft with something in it that a start would replace: one that differs from a new draft (a typed name, a changed value, a part). */
  #touched() {
    return JSON.stringify(this.draft.spec) !== JSON.stringify(new MobDraft().spec);
  }

  /**
   * "Start from one like it": replace the draft with a copy of a mob (Question 5128 (b)). `data` is an example mob's creator spec or a
   * compiled mob document (a world, compendium or canon mob, read by `mobSpecFromActor`, which says what it leaves behind). The copy is
   * a new draft with no `_id`, type or source stamp; a name already typed is kept, else it reads "Copy of <name>". An untouched draft starts
   * at once, a touched one after a confirm (declined: nothing changes). The source is never written.
   * @param {object} data
   * @returns {Promise<boolean>} whether the draft was replaced
   */
  async startFrom(data) {
    let options;
    let leftBehind = [];
    if (isMobCreatorSpec(data)) options = copyOfCreatorSpec(data);
    else if (isMobDocument(data)) ({ spec: options, leftBehind } = mobSpecFromActor(data));
    else {
      this.status = t('COG.Workbench.Mob.NotMob');
      await this.render();
      return false;
    }
    const name = String(data.name ?? '');
    if (this.#touched()) {
      const yes = await globalThis.foundry.applications.api.DialogV2.confirm({
        window: { title: t('COG.Workbench.Mob.StartReplaceTitle') },
        content: `<p>${escapeAttr(t('COG.Workbench.Start.Replace', { name }))}</p>`,
        modal: true
      });
      if (!yes) {
        this.status = t('COG.Workbench.Start.Kept');
        await this.render();
        return false;
      }
    }
    const typed = this.host.name.trim();
    this.draft = new MobDraft({ ...options, name: typed || t('COG.Workbench.CopyOf', { name }) });
    this.host = this.#hostOf(this.draft);
    this.openPath = '';
    const left = leftBehind.map((id) => t(`COG.Workbench.Mob.LeftBehind.${id}`)).join(', ');
    this.status = left ? t('COG.Workbench.Mob.StartCopied', { name, left }) : t(this._word('startStarted'), { name });
    await this.render();
    return true;
  }

  /** An item's creation data added to the draft (a pick from the attacks of other mobs): through the host, so a duplicate is refused with its note. */
  async addHeldItem(data) {
    await this._writeDraft({ 'system.items': [...this.draft.spec.items, data] });
  }

  /** The open row after an attack was moved: it follows its card (the list swaps the two rows). */
  _followMove(target) {
    const at = Number(target?.closest?.(ROW_OF.attacks)?.dataset?.index);
    const to = at + Math.sign(Number(target?.dataset?.step) || 0);
    if (this.openPath === `system.attacks.${at}` && this.draft.spec.attacks[to]) this.openPath = `system.attacks.${to}`;
  }

  /** The x of a card row: the card's own `remove` writes the undo (a whole list without the element); the open card closes, as the rows after it move up. */
  static async #onRemoveCard(event, target) {
    const path = String(target.dataset.path ?? '');
    const card = (this.controls?.cards ?? []).find((candidate) => path.startsWith(candidate.prefix));
    if (!card) return;
    this.status = t(this._word('removed'));
    this.openPath = '';
    await this._writeDraft(card.remove(this.host.system, path));
  }

  /** @override Create: the creator's own create (`createMobFromDraft`: the Rule Break question, the nature lookup, `Actor.create`, the sheet), under the suggested name when none was typed; the window closes on success. */
  async _create() {
    const typed = this.draft.spec.name;
    this.host.adoptSuggestion(this._suggestion(this._draftSystem(), this._parts()));
    let made = null;
    try {
      made = await createMobFromDraft(this.draft, { onCreated: () => this.close() });
    } finally {
      if (!made) {
        // Declined or failed (even by a throw): the suggestion was for the made mob only, so the name goes back to what the author had.
        this.draft.spec.name = typed;
        await this.render();
      }
    }
  }

  /**
   * @override What this window hands to the Mob Creator: the `MobDraft` itself and the place, the creator's stage and the bin's open groups,
   * so each window reopens where the author left it (D6).
   */
  _handOver() {
    const { left, top } = this.position ?? {};
    const stage = this.#openCardStage() ?? this.stage;
    return {
      draft: this.draft,
      ...(stage ? { stage } : {}),
      ...(Number.isFinite(left) && Number.isFinite(top) ? { position: { left, top } } : {}),
      ...(this.openGroups ? { openGroups: [...this.openGroups] } : {})
    };
  }

  /** The creator's stage that holds the open card's row (attacks: Attacks; traits and held items: Abilities; trophies: Lore); null with no card open. */
  #openCardStage() {
    const list = String(this.openPath).split('.')[1];
    return CARD_STAGES[list] ?? null;
  }

  /**
   * @override The switch's Advanced: the suggested name rides as the mob's name when none was typed, then the creator takes the draft. A Mob Creator
   * already open on a draft of its own is asked first (the creator is one window, so opening it would close that draft); declined, this window stays.
   */
  async _switchToAdvanced(handOver) {
    const open = globalThis.foundry?.applications?.instances?.get(COGMobCreatorV2App.DEFAULT_OPTIONS.id);
    if (open instanceof COGMobCreatorV2App && open.draft !== this.draft) {
      const yes = await globalThis.foundry.applications.api.DialogV2.confirm({
        window: { title: t('COG.Workbench.Mob.ReplaceCreatorTitle') },
        content: `<p>${escapeAttr(t('COG.Workbench.Mob.ReplaceCreator', { name: open.draft?.spec?.name ?? '' }))}</p>`,
        modal: true
      });
      if (!yes) {
        this.status = t('COG.Workbench.Mob.CreatorKept');
        await this.render();
        await open.focusWindow();
        return;
      }
    }
    this.host.adoptSuggestion(this._suggestion(this._draftSystem(), this._parts()));
    await this.close();
    await COGMobCreatorV2App.open(handOver);
  }

  /**
   * Open the mob Workbench (a new draft each time, or the one handed over). A user who may not create Actors gets a warning instead.
   * @param {{ draft?: MobDraft, stage?: string, position?: { left: number, top: number }, openGroups?: string[], status?: string }} [options]
   *   `draft`, `stage`, `position` and `openGroups` are internal: what the Mob Creator's switch hands over
   */
  static open(options = {}) {
    if (!this.mayOpen(options)) return null;
    const user = globalThis.game?.user;
    const ActorClass = globalThis.CONFIG?.Actor?.documentClass ?? globalThis.Actor;
    if (typeof ActorClass?.canUserCreate === 'function' && !ActorClass.canUserCreate(user)) {
      globalThis.ui?.notifications?.warn(t('COG.Workbench.Mob.NoPermission'));
      return null;
    }
    return new COGMobWorkbenchApp(options).render({ force: true });
  }
}
