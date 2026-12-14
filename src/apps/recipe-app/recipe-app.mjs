/**
 * Sprinter RPG: the Recipe window. It edits one recipe of a recipe book with the item sheet's own blueprint part, tag entry
 * and edit actions, over a `RecipeEntryHost` that writes every change straight into the book. One window per book and
 * recipe. Only `hooks/ready.mjs` imports this module; the book part and the crafting app reach it through
 * `openRecipeWindow`, so it joins no import cycle.
 */
import { SYSTEM_PATH } from '../../constants.mjs';
import { localiseKey as t } from '../../utils/lang-text.mjs';
import { COGDraftFormApp } from '../item-builder/draft-form-app.mjs';
import { draftEditActionsOf } from '../item-builder/item-builder-app.mjs';
import { COGCraftingApp, craftingContextFor } from '../crafting-app.mjs';
import { RecipeEntryHost, onBookChange } from './recipe-host.mjs';
import { ITEM_PART_TEMPLATES } from '../../sheets/item/parts.mjs';
import { prepareItemContext } from '../../sheets/item/prepare-context.mjs';
import { bindTagEntry } from '../../sheets/item/actions-tags.mjs';
import { onEditImage } from '../../sheets/base/edit-image.mjs';
import { secretBadge } from '../../sheets/item/context-recipe-book.mjs';
import { storedRecipe } from '../../documents/item/recipe-books.mjs';
import { recipeView } from '../../utils/crafting/recipe-visibility.mjs';
import { requirementSubject } from '../../utils/character/requirements.mjs';
import { noteRecipesSeen } from '../../documents/item/recipe-seen.mjs';
import { watchRecipeReader } from './reader-watch.mjs';
import { bookKey } from './book-key.mjs';
import { liveFlag } from '../../utils/live-flags.mjs';

const TPL = `${SYSTEM_PATH}/templates/apps/recipe-app`;

/**
 * The window id of a recipe: the book part is `bookKey` (a stored book's uuid, else one key per draft object), so two draft
 * books never share a window. A `#0` key and an empty book stay valid in a DOM id.
 */
function recipeWindowId(book, key) {
  return `cog-recipe-${bookKey(book)}-${String(key)}`.replace(/[^\w-]/g, '_');
}

export class COGRecipeApp extends COGDraftFormApp {
  static DEFAULT_OPTIONS = {
    classes: ['cog-recipe-app', 'cog-sheet-window'],
    window: { title: 'COG.RecipeBook.WindowTitle', icon: 'fa-solid fa-book', resizable: true },
    position: { width: 560, height: 680 },
    actions: {
      ...draftEditActionsOf(),
      editImage: onEditImage,
      craftThisRecipe: COGRecipeApp.#onCraft
    }
  };

  static PARTS = {
    recipeHeader: { template: `${TPL}/header.hbs` },
    findings: ITEM_PART_TEMPLATES.findings,
    blueprint: { template: `${SYSTEM_PATH}/templates/items/parts/blueprint.hbs`, scrollable: [''] },
    tags: ITEM_PART_TEMPLATES.tags,
    description: { template: `${TPL}/description.hbs`, scrollable: [''] }
  };

  #stop = null;
  #stopReader = null;

  /**
   * @param {{ book: object, recipeId: string, reader?: object|null }} options the recipe book (an Item or an item-builder draft), the recipe's key,
   *   and the crawler whose Skills a gate reads (the viewing user's own character when not given)
   */
  constructor({ book, recipeId, reader, ...options } = {}) {
    super({ ...options, id: recipeWindowId(book, recipeId) });
    this.book = book;
    this.reader = reader ?? globalThis.game?.user?.character ?? null;
    this.host = new RecipeEntryHost(book, recipeId, { onChange: () => this.render() });
  }

  /** How this viewer sees the window's recipe (`recipeView`): whether it is shown, usable, and what the GM sees of its secrets. */
  #view() {
    const entry = storedRecipe(this.book, this.host.key);
    const reader = this.reader;
    return recipeView(entry ?? {}, { isGM: Boolean(globalThis.game?.user?.isGM), reader, readers: reader ? requirementSubject(reader) : undefined });
  }

  /** Open the window for a recipe, or bring the open one forward. Null when the book has no such recipe, or the reader may not see it. */
  static async open({ book, recipeId, reader }) {
    if (!book) return null;
    const existing = globalThis.foundry?.applications?.instances?.get(recipeWindowId(book, recipeId));
    if (existing instanceof this) {
      await existing.render({ force: true });
      await existing.focusWindow();
      return existing;
    }
    const app = new this({ book, recipeId, reader });
    if (!app.host.exists || !app.#view().shown) return null;
    return app.render({ force: true });
  }

  /** @override The window follows the book: a foreign change re-seeds the draft, a deleted recipe closes it. */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    this.#stop = onBookChange(this.book, () => this.#bookChanged());
    this.#stopReader = watchRecipeReader({ reader: () => this.reader, onChange: () => this.#bookChanged(true) });
  }

  /** @override Queues the recipe as seen when the reader meets its gate (written after a pause). */
  async _onRender(context, options) {
    await super._onRender(context, options);
    if (this.#view().recordSeen) noteRecipesSeen(this.book, [this.host.key], this.reader);
  }

  /** @override */
  _onClose(options) {
    this.#stop?.();
    this.#stop = null;
    this.#stopReader?.();
    this.#stopReader = null;
    return super._onClose?.(options);
  }

  async #bookChanged(readerChanged = false) {
    const host = this.host;
    if (host.writing) return;
    if (!host.exists || !this.#view().shown) return this.close();
    if (readerChanged) return this.render();
    if (host.stale && host.reseed()) await this.render();
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const host = this.host;
    if (host.stale) host.reseed();
    Object.assign(context, { item: host, document: host, system: host.system, owner: true, editable: host.isOwner, isDraft: true });
    await prepareItemContext(context, host, { rowPreview: this._rowPreview, requirementsOpen: this._requirementsOpen, rankBreaksOpen: this._rankBreaksOpen });
    // "What's missing" for this recipe: the item sheet's own findings (a recipe has no fixes, so no action). Off, the part renders hidden.
    if (!liveFlag('blueprint-checks')) Object.assign(context, { findings: [], hasFindings: false });
    context.bookName = this.book?.name ?? '';
    context.canCraft = Boolean(craftingContextFor(this.book).crawler);
    // The GM's chips: why a player may not see this recipe, and who has read it
    const view = this.#view();
    const badge = globalThis.game?.user?.isGM ? secretBadge(storedRecipe(this.book, host.key), view) : null;
    context.secret = badge ? { icon: badge.icon, lines: badge.tooltip.split('\n') } : null;
    return context;
  }

  /** @override Pressing Enter in the new-tag input adds the tag. */
  async _attachPartListeners(partId, htmlElement, options) {
    await super._attachPartListeners(partId, htmlElement, options);
    if (partId === 'tags') bindTagEntry(htmlElement, () => this.host, () => true);
  }

  /** @override A non-owner reads the recipe; every control is dropped from the form. */
  get isEditable() { return this.host?.isOwner !== false; }

  /** Open the crafting app on this recipe, for the crawler that holds the book. */
  static #onCraft() {
    const { crawler, space } = craftingContextFor(this.book);
    if (!crawler) {
      globalThis.ui?.notifications?.warn?.(t('COG.CraftApp.NoCrawlerForBlueprint'));
      return;
    }
    COGCraftingApp.open({ crawler, space, blueprint: { book: this.book, recipeId: this.host.key } });
  }
}
