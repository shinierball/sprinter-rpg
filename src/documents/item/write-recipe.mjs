/**
 * Write recipe (core p. 184, Alchemy Rank 15: a found potion's recipe can be written down). From a potion the user's
 * crawler holds: below Alchemy Rank 15 a Rule Break is asked (Directive 2); then a recipe book the user owns is chosen (or an
 * Alchemy book started); then the guided recipe creator opens on it, filled in from the potion. The recipe reaches the book
 * only when the author adds it. A write confirmed as a Rule Break is recorded by a chat line once the recipe is added.
 */
import { buildPayload } from '../../data/builders/item-payload.mjs';
import { isRecipeBookType } from '../../models/items/loot-model.mjs';
import { isPotion } from '../../utils/tag/tag-mechanics.mjs';
import { ALCHEMY_TABLE_TAG, WRITE_RECIPE_RANK, potionRecipeSeed, potionSourceUuid, writeRecipeRank } from '../../utils/crafting/potion-recipe.mjs';
import { gearRecipeSeed } from '../../utils/crafting/gear-recipe.mjs';
import { isPlainGear } from '../../utils/gear/item-category.mjs';
import { confirmRuleBreak } from '../../utils/rule-break.mjs';
import { ruleBreakMessageData } from '../../utils/rule-break-visibility.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { openRecipeCreator } from '../../utils/ui/recipe-window-opener.mjs';
import { itemValueBreakdown } from './item-value.mjs';
import { pickOwnedItem } from './item-pick.mjs';

const text = langText({
  'COG.WriteRecipe.RankTitle': 'Write recipe',
  'COG.WriteRecipe.RankAsk': 'You have Alchemy Rank {rank}; writing a recipe needs Rank {need}. Write it anyway as a Rule Break?',
  'COG.WriteRecipe.RankReason': '{writer} has Alchemy Rank {rank}; writing a recipe needs Rank {need}.',
  'COG.WriteRecipe.PickTitle': 'Write recipe',
  'COG.WriteRecipe.PickLabel': 'Write the recipe into',
  'COG.WriteRecipe.PickOk': 'Write',
  'COG.WriteRecipe.Stash': '(stash)',
  'COG.WriteRecipe.StartTitle': 'No recipe book',
  'COG.WriteRecipe.StartAsk': 'You have no recipe book. Start one?',
  'COG.WriteRecipe.NewBookName': 'Recipe Book',
  'COG.WriteRecipe.NoWriter': 'Write recipe needs a crawler holding the potion.',
  'COG.WriteRecipe.NoSource': 'This recipe makes {potion} from the potion you hold. Once it is used up, the GM sets the recipe\'s output to a world or compendium item.',
  'COG.PlainGear.WriteRecipeNoSource': 'This recipe makes {item} from the copy you hold. Once it is gone, the GM sets the recipe\'s output to a world or compendium item.',
  'COG.WriteRecipe.RuleBreakChat': '{writer} wrote the recipe for {potion} into {book} as a Rule Break (Alchemy Rank {rank} of {need}).'
});

/** Who writes: the crawler holding the potion, else (a potion in a stash) the user's own crawler. */
function writerOf(potion) {
  const parent = potion?.parent ?? null;
  if (parent?.type === 'crawler') return parent;
  const own = globalThis.game?.user?.character ?? null;
  return own?.type === 'crawler' ? own : null;
}

/** The recipe books the user may write into: on the writer first, then in the writer's personal space, each marked by where it is. */
function booksOf(writer) {
  const owned = (items) => [...(items ?? [])].filter((i) => i?.type === 'loot' && isRecipeBookType(i.system?.lootType) && i.isOwner !== false);
  const space = writer?.getPersonalSpace?.() ?? null;
  return [
    ...owned(writer?.items).map((item) => ({ item })),
    ...(space ? owned(space.items).map((item) => ({ item, note: text('COG.WriteRecipe.Stash') })) : [])
  ];
}

/** Ask whether to start a recipe book; true only on Yes. */
async function askStartBook() {
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  if (typeof DialogV2?.confirm !== 'function') return false;
  const yes = await DialogV2.confirm({
    window: { title: text('COG.WriteRecipe.StartTitle') },
    content: `<p>${escapeAttr(text('COG.WriteRecipe.StartAsk'))}</p>`,
    modal: true
  });
  return yes === true;
}

/** Start an Alchemy recipe book on the writer, compiled through `buildPayload` like any other content. */
async function startBook(writer) {
  const payload = buildPayload('loot', {
    name: text('COG.WriteRecipe.NewBookName'),
    system: { lootType: 'recipe_book', quantity: 1, book: { discipline: ALCHEMY_TABLE_TAG, recipes: [] } }
  }, { warnings: [] });
  const [created] = (await writer.createEmbeddedDocuments('Item', [payload])) ?? [];
  return created ?? null;
}

/** The book to write into: the only one, else the user's pick, else (on Yes) a new one. Null when cancelled. */
async function chooseBook(writer) {
  const candidates = booksOf(writer);
  if (candidates.length === 1) return candidates[0].item;
  if (candidates.length > 1) {
    return pickOwnedItem(writer, {
      candidates, title: text('COG.WriteRecipe.PickTitle'), label: text('COG.WriteRecipe.PickLabel'), okLabel: text('COG.WriteRecipe.PickOk')
    });
  }
  return (await askStartBook()) ? startBook(writer) : null;
}

/** The chat line of a write confirmed as a Rule Break, stamped as one. */
function postRuleBreak({ writer, potion, book, rank }) {
  const line = text('COG.WriteRecipe.RuleBreakChat', { writer: writer.name, potion: potion.name, book: book.name, rank, need: WRITE_RECIPE_RANK });
  const data = { content: `<p>${escapeAttr(line)}</p>`, speaker: globalThis.ChatMessage?.getSpeaker?.({ actor: writer }) };
  return globalThis.ChatMessage?.create?.(ruleBreakMessageData(data));
}

/**
 * Whether the user may write a recipe from this item: a potion held by an actor the user owns.
 * @param {object} item
 * @returns {boolean}
 */
export function canWriteRecipe(item) {
  return Boolean(item?.parent) && item.isOwner !== false && item.type === 'loot' && isPotion(item);
}

/**
 * Whether the user may write a recipe from this plain Gear item (13.2g, Question 5283 b): plain Gear held
 * by an actor the user owns.
 * @param {object} item
 * @returns {boolean}
 */
export function canWriteGearRecipe(item) {
  return Boolean(item?.parent) && item.isOwner !== false && isPlainGear(item);
}

/**
 * Write a recipe that makes a plain Gear item: the guided recipe creator opens on a book the user chooses, seeded with the item
 * as the blueprint's output (the output a drop or Pick writes). No Rank is asked: the Skill and table are the author's.
 * @param {Item} item
 * @param {{ book?: Item }} [options] `book` skips the choice
 * @returns {Promise<object|null>} the creator window, or null (not plain Gear, no writer, no book)
 */
export async function writeGearRecipe(item, options = {}) {
  if (!canWriteGearRecipe(item)) return null;
  const writer = writerOf(item);
  if (!writer) {
    globalThis.ui?.notifications?.warn?.(text('COG.WriteRecipe.NoWriter'));
    return null;
  }
  const book = options.book ?? await chooseBook(writer);
  if (!book) return null;
  if (!potionSourceUuid(item).fromSource) globalThis.ui?.notifications?.info?.(text('COG.PlainGear.WriteRecipeNoSource', { item: item.name }));
  return openRecipeCreator(book, { seed: gearRecipeSeed(item) });
}

/**
 * Write the recipe of a potion into a recipe book (core p. 184).
 * @param {Item} potion
 * @param {{ book?: Item, ruleBreak?: boolean, interactive?: boolean }} [options] `book` skips the choice; `ruleBreak` and
 *   `interactive` go to the Rank question (`confirmRuleBreak`)
 * @returns {Promise<object|null>} the creator window, or null (not a potion, no writer, refused, no book)
 */
export async function writeRecipe(potion, options = {}) {
  if (!canWriteRecipe(potion)) return null;
  const writer = writerOf(potion);
  if (!writer) {
    globalThis.ui?.notifications?.warn?.(text('COG.WriteRecipe.NoWriter'));
    return null;
  }
  const rank = writeRecipeRank(writer);
  let broke = false;
  if (rank < WRITE_RECIPE_RANK) {
    const data = { writer: writer.name, rank, need: WRITE_RECIPE_RANK };
    const res = await confirmRuleBreak({
      title: text('COG.WriteRecipe.RankTitle'),
      message: text('COG.WriteRecipe.RankAsk', data),
      reason: text('COG.WriteRecipe.RankReason', data),
      options: { ruleBreak: options.ruleBreak === true, interactive: options.interactive }
    });
    if (!res.confirmed) return null;
    broke = true;
  }
  const book = options.book ?? await chooseBook(writer);
  if (!book) return null;
  if (!potionSourceUuid(potion).fromSource) globalThis.ui?.notifications?.info?.(text('COG.WriteRecipe.NoSource', { potion: potion.name }));
  const seed = potionRecipeSeed(potion, itemValueBreakdown(potion).parts);
  const onAdded = broke ? () => postRuleBreak({ writer, potion, book, rank }) : undefined;
  return openRecipeCreator(book, { seed, onAdded });
}
