/**
 * Sprinter RPG: the Mob Creator (ApplicationV2), in the layout of the Crawler Creator's floor start: a stage rail on the
 * left, the active stage in the middle, the live stat block on the right and a footer with the status line, Fill, Back, Next
 * and Create.
 *
 * The draft (`MobDraft`) holds the spec and the rules; this class shows it, takes the controls and creates the actor.
 */
import { COGToolApp } from '../tool-app.mjs';
import { MobDraft } from '../../data/mob-creator/draft.mjs';
import { SYSTEM_PATH } from '../../constants.mjs';
import { readControl } from '../crawler-creator/stage-context.mjs';
import { ALL_STAGES, FIRST_STAGE, isStage, neighbourStage, stageFooter, stagePart, stageRail, statBlock } from './context.mjs';
import { dropProduce } from './stages/generator.mjs';
import { DEFAULT_FILL_FOCUS } from './stages/stats.mjs';
import { PICK_LIST_ACTIONS } from './stages/pick-lists.mjs';
import { debuffChoices } from './stages/attacks.mjs';
import { abilitySummaries } from './stages/abilities.mjs';
import { dropOnto, readDragData, natureLookup } from './picks.mjs';
import { createMobFromDraft } from './create.mjs';
import { localiseKey as t } from '../../utils/lang-text.mjs';
import { addCreatorFooter, cancelCreator, committing } from '../../utils/ui/creator-footer.mjs';
import { launcher } from '../../data/launchers.mjs';

const LAUNCHER = launcher('mob-creator');

const TPL = `${SYSTEM_PATH}/templates/apps/mob-creator-v2`;
const FLOOR_TPL = `${SYSTEM_PATH}/templates/apps/floor-simulator`;
const WORKBENCH_TPL = `${SYSTEM_PATH}/templates/apps/workbench`;

/** The stage ids are part ids: one part per stage, hidden unless it is the active one. */
const STAGE_IDS = ALL_STAGES.map((s) => s.id);
/** The parts that read the draft whatever the stage. */
const SHELL_PARTS = Object.freeze(['rail', 'preview', 'footer']);
/** What a typed text control changes besides itself: the stat block's name. Numbers change the readouts in the stage too. */
const TEXT_FIELDS = new Set(['name', 'creatureType', 'description', 'aiDescription', 'notes']);
/** The card partials a stage's template includes (preloaded with its part). */
const CARD_TEMPLATES = Object.freeze({
  attacks: ['attack'],
  abilities: ['held-item', 'trait'],
  lore: ['trophy'],
  generator: ['generator-row']
});

/** The template of a stage part: its own, or the placeholder of a stage that is not built yet. */
const STAGE_TEMPLATES = Object.freeze({});

/** The actions every stage's controls share, merged with each stage's own. */
const STAGE_ACTIONS = Object.assign({}, ...ALL_STAGES.map((s) => s.actions ?? {}));

export class COGMobCreatorV2App extends COGToolApp {
  static LAUNCHER = LAUNCHER;
  static DEFAULT_OPTIONS = {
    id: 'cog-mob-creator-v2',
    classes: ['cog-sheet-window', 'cog-mob-creator-v2-window', 'cog-creator-staged'],
    window: { title: LAUNCHER.titleKey, icon: LAUNCHER.icon, resizable: true },
    position: { width: 1000, height: 780 },
    actions: {
      ...STAGE_ACTIONS,
      ...PICK_LIST_ACTIONS,
      goStep: COGMobCreatorV2App.#onGoStep,
      nextStep: COGMobCreatorV2App.#onNextStep,
      prevStep: COGMobCreatorV2App.#onPrevStep,
      setField: COGMobCreatorV2App.#onSetField,
      createMob: committing(COGMobCreatorV2App.#onCreateMob),
      cancelCreator,
      switchMode: COGMobCreatorV2App.#onSwitchMode
    }
  };

  static PARTS = {
    // The Workbench / Advanced switch (10.62f).
    switch: { template: `${TPL}/switch.hbs`, templates: [`${WORKBENCH_TPL}/mode-switch.hbs`] },
    rail: { template: `${FLOOR_TPL}/rail.hbs` },
    ...Object.fromEntries(STAGE_IDS.map((id) => [id, { template: `${TPL}/${STAGE_TEMPLATES[id] ?? id}.hbs`, templates: (CARD_TEMPLATES[id] ?? []).map((card) => `${TPL}/cards/${card}.hbs`) }])),
    preview: { template: `${TPL}/preview.hbs` },
    footer: { template: `${TPL}/footer.hbs` }
  };

  /**
   * The hook that opens the mob Workbench (the Workbench imports this window's stage modules, so this file cannot import it back, rail 2):
   * set in `src/hooks/handlebars.mjs`, as `COGItemBuilderApp.workbenchOpener` is.
   * @type {((options: object) => unknown)|null}
   */
  static workbenchOpener = null;

  /**
   * @param {object} [options] Application options and the draft's starting values. Internal, from the mode switch (10.62 D6):
   *   `draft` is the `MobDraft` the other window hands over (used as it is, never copied), `stage` the stage to open on,
   *   `openGroups` the Workbench's open bin groups (kept unread and handed back)
   */
  constructor({ draft = null, stage = null, openGroups = null, ...options } = {}) {
    super(options);
    /** The bin groups the Workbench had open: not read here, given back when the author switches to the Workbench again. */
    this.openGroups = Array.isArray(openGroups) ? [...openGroups] : null;
    this.draft = draft instanceof MobDraft ? draft : new MobDraft(options);
    this.active = isStage(stage) ? stage : FIRST_STAGE;
    this.visited = new Set([FIRST_STAGE, this.active]);
    this.fillFocus = DEFAULT_FILL_FOCUS;
  }

  /** A draft handed over by the Workbench replaces an open creator (its own draft would be dropped otherwise). @override */
  retarget(options = {}) {
    return !options.draft;
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.modes = [
      { id: 'workbench', label: t('COG.Workbench.Mode.Workbench'), pressed: false, hint: t('COG.MobCreator.Switch.WorkbenchHint') },
      { id: 'advanced', label: t('COG.Workbench.Mode.Advanced'), pressed: true }
    ];
    const state = { active: this.active, visited: this.visited };
    Object.assign(context, {
      rail: stageRail(this.draft, state),
      block: statBlock(this.draft),
      footer: stageFooter(this.draft, state)
    });
    return addCreatorFooter(context, () => ({
      back: { action: 'prevStep', disabled: !context.footer.canBack },
      next: { action: 'nextStep', disabled: !context.footer.canNext },
      extras: [{ action: 'fillBudget', label: t('COG.MobCreator.Stats.Fill'), icon: 'fa-solid fa-scale-balanced' }],
      primary: { action: 'createMob', label: t('COG.MobCreator.Footer.Create'), icon: 'fa-solid fa-skull', classes: context.footer.canCreate ? '' : 'rule-break' }
    }));
  }

  /** The Generator stage's part is rendered only while mob generators are on (a stage the rail does not list has no part). @override */
  _configureRenderOptions(options) {
    super._configureRenderOptions(options);
    if (Array.isArray(options.parts)) options.parts = options.parts.filter((id) => !STAGE_IDS.includes(id) || isStage(id));
  }

  /** Each part reads its own slice of the context at the top level (the rail template is the floor simulator's). @override */
  async _preparePartContext(partId, context, options) {
    const part = await super._preparePartContext(partId, context, options);
    if (partId === 'switch') return { ...part, modes: context.modes };
    if (partId === 'rail') return { ...part, ...context.rail };
    if (STAGE_IDS.includes(partId)) {
      // The debuffs a rider can name come from the catalogs, so they are read only for the stage that shows them.
      const showsDebuffs = partId === 'attacks' || partId === 'identity';
      const debuffs = partId === this.active && showsDebuffs ? await debuffChoices() : [];
      const summaries = partId === this.active && partId === 'abilities' ? await abilitySummaries(this.draft) : [];
      // The Review stage compiles the draft, so it looks the nature up as Create does.
      const natureDebuffs = partId === this.active && partId === 'review' ? await natureLookup(this.draft.spec.nature) : undefined;
      return { ...part, ...stagePart(this.draft, partId, { active: this.active, rootId: context.rootId, fillFocus: this.fillFocus, debuffs, summaries, natureDebuffs }) };
    }
    if (partId === 'preview') return { ...part, ...context.block };
    if (partId === 'footer') return { ...part, ...context.footer, creatorFooter: context.creatorFooter };
    return part;
  }

  /** Items dropped on the window (from a compendium, the sidebar or another mob's sheet) join the draft. @override */
  _onRender(context, options) {
    super._onRender?.(context, options);
    if (this.#dropWired || !this.element?.addEventListener) return;
    this.#dropWired = true;
    this.element.addEventListener('dragover', (event) => event.preventDefault());
    this.element.addEventListener('drop', (event) => this.#onDrop(event));
  }

  #dropWired = false;

  async #onDrop(event) {
    event.preventDefault();
    const dragData = readDragData(event);
    if (!dragData) return;
    // On the Generator stage an Actor or a RollTable names what the generator makes; anything else is an item for the mob
    const taken = this.active === 'generator' && isStage('generator') && dropProduce(this.draft, dragData);
    if (!taken && !(await dropOnto(this.draft, dragData))) return;
    await this.render({ parts: this._parts() });
  }

  /** The parts to show again: the shell, the active stage and any `also`. */
  _parts(...also) {
    return [...new Set([...SHELL_PARTS, this.active, ...also])];
  }

  /** Go to a stage and show it (the stage it leaves is hidden). */
  async #goTo(id) {
    if (!isStage(id)) return;
    const left = this.active;
    this.active = id;
    this.visited.add(id);
    await this.render({ parts: this._parts(left) });
  }

  static #onGoStep(event, target) {
    return this.#goTo(target.dataset.step);
  }

  static #onNextStep() {
    return this.#goTo(neighbourStage(this.active, 1));
  }

  static #onPrevStep() {
    return this.#goTo(neighbourStage(this.active, -1));
  }

  /** A stage control's value by path (`data-path`, converted by `data-type`); the draft coerces it. */
  static async #onSetField(event, target) {
    const path = target.dataset.path;
    if (!this.draft.set(path, readControl(target))) return;
    // A typed text control keeps the panel (and the caret) where it is; anything that moves a readout re-shows it.
    await this.render({ parts: TEXT_FIELDS.has(path) ? [...SHELL_PARTS] : this._parts() });
  }

  /**
   * The switch's Workbench: the draft itself (not a copy, so a Skill a weapon brought still goes with it) goes to the Workbench,
   * which opens where this window is; the stage and the Workbench's open groups ride along and come back.
   */
  static async #onSwitchMode(event, target) {
    if (String(target.dataset.mode ?? '') !== 'workbench' || typeof COGMobCreatorV2App.workbenchOpener !== 'function') return;
    const { left, top } = this.position ?? {};
    const handOver = {
      draft: this.draft,
      stage: this.active,
      ...(Number.isFinite(left) && Number.isFinite(top) ? { position: { left, top } } : {}),
      ...(this.openGroups ? { openGroups: [...this.openGroups] } : {})
    };
    await this.close();
    await COGMobCreatorV2App.workbenchOpener(handOver);
  }

  static #onCreateMob() {
    return this.createMob();
  }

  /**
   * Create the unlinked mob actor (`createMobFromDraft`) and close the window once it exists.
   * @param {{ ruleBreak?: boolean, forceRuleBreak?: boolean }} [options] `ruleBreak: true` is the caller's own confirmation
   * @returns {Promise<Actor|null>}
   */
  createMob(options = {}) {
    return createMobFromDraft(this.draft, { ...options, onCreated: () => this.close() });
  }
}
