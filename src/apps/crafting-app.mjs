/**
 * Sprinter RPG: the crafting app (3.15 S6b).
 *
 * One window to craft from a blueprint: pick a personal space the crawler uses, a blueprint (on the crawler or in the
 * space's stash), the gear to enchant (enchant mode), the skill for each step and the quantity, read the plan the pure
 * engine (`planCraft`) makes of it, and press Craft. The app never decides a Rule Break: every warning it shows is the
 * one `actor.craft` asks about, and `actor.craft` does the asking. Freeform crafting (C8) is a "New draft blueprint"
 * the player then writes on its own sheet.
 *
 * Every control is a `data-action` or `data-change-action` delegate with no `name` (GEMINI section 5); every label and
 * `selected` flag is computed in `_prepareContext`.
 */
import { COGToolApp } from './tool-app.mjs';
import { SYSTEM_PATH } from '../constants.mjs';
import { planCraft, craftProcessOf } from '../utils/crafting/crafting-engine.mjs';
import { craftTimeText } from '../utils/crafting/craft-text.mjs';
import { getEnchantmentCategory } from '../data/rules/crafting-rules.mjs';
import { matchesTagQuery } from '../utils/tag/tag-query.mjs';
import { getItemAllTags } from '../documents/active-tags.mjs';
import { getCurrentFloor } from '../utils/floor/current-floor.mjs';
import { getFloorTimer } from '../documents/actor/actor-environment.mjs';
import { craftModifierResolver, craftSpaceInput, resolveOutputTemplate } from '../documents/actor/actor-crafting.mjs';
import { buildPayload } from '../data/builders/item-payload.mjs';
import { isRecipeBookType } from '../models/items/loot-model.mjs';
import { pickOptions } from '../utils/ui/field-options.mjs';
import { resolveSpace, spaceMembers, userOwnsActor } from '../documents/actor/personal-space-links.mjs';
import { groupLinksCrawler } from '../documents/actor/space-group.mjs';
import { allVehicles } from '../utils/vehicle/vehicle-lookup.mjs';
import { openRecipeWindow } from '../utils/ui/recipe-window-opener.mjs';
import { filterRecipes, groupByDiscipline, recipeAsBlueprint, recipeChoices, recipeDisciplines } from '../utils/crafting/recipe-book.mjs';
import { tableTypeLabel } from '../documents/actor/space-purchases.mjs';
import { recipeView } from '../utils/crafting/recipe-visibility.mjs';
import { requirementSubject } from '../utils/character/requirements.mjs';
import { noteRecipesSeen } from '../documents/item/recipe-seen.mjs';
import { watchRecipeReader } from './recipe-app/reader-watch.mjs';

const TPL = `${SYSTEM_PATH}/templates/apps/crafting-app`;
const APP_ID = 'cog-crafting-app';

const asArray = (v) => (Array.isArray(v) ? v : []);
const SEP = ':';
/** The space select's value for crafting outside any personal space (a Rule Break `actor.craft` asks about). */
const NO_SPACE = 'none';

const loc = (key, data) => {
  const i18n = globalThis.game?.i18n;
  if (data && typeof i18n?.format === 'function') return i18n.format(key, data);
  return i18n?.localize?.(key) ?? key;
};

/**
 * The gear installed on the vehicles `crafter` owns (the current user can write) or drives. Everything on the vehicle's
 * item list counts; the caller filters it by the blueprint's target query.
 * @param {Actor|null} crafter
 * @returns {Item[]}
 */
export function vehicleGearFor(crafter) {
  if (!crafter) return [];
  const user = globalThis.game?.user;
  const out = [];
  for (const vehicle of allVehicles()) {
    const drives = vehicle.system?.pilotUuid === crafter.uuid && !!crafter.uuid;
    if (!userOwnsActor(vehicle, user) && !drives) continue;
    for (const item of vehicle.items ?? []) if (item.type === 'gear') out.push(item);
  }
  return out;
}

/** A target's label in the select: vehicle gear says which vehicle it is on, worn gear says so. */
function targetLabel(item) {
  if (item.parent?.type === 'mount_vehicle') return loc('COG.CraftApp.OnVehicle', { name: item.name, vehicle: item.parent.name });
  return item.system?.equipped ? loc('COG.CraftApp.EquippedGear', { name: item.name }) : item.name;
}

/** `crawler:<id>` or `space:<id>`: how a blueprint choice is written in the select. */
const blueprintKey = (source, item) => `${source}${SEP}${item.id}`;

/** One material line of the plan, as the table shows it. */
function materialView(line) {
  const text = line.label || line.identifier || loc('COG.CraftApp.Material');
  const bySource = new Map();
  for (const s of asArray(line.stacks)) bySource.set(s.source, (bySource.get(s.source) ?? 0) + s.quantity);
  const from = [...bySource].map(([source, qty]) => `${source === 'space' ? loc('COG.CraftApp.FromStash') : loc('COG.CraftApp.FromCrawler')} ${qty}`).join(', ');
  return {
    text,
    needed: line.needed,
    found: line.found,
    missing: line.missing,
    short: line.missing > 0,
    from,
    summary: loc('COG.CraftApp.MaterialLine', { have: line.found, need: line.needed }),
    unsalvageable: line.salvageable === false
  };
}

export class COGCraftingApp extends COGToolApp {
  #readerWatch = null;

  static DEFAULT_OPTIONS = {
    id: APP_ID,
    classes: ['cog-sheet-window', 'cog-crafting-app-window'],
    window: { title: 'COG.CraftApp.Title', icon: 'fa-solid fa-hammer', resizable: true },
    position: { width: 760, height: 'auto' },
    actions: {
      setSpace: COGCraftingApp.#onSetSpace,
      setBlueprint: COGCraftingApp.#onSetBlueprint,
      filterRecipes: COGCraftingApp.#onFilterRecipes,
      setTarget: COGCraftingApp.#onSetTarget,
      setSkill: COGCraftingApp.#onSetSkill,
      setQuantity: COGCraftingApp.#onSetQuantity,
      newDraftBlueprint: COGCraftingApp.#onNewDraft,
      openBlueprint: COGCraftingApp.#onOpenBlueprint,
      craft: COGCraftingApp.#onCraft
    }
  };

  static PARTS = {
    header: { template: `${TPL}/header.hbs` },
    source: { template: `${TPL}/source.hbs` },
    plan: { template: `${TPL}/plan.hbs`, scrollable: [''] },
    footer: { template: `${TPL}/footer.hbs` }
  };

  /**
   * @param {object} options `crawler` (or `actor`), optionally `space`, `blueprint` (an item or its choice key) and `target`
   */
  constructor(options = {}) {
    super(options);
    this.crawler = options.crawler ?? options.actor ?? null;
    this.spaceId = options.space?.id ?? '';
    this.blueprintKey = '';
    this.recipeFilter = '';
    this.targetId = options.target?.id ?? '';
    this.skillIds = [];
    this.quantity = 1;
    this.lastResult = null;
    if (options.blueprint) this.#adoptBlueprint(options.blueprint);
  }

  /** @override A window is bound to its crawler: a request for another crawler replaces it. */
  static async open(options = {}) {
    const existing = foundry.applications.instances.get(APP_ID);
    if (existing instanceof this) {
      const crawler = options.crawler ?? options.actor;
      if (crawler && existing.crawler?.id !== crawler.id) await existing.close();
    }
    return super.open(options);
  }

  /**
   * Move the open window to a new request for the same crawler: a blueprint (with its space), a space, a target. A request
   * that names none of them leaves the window as it is.
   * @override
   */
  retarget(options = {}) {
    if (options.space) this.spaceId = options.space.id ?? '';
    if (options.blueprint) {
      this.#adoptBlueprint(options.blueprint);
      this.targetId = '';
      this.skillIds = [];
      this.lastResult = null;
    }
    if (options.target) this.targetId = options.target.id ?? '';
    return true;
  }

  /**
   * Remember a blueprint passed in (an item, a choice key, or `{ book, recipeId }` for one recipe of a recipe book) and its space.
   * @param {Item|string|{ book: Item, recipeId: string }} blueprint
   */
  #adoptBlueprint(blueprint) {
    if (typeof blueprint === 'string') {
      this.blueprintKey = blueprint;
      return;
    }
    if (blueprint?.book && blueprint.recipeId !== undefined) {
      const { book } = blueprint;
      const inSpace = book.parent?.type === 'personal_space';
      if (inSpace) this.spaceId = book.parent.id;
      this.blueprintKey = `${blueprintKey(inSpace ? 'space' : 'crawler', book)}${SEP}${blueprint.recipeId}`;
      return;
    }
    const parent = blueprint?.parent;
    if (parent?.type === 'personal_space') {
      this.spaceId = parent.id;
      this.blueprintKey = blueprintKey('space', blueprint);
    } else if (blueprint?.id) this.blueprintKey = blueprintKey('crawler', blueprint);
  }

  // ---------------------------------------------------------------------------
  // Reading the choices
  // ---------------------------------------------------------------------------

  /** The personal spaces the crawler owns or occupies. */
  get spaces() {
    return asArray(this.crawler?.getLinkedPersonalSpaces?.());
  }

  /** The space in use: the chosen one, else the crawler's default. */
  get space() {
    if (this.spaceId === NO_SPACE) return null;
    const spaces = this.spaces;
    return spaces.find((s) => s.id === this.spaceId) ?? resolveSpace(this.crawler?.getPersonalSpace?.()) ?? spaces[0] ?? null;
  }

  /**
   * What the crafter can pick, as `{ key, item, source }`. With recipe books, the recipes of the books on the crawler and in
   * the stash join the loose blueprints; a book recipe's `item` is the view `recipeAsBlueprint` makes, and the row also
   * has `book`, `bookItem` and `disciplines`.
   */
  get blueprints() {
    return this.#recipeRows();
  }

  /**
   * Every recipe row this viewer may see, with its item-shaped view and its table types. A book recipe is judged for the
   * crafter (`this.crawler`), not for the viewer's own character (Question 2810 b); a book row keeps its `view`.
   */
  #recipeRows() {
    const space = this.space;
    const isGM = Boolean(globalThis.game?.user?.isGM);
    const readers = this.crawler ? requirementSubject(this.crawler) : undefined;
    const rows = [];
    for (const row of recipeChoices({ crawlerItems: this.crawler?.items ?? [], spaceItems: space?.items ?? [] })) {
      const view = row.recipe ? recipeView(row.recipe, { isGM, reader: this.crawler, readers }) : null;
      if (view && !view.shown) continue;
      const item = row.recipe ? recipeAsBlueprint(row.bookItem, row.recipe) : row.item;
      const disciplines = recipeDisciplines(row.recipe ?? row.item.system, row.bookItem?.system?.book?.discipline);
      rows.push({ ...row, item, disciplines, ...(view ? { view } : {}) });
    }
    return rows;
  }

  /** The ids of the recipe books the crafter's recipes come from (shown or not), for the reader watch. */
  #bookIds() {
    const items = [...(this.crawler?.items ?? []), ...(this.space?.items ?? [])];
    return items.filter((i) => i?.type === 'loot' && isRecipeBookType(i.system?.lootType)).map((i) => i.id);
  }

  /** @override The reader watch redraws the window when the crafter's Skills or a book change what the crafter may see. */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    this.#readerWatch = watchRecipeReader({ reader: () => this.crawler, books: () => this.#bookIds(), onChange: () => this.render() });
  }

  /** @override Records the gated recipes the crafter meets the gate of (queued; written after a pause). */
  async _onRender(context, options) {
    await super._onRender(context, options);
    const byBook = new Map();
    for (const row of this.blueprints) {
      if (!row.view?.recordSeen) continue;
      if (!byBook.has(row.bookItem)) byBook.set(row.bookItem, []);
      byBook.get(row.bookItem).push(row.recipeId);
    }
    for (const [book, keys] of byBook) noteRecipesSeen(book, keys, this.crawler);
  }

  /** @override */
  _onClose(options) {
    this.#readerWatch?.();
    this.#readerWatch = null;
    return super._onClose?.(options);
  }

  /** The blueprint in use: the chosen one if it is still there, else the first. */
  get blueprintChoice() {
    const all = this.blueprints;
    return all.find((b) => b.key === this.blueprintKey) ?? all[0] ?? null;
  }

  /**
   * Gear on the crawler (equipped or carried) that the blueprint's `target` query accepts, then the gear on the vehicles the
   * crafter owns or drives (3.44i; the label names the vehicle).
   */
  targetCandidates(bp, blueprintItem = null) {
    const query = bp?.target;
    const empty = !query || !['all', 'any', 'none'].some((k) => asArray(query[k]).length);
    // An infusion (core p. 227) dunks a potion onto a consumable, so loot with units fits too
    const infusion = craftProcessOf(blueprintItem) === 'infusion';
    const fits = (i) => (i.type === 'gear' || (infusion && i.type === 'loot' && Number(i.system?.quantity) > 0)) && (empty || matchesTagQuery(getItemAllTags(i), query));
    const own = [...(this.crawler?.items ?? [])].filter(fits);
    return [...own, ...vehicleGearFor(this.crawler).filter(fits)];
  }

  /** The `skillIds` array `actor.craft` takes: the pick per step, blank where the default stands. */
  #skillIdsFor(plan) {
    return plan.steps.map((step, i) => {
      const picked = this.skillIds[i];
      return picked && asArray(step.skillOptions).includes(picked) ? picked : (asArray(step.skillOptions)[0] ?? '');
    });
  }

  /** The plan for the current choices (the one `actor.craft` makes again when it runs). */
  #plan(choice, target, template = null) {
    const items = [...(this.crawler?.items ?? [])];
    const space = this.space;
    const floor = getCurrentFloor();
    const linked = !!space && groupLinksCrawler(space, this.crawler);
    const planInput = {
      blueprint: choice.item,
      target,
      template,
      crawler: { items, skills: items.filter((i) => i.type === 'skill'), floor },
      space: craftSpaceInput(space, linked),
      floor,
      clockHours: getFloorTimer(),
      quantity: this.quantity
    };
    // Planned twice, as `actor.craft` does: the first plan names the steps, the second resolves the craftModifiers rows
    // of the skills picked for them. `template` is the resolved output item of an item-mode blueprint, as at craft.
    const draft = planCraft({ ...planInput, modifiers: {} });
    const skills = this.#skillIdsFor(draft).map((id) => items.find((i) => i.id === id) ?? null);
    return planCraft({
      ...planInput,
      modifiers: { resolve: craftModifierResolver(this.crawler, { skills, spaceDoc: space, linked, target, template, blueprint: choice.item }) }
    });
  }

  // ---------------------------------------------------------------------------
  // Context
  // ---------------------------------------------------------------------------

  /**
   * The suffix a recipe's option carries: a player sees "Can't use" on a recipe read but no longer usable; the GM also sees
   * why it is kept from players (Hidden, Unreadable, or Can't use once read). Empty for a recipe anyone may use.
   */
  #viewNote(view) {
    if (!view) return '';
    const isGM = Boolean(globalThis.game?.user?.isGM);
    if (!isGM) return view.usable ? '' : loc('COG.CraftApp.CantUse');
    if (view.hidden) return loc('COG.CraftApp.RecipeHidden');
    if (view.gated && view.gateMet !== true) return loc(view.seen ? 'COG.CraftApp.CantUse' : 'COG.CraftApp.RecipeUnreadable');
    return '';
  }

  /**
   * The marks a recipe's option carries for the requirements its blueprint states and the crafter does not meet: "Needs Rank 10",
   * "Needs tier 5". They are read off the same plan the chosen recipe gets (no second comparison), made with no target and no
   * output template, so a requirement that depends on those is judged once the recipe is picked.
   */
  #needsMarks(row) {
    const plan = this.crawler ? this.#plan(row, null, null) : null;
    if (!plan) return [];
    const top = (code, key) => {
      const steps = plan.warnings.find((w) => w.code === code)?.steps ?? [];
      return Math.max(0, ...steps.map((i) => plan.steps[i]?.[key] ?? 0));
    };
    const rank = top('skillRankLow', 'minSkillRank');
    const tier = top('tableTierLow', 'minTableTier');
    return [rank ? loc('COG.CraftApp.NeedsRank', { need: rank }) : '', tier ? loc('COG.CraftApp.NeedsTier', { need: tier }) : ''].filter(Boolean);
  }

  /** The recipe picker: one select with a group per crafting table type, the search text and count, and the chosen recipe's chips. */
  #recipePickerContext(context, rows, choice) {
    const tableLabel = tableTypeLabel;
    const shown = filterRecipes(rows, this.recipeFilter);
    // The chosen recipe stays in the list while a search hides it, so the select never shows one recipe and plans another.
    const listed = choice && !shown.some((r) => r.key === choice.key) ? [...shown, choice] : shown;
    const label = (row) => {
      const name = row.item.name;
      const marks = [row.book ? this.#viewNote(row.view) : '', ...this.#needsMarks(row)].filter(Boolean);
      const tail = marks.map((m) => ` · ${m}`).join('');
      if (row.book) return loc(row.source === 'space' ? 'COG.CraftApp.OptionBookStash' : 'COG.CraftApp.OptionBook', { name }) + tail;
      return (row.source === 'space' ? loc('COG.CraftApp.OptionStash', { name }) : name) + tail;
    };
    context.recipeGroups = groupByDiscipline(listed, tableLabel).map((group) => ({
      label: group.label,
      options: group.choices.map((row) => ({ value: row.key, label: label(row), selected: row.key === choice?.key }))
    }));
    context.noBlueprintLabel = loc('COG.CraftApp.NoBlueprint');
    context.noneSelected = !choice;
    context.recipeFilter = this.recipeFilter;
    context.rootId = this.id;
    context.filtering = this.recipeFilter.trim() !== '';
    context.filterCount = `${shown.length} / ${rows.length}`;
    context.disciplineChips = (choice?.disciplines ?? []).map((tag) => ({ label: tableLabel(tag), tooltip: choice.book?.name ?? '' }));
  }

  /** @override */
  async _prepareContext(options = {}) {
    const context = await super._prepareContext(options);
    const crawler = this.crawler;
    context.crawler = crawler;
    context.hasCrawler = !!crawler;
    context.floor = getCurrentFloor();
    context.clock = getFloorTimer();

    const space = this.space;
    context.hasSpace = !!space;
    context.spaceOptions = pickOptions(
      [...this.spaces.map((s) => ({ id: s.id, label: s.name })), { id: NO_SPACE, label: loc('COG.CraftApp.NoSpace') }],
      space?.id ?? NO_SPACE
    );

    const blueprints = this.blueprints;
    const choice = this.blueprintChoice;
    this.#recipePickerContext(context, blueprints, choice);
    context.hasBlueprint = !!choice;
    context.blueprintName = choice?.item?.name ?? '';
    context.noBlueprints = blueprints.length === 0;

    context.plan = null;
    context.targetOptions = [];
    context.isEnchantMode = false;
    context.batchable = false;
    context.quantity = this.quantity;
    context.canCraft = false;
    context.result = this.lastResult;
    if (!choice || !crawler) return context;

    const bp = choice.item.system?.blueprint ?? {};
    const enchantMode = bp.mode !== 'item';
    context.isEnchantMode = enchantMode;
    context.batchable = bp.batchable === true;
    context.modeLabel = loc(enchantMode ? 'COG.CraftApp.ModeEnchant' : 'COG.CraftApp.ModeItem');

    let target = null;
    if (enchantMode) {
      const candidates = this.targetCandidates(bp, choice.item);
      target = candidates.find((i) => i.id === this.targetId) ?? null;
      context.targetOptions = pickOptions(
        candidates.map((i) => ({ id: i.id, label: targetLabel(i) })),
        target?.id ?? '',
        { blankLabel: loc('COG.CraftApp.NoTarget') }
      );
      context.noTargets = candidates.length === 0;
    }

    const plan = this.#plan(choice, target, enchantMode ? null : await resolveOutputTemplate(bp));
    const skills = new Map([...(crawler.items ?? [])].filter((i) => i.type === 'skill').map((s) => [s.id, s]));
    const chosen = this.#skillIdsFor(plan);
    // A Concoction or Infusion (core p. 227) takes minutes, as its craft card says; anything else takes hours
    const minutes = plan.process !== '';
    const timeText = (hours) => craftTimeText(hours, minutes);
    context.plan = {
      steps: plan.steps.map((step, i) => {
        const { category: enchantCategory } = step;
        return {
          index: i,
          number: i + 1,
          label: step.label || loc(step.kind === 'mundane' ? 'COG.CraftApp.BaseStep' : 'COG.CraftApp.EnchantStep'),
          kindLabel: step.kind === 'mundane' ? loc('COG.CraftApp.KindMundane') : loc('COG.CraftApp.KindEnchant'),
          categoryLabel: enchantCategory ? loc(getEnchantmentCategory(enchantCategory).label) : '',
          bonusLevel: step.bonusLevel,
          dc: step.dc,
          hours: step.hours,
          time: timeText(step.hours),
          skillOptions: pickOptions(
            asArray(step.skillOptions).map((id) => ({ id, label: loc('COG.CraftApp.SkillRank', { name: skills.get(id)?.name ?? id, rank: skills.get(id)?.system?.rank ?? 0 }) })),
            chosen[i]
          ),
          hasSkillOptions: asArray(step.skillOptions).length > 0,
          tableTier: step.tableBonus?.tier ?? 0,
          tableNames: asArray(step.tableBonus?.used).map((t) => t.name).filter(Boolean).join(', '),
          tableNote: step.modifiers?.tableMultiplier !== undefined && step.modifiers.tableMultiplier !== 1
            ? (step.modifiers.tableMultiplier === 0 ? loc('COG.CraftApp.TableNoBonus') : loc('COG.CraftApp.TableScaled', { base: step.tableBonus?.baseTier ?? 0, mult: step.modifiers.tableMultiplier }))
            : '',
          bonusNote: step.kind === 'enchant' && step.modifiers?.bonusValue > 0 ? loc('COG.CraftApp.BonusValue', { n: step.modifiers.bonusValue }) : '',
          needsTable: step.needsTable === true,
          materials: step.materials.map(materialView),
          junk: step.junk
        };
      }),
      totalHours: plan.totalHours,
      totalTime: timeText(plan.totalHours),
      timeHeader: loc(minutes ? 'COG.CraftApp.MinutesColumn' : 'COG.CraftApp.HoursColumn'),
      totalLabel: loc(minutes ? 'COG.CraftApp.TotalTime' : 'COG.CraftApp.TotalHours'),
      warnings: plan.warnings.map((w) => ({ code: w.code, message: w.message, ruleBreak: w.ruleBreak === true })),
      notices: plan.notices.map((n) => ({ code: n.code, message: n.message })),
      hasWarnings: plan.warnings.length > 0,
      hasNotices: plan.notices.length > 0,
      empty: plan.steps.length === 0
    };
    context.canCraft = plan.steps.length > 0;
    return context;
  }

  // ---------------------------------------------------------------------------
  // Actions
  // ---------------------------------------------------------------------------

  static async #onSetSpace(event, target) {
    this.spaceId = String(target.value ?? '');
    this.blueprintKey = '';
    await this.render();
  }

  static async #onSetBlueprint(event, target) {
    this.blueprintKey = String(target.value ?? '');
    this.targetId = '';
    this.skillIds = [];
    this.lastResult = null;
    await this.render();
  }

  static async #onFilterRecipes(event, target) {
    this.recipeFilter = String(target.value ?? '');
    await this.render();
  }

  static async #onSetTarget(event, target) {
    this.targetId = String(target.value ?? '');
    await this.render();
  }

  static async #onSetSkill(event, target) {
    const step = Number(target.dataset.step);
    if (Number.isInteger(step) && step >= 0) this.skillIds[step] = String(target.value ?? '');
    await this.render();
  }

  static async #onSetQuantity(event, target) {
    const n = Math.floor(Number(target.value));
    this.quantity = Number.isFinite(n) && n >= 1 ? n : 1;
    await this.render();
  }

  /** C8: freeform crafting is a draft blueprint the player writes on its sheet. */
  static async #onNewDraft() {
    if (!this.crawler) return;
    const payload = buildPayload('loot', {
      name: loc('COG.CraftApp.DraftName'),
      system: { lootType: 'blueprint', blueprint: { mode: 'item' } }
    }, { warnings: [] });
    const [item] = await this.crawler.createEmbeddedDocuments('Item', [payload]);
    if (!item) return;
    this.blueprintKey = blueprintKey('crawler', item);
    this.targetId = '';
    this.skillIds = [];
    item.sheet?.render?.({ force: true });
    await this.render();
  }

  static async #onOpenBlueprint() {
    const choice = this.blueprintChoice;
    const book = choice?.bookItem;
    // A book recipe opens in its own window for the book's owner; anyone else reads it on the book's sheet.
    if (book && choice.recipeId && book.isOwner !== false) { await openRecipeWindow(book, choice.recipeId, { reader: this.crawler }); return; }
    (book ?? choice?.item)?.sheet?.render?.({ force: true });
  }

  /** Craft. `actor.craft` asks every Rule Break itself; the app only passes the choices. */
  static async #onCraft() {
    const choice = this.blueprintChoice;
    if (!choice || !this.crawler) return;
    const bp = choice.item.system?.blueprint ?? {};
    const target = bp.mode === 'item' ? null : (this.targetCandidates(bp, choice.item).find((i) => i.id === this.targetId) ?? null);
    const plan = this.#plan(choice, target, bp.mode === 'item' ? await resolveOutputTemplate(bp) : null);
    const result = await this.crawler.craft({
      blueprint: choice.item,
      target,
      // "No personal space" is passed as `false`, so the craft does not fall back to the crawler's own space.
      space: this.spaceId === NO_SPACE ? false : this.space,
      skillIds: this.#skillIdsFor(plan),
      quantity: this.quantity
    });
    this.lastResult = result ? {
      success: result.success === true,
      refused: !!result.refusal,
      summary: result.refusal
        ? loc('COG.CraftApp.Refused')
        : result.nothingEnchanted ? loc('COG.CraftApp.NothingEnchanted') : loc(result.success ? 'COG.CraftApp.Succeeded' : 'COG.CraftApp.Failed'),
      ruleBreak: result.ruleBreak === true
    } : null;
    await this.render();
  }
}

/**
 * The crawler and space a sheet's opener should use: the crawler itself, or (from a space) the first occupant the
 * current user owns.
 * @param {Actor|Item|null} owner a crawler, a personal space, or an item held by one
 * @returns {{ crawler: Actor|null, space: Actor|null }}
 */
export function craftingContextFor(owner) {
  const isActor = owner?.type === 'crawler' || owner?.type === 'personal_space';
  const doc = isActor ? owner : (owner?.parent ?? null);
  if (doc?.type === 'crawler') return { crawler: doc, space: null };
  if (doc?.type === 'personal_space') {
    const user = globalThis.game?.user;
    const crawler = spaceMembers(doc).occupants.find((c) => userOwnsActor(c, user)) ?? null;
    return { crawler, space: doc };
  }
  return { crawler: globalThis.game?.user?.character ?? null, space: null };
}
