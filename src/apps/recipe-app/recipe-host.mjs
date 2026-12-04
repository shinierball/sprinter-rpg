/**
 * The draft the Recipe window edits: one recipe of a recipe book, shown as the blueprint loot item the item sheet's
 * blueprint part already edits. Every change is written straight into the book (no Create step): the host turns itself
 * back into a recipe entry and replaces the stored one. The book is the truth. When the book changes for any other reason
 * (a drop on the book, another client, a second window) the host re-seeds from the stored entry, so a stale draft is
 * never written back over it.
 */
import { ItemDraftHost } from '../item-builder/draft-host.mjs';
import { blankDefaultRecipeImg } from '../../data/builders/recipe-entry.mjs';
import { replaceRecipe, storedRecipe } from '../../documents/item/recipe-books.mjs';
import { blueprintSpecFromRecipe, recipeEntryFromBlueprint, recipeKeyOf } from '../../utils/crafting/recipe-book.mjs';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Call `fn` after the book changes. A real Item fires the `updateItem` hook; a book that is itself an item-builder draft
 * fires no hook, so `fn` joins its `onChange` callback (the draft's own callback keeps running first).
 * @param {object} book an Item, or an `ItemDraftHost`
 * @param {(book: object) => void} fn
 * @returns {() => void} stops the notification
 */
export function onBookChange(book, fn) {
  if (book instanceof ItemDraftHost) {
    const previous = book._onChange;
    const chained = async (changed) => {
      await previous?.(changed);
      fn(changed);
    };
    book._onChange = chained;
    return () => { if (book._onChange === chained) book._onChange = previous; };
  }
  const hook = (changed) => { if (changed?.id === book.id) fn(changed); };
  globalThis.Hooks.on('updateItem', hook);
  return () => globalThis.Hooks.off('updateItem', hook);
}

export class RecipeEntryHost extends ItemDraftHost {
  #book;
  #key;
  #onChange;
  #seen = null;
  #writing = false;

  /**
   * @param {object} book the recipe book (an Item, or an item-builder draft of one)
   * @param {string} key the recipe's id, or `#<index>` while its id is blank
   * @param {{ onChange?: Function }} [options] runs after each change the host writes (the window re-renders)
   */
  constructor(book, key, { onChange = null } = {}) {
    const entry = storedRecipe(book, key);
    super('loot', blueprintSpecFromRecipe(entry ?? {}));
    this.#book = book;
    this.#key = key;
    this.#onChange = onChange;
    this.#seen = entry;
    this.uuid = book?.uuid ?? '';
    this.isOwner = book?.isOwner ?? true;
  }

  /** The book this recipe is in. */
  get book() { return this.#book; }

  /** The recipe's key now (a blank id is filled on the first write). */
  get key() { return this.#key; }

  /** Whether the book still holds the recipe. */
  get exists() { return Boolean(storedRecipe(this.#book, this.#key)); }

  /** Whether the stored recipe differs from the one this host last read or wrote (a foreign change). */
  get stale() {
    const stored = storedRecipe(this.#book, this.#key);
    return Boolean(stored) && !same(stored, this.#seen);
  }

  /** Whether a change to the book is this host's own write in progress. */
  get writing() { return this.#writing; }

  /** Rebuild the draft from the stored recipe. @returns {boolean} false when the book has no such recipe */
  reseed() {
    const entry = storedRecipe(this.#book, this.#key);
    if (!entry) return false;
    const fresh = new ItemDraftHost('loot', blueprintSpecFromRecipe(entry));
    this.document = fresh.document;
    this.name = fresh.name;
    this._rest = fresh._rest;
    this.#seen = entry;
    return true;
  }

  /**
   * Apply changes to the draft, then write the recipe into the book. A draft that is behind the book is re-seeded first.
   * @param {object} changes dotted paths or a nested `system`, as `Document#update` takes them
   * @returns {Promise<RecipeEntryHost>}
   */
  async update(changes = {}) {
    if (this.stale) this.reseed();
    const onChange = this._onChange;
    this._onChange = null;
    try { await super.update(changes); } finally { this._onChange = onChange; }
    await this.#write();
    await this.#onChange?.(this);
    return this;
  }

  async #write() {
    const recipes = this.#book.toObject?.()?.system?.book?.recipes ?? [];
    const blank = this.#key.startsWith('#');
    const taken = recipes.map((r, i) => (recipeKeyOf(r, i) === this.#key ? '' : String(r?.id ?? ''))).filter(Boolean);
    const entry = recipeEntryFromBlueprint(this.toObject(), { id: blank ? '' : this.#key, taken });
    // A recipe with no picture of its own stays blank in the book (the book's list shows its own icon), not the draft's default.
    blankDefaultRecipeImg(entry);
    this.#writing = true;
    try {
      if (!(await replaceRecipe(this.#book, this.#key, entry))) return;
    } finally {
      this.#writing = false;
    }
    const stored = (this.#book.toObject?.()?.system?.book?.recipes ?? []);
    const index = blank ? Number(this.#key.slice(1)) : stored.findIndex((r) => String(r?.id ?? '') === this.#key);
    if (blank) this.#key = recipeKeyOf(stored[index], index);
    this.#seen = stored[index] ?? entry;
  }
}
