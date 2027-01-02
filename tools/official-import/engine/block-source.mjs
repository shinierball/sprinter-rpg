/**
 * tools/official-import/engine/block-source.mjs
 * PLAN 17.7b (design D8, D8.2a.5 S6, D8.6). The text source the importer window lends to the system's Sourcery
 * import: `{ id, label, books, blockFor(entryId, kind), prepare() }`. `prepare()` opens the sealed bundle and the recipes;
 * `blockFor` finds the official document the recipe pairs with our document (its `_id` first, its name hash when the `_id` is
 * gone) and builds the block `moduleBlock` gives. `tableFor(recipe)` lends the module's rows for one of our table recipes (17.11, D12;
 * the system does not ask for them yet, Question 6410). `books` are the books of each module whose journal entry is in the bundle (D8.6). Pure
 * against injected `open`, `loadRecipe` and `parse`; the glue is foundry/source.mjs.
 */
import { moduleBlock } from './module-blocks.mjs';
import { TABLE_NOTHING, moduleTable } from './module-tables.mjs';
import { BOOK_MODULE, indexBundle, officialDocumentOf } from './match.mjs';

/** The id and label the source registers under. */
export const BLOCK_SOURCE_ID = 'official-modules';
export const BLOCK_SOURCE_LABEL = "the publisher's modules";

/** Our Sourcery kind to the recipe's kind word (a buff and a debuff are both a `condition`; a character is a `pregen`; an achievement is paired by hand, 17.9). */
const RECIPE_KIND = Object.freeze({ skill: 'skill', spell: 'spell', race: 'race', class: 'class', mob: 'mob', gear: 'gear', achievement: 'achievement', buff: 'condition', debuff: 'condition', character: 'pregen' });

/**
 * @param {object} io
 * @param {() => Promise<{ bundle: object|null, problems?: string[] }>} io.open opens the sealed bundle (read, not spent)
 * @param {(name: 'documents'|'journals') => Promise<{ entries: object[] }>} io.loadRecipe a match recipe through its reader
 * @param {(html: string) => Document} io.parse
 */
export function createBlockSource({ open, loadRecipe, parse }) {
  let index = null;
  let entries = new Map();
  let books = [];
  const cache = new Map();
  const tables = new Map();

  /** The module's table of one of our recipes, read once: `{ rows, reason }`; the recipe entry's `id` is our table's `_id`. */
  const tableOf = (recipe) => {
    const entry = entries.get(recipe?._id);
    if (!entry || entry.kind !== 'table') return { rows: null, reason: TABLE_NOTHING.missing };
    if (!tables.has(entry.id)) tables.set(entry.id, moduleTable(officialDocumentOf(index, entry), recipe, parse));
    return tables.get(entry.id);
  };

  const source = {
    id: BLOCK_SOURCE_ID,
    label: BLOCK_SOURCE_LABEL,
    get books() { return books; },

    async prepare() {
      const { bundle, problems = [] } = await open();
      if (!bundle) throw new Error(problems[0] ?? 'the bundle could not be opened');
      const [documents, journals] = await Promise.all([loadRecipe('documents'), loadRecipe('journals')]);
      cache.clear();
      tables.clear();
      index = indexBundle(bundle);
      entries = new Map((documents.entries ?? []).map((e) => [e.id, e]));
      // A book is provided when the journal entry of the module that prints it is in the bundle (D8.6): the core module prints the
      // core book, the starter set the other five books of that box.
      const present = new Set((journals.entries ?? []).filter((j) => index.journalIds.has(`${j.module}.${j.entry}`)).map((j) => j.module));
      books = Object.entries(BOOK_MODULE).filter(([, module]) => present.has(module)).map(([book]) => book);
      return source;
    },

    blockFor(id, kind) {
      const entry = entries.get(id);
      if (!entry || RECIPE_KIND[kind] !== entry.kind) return null;
      const key = `${id}:${kind}`;
      if (!cache.has(key)) {
        const doc = officialDocumentOf(index, entry);
        cache.set(key, doc ? moduleBlock(doc, kind, entry, parse) : null);
      }
      return cache.get(key);
    },

    /** `{ rows: [{ range, cells }] }` for our table recipe, or null when the table takes nothing from the module (D12). */
    tableFor: (recipe) => { const { rows } = tableOf(recipe); return rows ? { rows } : null; },

    /** Why `tableFor` gave null (a `TABLE_NOTHING` word), or null when it gave rows. */
    tableReason: (recipe) => tableOf(recipe).reason,
  };
  return source;
}
