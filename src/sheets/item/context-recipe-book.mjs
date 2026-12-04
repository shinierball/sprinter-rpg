/**
 * The recipe book part of the loot sheet: a compact list of the book's recipes grouped by crafting table type, with the
 * book's own discipline select above it. Every label, option and tooltip is computed here; the template computes nothing.
 * A recipe's details (mode, materials, steps, tables) go in the row's tooltip so a row never grows.
 */
import { isRecipeBookType } from '../../models/items/loot-model.mjs';
import { groupByDiscipline, recipeAsBlueprint, recipeDisciplines, recipeKeyOf } from '../../utils/crafting/recipe-book.mjs';
import { describeItem, summaryTooltip } from '../../utils/item-describer/index.mjs';
import { recipeView } from '../../utils/crafting/recipe-visibility.mjs';
import { requirementSubject } from '../../utils/character/requirements.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { pickOptions } from '../../utils/ui/field-options.mjs';
import { tableTypeLabel, tableTypeOptions } from '../../documents/actor/space-purchases.mjs';

/** A book holding at least this many recipes shows a search box. */
const RECIPE_SEARCH_MIN = 8;

const DEFAULT_IMG = 'icons/svg/book.svg';

const loc = (key, data) => {
  const i18n = globalThis.game?.i18n;
  if (data && typeof i18n?.format === 'function') return i18n.format(key, data);
  return i18n?.localize?.(key) ?? key;
};

const secretText = langText({
  'COG.RecipeBook.Secret.Hidden': 'Hidden from players',
  'COG.RecipeBook.Secret.Gated': 'Shown only to a reader with {gate}',
  'COG.RecipeBook.Secret.ReadBy': 'Read by: {names}',
  'COG.RecipeBook.Secret.Locked': 'You can read this but not use it: {gate}',
  'COG.RecipeBook.Secret.Count': 'Recipes: {total}. Hidden from players: {hidden}. Shown only to some readers: {gated}.',
  'COG.Hide.Hide': 'Hide from players',
  'COG.Hide.Show': 'Show to players'
});

/** The GM's badge on a recipe's picture: why a player may not see it, and who has read it. Null for a recipe anyone sees. */
export function secretBadge(entry, view) {
  if (!view.hidden && !view.gated) return null;
  const lines = [];
  if (view.hidden) lines.push(secretText('COG.RecipeBook.Secret.Hidden'));
  if (view.gated) lines.push(secretText('COG.RecipeBook.Secret.Gated', { gate: view.gateLines.join(', ') }));
  const seenBy = Array.isArray(entry?.visibility?.seenBy) ? entry.visibility.seenBy : [];
  // The names are display text only: nothing reads them back (Principle 2)
  const names = seenBy.map((uuid) => String(globalThis.fromUuidSync?.(uuid)?.name ?? '')).filter(Boolean);
  if (view.gated && names.length) lines.push(secretText('COG.RecipeBook.Secret.ReadBy', { names: names.join(', ') }));
  return { icon: view.hidden ? 'fa-eye-slash' : 'fa-key', tooltip: lines.join('\n') };
}

/** The tooltip of the GM's count badge: how many recipes the book holds and how many a player may not see in full. Empty when none are kept back. */
function countTooltip(keyed) {
  const hidden = keyed.filter(({ view }) => view.hidden).length;
  const gated = keyed.filter(({ view }) => view.gated && !view.hidden).length;
  return hidden || gated ? secretText('COG.RecipeBook.Secret.Count', { total: keyed.length, hidden, gated }) : '';
}

/** The discipline select: every crafting table type, "Mixed" for none, and a stored tag the list lacks as its own option. */
function disciplineOptions(current) {
  const tables = tableTypeOptions().map(({ tag, label }) => ({ id: tag, label }));
  const options = pickOptions(tables, current, { blankLabel: loc('COG.RecipeBook.Mixed') });
  const stored = String(current ?? '');
  if (stored && !options.some((o) => o.selected)) options.push({ value: stored, label: stored, selected: true });
  return options;
}

/**
 * Sets `context.isRecipeBook` (a recipe book loot item) and, for a book, `context.recipeBook`:
 * `{ disciplineOptions, count, searchable, watchReader, recordSeen, groups: [{ label, rows: [{ id, name, img, modeBadge, usable, gateLines, tooltip }] }] }`.
 * For the GM it adds `gmControls`, `countTooltip` and per row `secret`, `hideLabel`, `hideIcon`; for a player a row that is shown but not usable has `lock`.
 * Only the recipes this viewer may see are listed (`recipeView`); `watchReader` is true when a recipe's Skill gate makes the list depend on the reader, `recordSeen` lists the keys of gated recipes the reader meets and has not yet been recorded on.
 * @param {object} context render context (mutated; `context.system` is the cloned system data)
 * @param {object} item the loot item
 */
export async function buildRecipeBookContext(context, item) {
  context.isRecipeBook = isRecipeBookType(context.system?.lootType);
  if (!context.isRecipeBook) return;
  const book = context.system.book ?? {};
  const recipes = Array.isArray(book.recipes) ? book.recipes : [];
  const tableLabel = tableTypeLabel;
  // Each recipe is keyed by its stored position first, then the ones this viewer may not see are dropped
  const isGM = Boolean(globalThis.game?.user?.isGM);
  // The reader is the viewing user's own assigned character, even on another crawler's book (Question 2810 b)
  const reader = globalThis.game?.user?.character ?? null;
  const readers = reader ? requirementSubject(reader) : undefined;
  const gmControls = isGM;
  const keyed = recipes.map((entry, index) => ({ entry, index, view: recipeView(entry, { isGM, reader, readers }) }));
  const shown = keyed.filter(({ view }) => view.shown);
  const choices = await Promise.all(shown.map(async ({ entry, index, view }) => ({
    disciplines: recipeDisciplines(entry, book.discipline),
    row: {
      id: recipeKeyOf(entry, index),
      name: String(entry?.name ?? '') || loc('COG.RecipeBook.Unnamed'),
      img: String(entry?.img ?? '') || DEFAULT_IMG,
      modeBadge: loc(`COG.RecipeBook.Mode.${entry?.blueprint?.mode === 'item' ? 'item' : 'enchant'}`),
      usable: view.usable,
      gateLines: view.gateLines,
      ...(gmControls ? {
        secret: secretBadge(entry, view),
        hideLabel: secretText(view.hidden ? 'COG.Hide.Show' : 'COG.Hide.Hide'),
        hideIcon: view.hidden ? 'fa-eye' : 'fa-eye-slash'
      } : {}),
      // A recipe the reader has read but no longer meets the gate of: shown, and marked
      ...(!isGM && !view.usable ? { lock: secretText('COG.RecipeBook.Secret.Locked', { gate: view.gateLines.join(', ') }) } : {}),
      tooltip: summaryTooltip(await describeItem(recipeAsBlueprint(item, entry)))
    }
  })));
  context.recipeBook = {
    disciplineOptions: disciplineOptions(book.discipline),
    count: shown.length,
    searchable: shown.length >= RECIPE_SEARCH_MIN,
    ...(gmControls ? { gmControls: true, countTooltip: countTooltip(keyed) } : {}),
    watchReader: keyed.some(({ view }) => view.gated),
    recordSeen: keyed.filter(({ view }) => view.recordSeen).map(({ entry, index }) => recipeKeyOf(entry, index)),
    groups: groupByDiscipline(choices, tableLabel).map((group) => ({ label: group.label, rows: group.choices.map((c) => c.row) }))
  };
}
