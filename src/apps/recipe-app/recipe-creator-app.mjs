/**
 * Sprinter RPG: the guided recipe creator. A paged window over an in-memory blueprint draft (`ItemDraftHost`): what the recipe
 * makes, what it needs, its materials and enchantments, then a review. Nothing reaches the book until Add: the draft is
 * compiled by `buildRecipeEntry` and appended through `addRecipeFromSpec`. The pages are the item sheet's own blueprint
 * markup (one thin wrapper per page), so every control and action is the sheet's. Later edits are the Recipe window's. Only
 * `hooks/ready.mjs` imports this module; the book part reaches it through `openRecipeCreator`, so it joins no import cycle.
 */
import { SYSTEM_PATH } from '../../constants.mjs';
import { localiseKey as t } from '../../utils/lang-text.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { COGPagedDraftApp } from '../item-builder/paged-draft-app.mjs';
import { ItemDraftHost } from '../item-builder/draft-host.mjs';
import { bookKey } from './book-key.mjs';
import { draftEditActionsOf } from '../item-builder/item-builder-app.mjs';
import { RECIPE_CREATOR_PAGES } from '../../data/builders/recipe-creator-pages.mjs';
import { addRecipeFromSpec } from '../../documents/item/recipe-books.mjs';
import { ITEM_PART_TEMPLATES } from '../../sheets/item/parts.mjs';
import { prepareItemContext } from '../../sheets/item/prepare-context.mjs';
import { bindTagEntry } from '../../sheets/item/actions-tags.mjs';
import { onEditImage } from '../../sheets/base/edit-image.mjs';
import { openRecipeWindow } from '../../utils/ui/recipe-window-opener.mjs';
import { getCurrentFloor } from '../../utils/floor/current-floor.mjs';
import { recipeEntryFromBlueprint } from '../../utils/crafting/recipe-book.mjs';
import { recipeReadout } from '../../utils/crafting/recipe-readout.mjs';
import { craftTimeText } from '../../utils/crafting/craft-text.mjs';
import { tableTypeLabel } from '../../documents/actor/space-purchases.mjs';
import { sizeName } from '../../data/sizes.mjs';
import { committing } from '../../utils/ui/creator-footer.mjs';

const TPL = `${SYSTEM_PATH}/templates/apps/recipe-creator`;
const BUILDER_TPL = `${SYSTEM_PATH}/templates/apps/item-builder`;

/** The two modes of a recipe, as the tiles show them. */
const MODE_TILES = Object.freeze([
  { mode: 'item', icon: 'fa-cube' },
  { mode: 'enchant', icon: 'fa-wand-magic-sparkles' }
]);

let seededCount = 0;

const windowId = (suffix) => `cog-recipe-creator-${suffix}`.replace(/[^\w-]/g, '_');

/** The draft a creator starts from: item mode, needing the book's discipline table when it has one, then the caller's seed laid over it. */
function recipeSeed(book, seed) {
  const discipline = String(book?.toObject?.()?.system?.book?.discipline ?? '').trim();
  const base = { name: '', system: { lootType: 'blueprint', blueprint: { mode: 'item', ...(discipline ? { tables: { all: [discipline] } } : {}) } } };
  return seed ? globalThis.foundry.utils.mergeObject(base, structuredClone(seed), { inplace: false }) : base;
}

/** A step's time: minutes for a concoction or infusion, else hours with their unit. */
function timeText(hours, minutes) {
  return minutes ? craftTimeText(hours, true) : t('COG.RecipeCreator.Readout.Time', { time: craftTimeText(hours, false) });
}

/**
 * What the draft costs by its own rules, as the pages draw it: chips for Makes and Needs, one line per step, a total.
 * The plan is `planCraft`'s on the current floor (the crafting app's floor), with no crafter in it.
 */
function readoutContext(host, bookDiscipline) {
  const floor = getCurrentFloor();
  const entry = recipeEntryFromBlueprint(host.toObject(), { id: 'draft' });
  const readout = recipeReadout(entry, { floor, bookDiscipline });
  const minutes = readout.process !== '';
  const { base } = readout;
  const R = (key, data) => t(`COG.RecipeCreator.Readout.${key}`, data);
  const makes = [];
  if (base) {
    const size = sizeName(entry.blueprint.size);
    makes.push(
      { label: R('Junk', { n: base.junk }), tooltip: R(base.extraJunk > 0 ? 'JunkTipExtra' : 'JunkTip', { size, n: base.sizeJunk, extra: base.extraJunk }) },
      { label: timeText(base.hours, minutes), tooltip: R('TimeTip') },
      { label: R('Dc', { n: base.dc }), tooltip: base.dcSet ? R('DcSetTip') : R('DcTip', { floor }) }
    );
  }
  const steps = readout.steps.map((step, index) => ({
    n: R('Step', { n: index + 1 }), label: step.label, dc: R('Dc', { n: step.dc }), time: timeText(step.hours, minutes), enchant: step.kind === 'enchant'
  }));
  return {
    makes,
    makesHint: entry.blueprint.mode === 'item' && !base ? R('NoSize') : '',
    needs: (readout.disciplines.length ? readout.disciplines : ['']).map((tag) => ({ label: tableTypeLabel(tag), tooltip: R('NeedsTip') })),
    steps,
    enchantSteps: steps.filter((step) => step.enchant),
    total: R('Total', { time: timeText(readout.totalHours, minutes) }),
    empty: readout.empty,
    emptyLabel: R('Empty')
  };
}

const confirmDiscard = async () => Boolean(await globalThis.foundry?.applications?.api?.DialogV2?.confirm?.({
  window: { title: t('COG.RecipeCreator.DiscardTitle') },
  content: `<p>${escapeAttr(t('COG.RecipeCreator.DiscardMessage'))}</p>`,
  yes: { default: false },
  no: { default: true },
  modal: true
}));

export class COGRecipeCreatorApp extends COGPagedDraftApp {
  static DEFAULT_OPTIONS = {
    classes: ['cog-recipe-creator-app', 'cog-sheet-window'],
    window: { title: 'COG.RecipeCreator.Title', icon: 'fa-solid fa-book-medical', resizable: true },
    position: { width: 560, height: 680 },
    actions: {
      ...draftEditActionsOf(),
      editImage: onEditImage,
      addRecipe: committing(COGRecipeCreatorApp.#onAdd),
      addAndEditRecipe: committing(COGRecipeCreatorApp.#onAddAndEdit)
    }
  };

  static PARTS = {
    nav: { template: `${BUILDER_TPL}/nav.hbs` },
    recipeHeader: { template: `${SYSTEM_PATH}/templates/apps/recipe-app/header.hbs` },
    tags: ITEM_PART_TEMPLATES.tags,
    description: { template: `${SYSTEM_PATH}/templates/apps/recipe-app/description.hbs`, scrollable: [''] },
    rcMakes: { template: `${TPL}/makes.hbs`, scrollable: [''] },
    rcNeeds: { template: `${TPL}/needs.hbs`, scrollable: [''] },
    rcMaterials: { template: `${TPL}/materials.hbs`, scrollable: [''] },
    rcEnchantments: { template: `${TPL}/enchantments.hbs`, scrollable: [''] },
    rcReview: { template: `${TPL}/review.hbs`, scrollable: [''] },
    footer: { template: `${BUILDER_TPL}/footer.hbs` }
  };

  /** What the draft was when the window opened: closing is silent while it still equals this. */
  #startSpec;

  /**
   * @param {{ book: object, seed?: object|null, windowKey?: string, onAdded?: Function }} options the recipe book (an Item or
   *   an item-builder draft), a partial blueprint draft spec to start from, and what runs with the stored id once it is added
   */
  constructor({ book, seed = null, windowKey, onAdded, ...options } = {}) {
    super({ ...options, id: windowId(windowKey ?? bookKey(book)) });
    this.book = book;
    this.onAdded = typeof onAdded === 'function' ? onAdded : null;
    this.seeded = Boolean(seed);
    this.page = RECIPE_CREATOR_PAGES[0].id;
    this.host = new ItemDraftHost('loot', recipeSeed(book, seed), { onChange: () => this.render() });
    this.#startSpec = JSON.stringify(this.host.toSpec());
  }

  /**
   * Open a creator for the book. An unseeded open brings the book's open unseeded creator forward; a seeded open always
   * gets its own window. Null for a book the user may not edit.
   */
  static async open({ book, seed = null, onAdded } = {}) {
    if (!book) return null;
    if (book.isOwner === false) {
      globalThis.ui?.notifications?.warn?.(t('COG.RecipeCreator.NotEditable'));
      return null;
    }
    const key = bookKey(book);
    const instances = globalThis.foundry?.applications?.instances;
    if (!seed) {
      const existing = instances?.get(windowId(key));
      if (existing instanceof this && existing.book === book && !existing.seeded) {
        await existing.render({ force: true });
        await existing.focusWindow();
        return existing;
      }
    }
    const crowded = seed || instances?.has(windowId(key));
    const windowKey = crowded ? `${key}-s${++seededCount}` : key;
    return new this({ book, seed, windowKey, onAdded }).render({ force: true });
  }

  /** @override */
  _pages() { return RECIPE_CREATOR_PAGES; }

  /** @override */
  get isEditable() { return true; }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const host = this.host;
    Object.assign(context, { item: host, document: host, system: host.system, owner: true, editable: true, isDraft: true });
    await prepareItemContext(context, host, { rowPreview: this._rowPreview, requirementsOpen: this._requirementsOpen, rankBreaksOpen: this._rankBreaksOpen });
    const bookName = String(this.book?.name ?? this.book?.placeholder ?? '');
    context.bookName = bookName;
    context.canCraft = false;
    if (context.blueprint) context.blueprint.modeTiles = true;
    const mode = host.system?.blueprint?.mode;
    context.modeTiles = MODE_TILES.map(({ mode: id, icon }) => ({
      mode: id, icon, checked: mode === id,
      label: t(`COG.RecipeCreator.Mode.${id}.Label`), hint: t(`COG.RecipeCreator.Mode.${id}.Hint`)
    }));
    context.readout = readoutContext(host, String(this.book?.toObject?.()?.system?.book?.discipline ?? '').trim());
    this._pageContext(context);
    Object.assign(context, {
      kindIcon: 'fa-book',
      kindLabel: bookName,
      createAction: 'addRecipe',
      createLabel: 'COG.RecipeCreator.Add',
      secondaryAction: 'addAndEditRecipe',
      secondaryLabel: 'COG.RecipeCreator.AddAndEdit',
      footerNote: 'COG.RecipeCreator.Footer.Note'
    });
    return this._addCreatorFooter(context);
  }

  /** @override Pressing Enter in the new-tag input adds the tag. */
  async _attachPartListeners(partId, htmlElement, options) {
    await super._attachPartListeners(partId, htmlElement, options);
    if (partId === 'tags') bindTagEntry(htmlElement, () => this.host, () => true);
  }

  /** Whether the draft differs from what the window opened with. */
  get changed() { return JSON.stringify(this.host.toSpec()) !== this.#startSpec; }

  /** @override An added or untouched draft closes at once; a changed one asks first. */
  async close(options = {}) {
    if (!options.added && this.changed && !(await confirmDiscard())) return this;
    return super.close(options);
  }

  /** Add the draft to the book; null (with a notice) when the book no longer exists. */
  async #addToBook() {
    if (this.book?.collection?.has?.(this.book.id) === false) {
      globalThis.ui?.notifications?.warn?.(t('COG.RecipeCreator.BookGone'));
      return null;
    }
    const warnings = [];
    const id = await addRecipeFromSpec(this.book, this.host.toSpec(), { warnings });
    await this.onAdded?.(id);
    return id;
  }

  static async #onAdd() {
    if ((await this.#addToBook()) === null) return;
    await this.close({ added: true });
  }

  static async #onAddAndEdit() {
    const id = await this.#addToBook();
    if (id === null) return;
    await this.close({ added: true });
    await openRecipeWindow(this.book, id);
  }
}
