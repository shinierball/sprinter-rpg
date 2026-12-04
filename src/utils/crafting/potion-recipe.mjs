/**
 * Write recipe (core p. 184, Alchemy Rank 15: a found potion's recipe can be written down). Pure: what a found potion's
 * recipe starts as, and the writer's Alchemy Rank. The recipe makes the potion (item mode) with the Alchemy skill at an Alchemy
 * table (Tables 44 and 45); its Difficulty steps come from what the potion's effects are worth in bonus level and crafting
 * category (p. 225), with no rows: a potion's effects come with the output copy. Ingredients are the GM's (p. 222), so none
 * are written.
 */
import { identityTag } from '../../data/tag-vocabulary.mjs';
import { CRAFT_TAGS } from '../tag/tag-mechanics.mjs';
import { itemIdentifier } from '../identifier.mjs';
import { actingRank } from '../skill/rank-source.mjs';

/** The Alchemy skill's identifier (Table 45: potions need Alchemy). */
const ALCHEMY_SKILL_IDENTIFIER = 'alchemy';

/** The Alchemy Rank that writes the recipe of any potion (core p. 184). */
export const WRITE_RECIPE_RANK = 15;

/** The Alchemy table's tag (Table 44: potions are made at an Alchemy table). */
export const ALCHEMY_TABLE_TAG = `${CRAFT_TAGS.tablePrefix}alchemist`;

/** Appraisal parts that are effects (not a base or a fixed price). */
const EFFECT_USES = new Set(['lasting', 'single']);

const text = (v) => (typeof v === 'string' ? v.trim() : '');

/**
 * The uuid a written recipe names as its output: the compendium or world item the potion came from, else the potion itself.
 * @param {{ uuid?: string, _stats?: { compendiumSource?: string } }} potion
 * @returns {{ uuid: string, fromSource: boolean }}
 */
export function potionSourceUuid(potion) {
  const source = text(potion?._stats?.compendiumSource);
  return source ? { uuid: source, fromSource: true } : { uuid: text(potion?.uuid), fromSource: false };
}

/**
 * The blueprint draft spec a potion's recipe starts from, for `openRecipeCreator(book, { seed })`.
 * @param {{ name?: string, img?: string, uuid?: string, _stats?: object, system?: object }} potion
 * @param {Array<{ label?: string, bonusLevel?: number, category?: string, use?: string }>} parts the potion's appraisal
 *   parts (`itemValueBreakdown(potion).parts`): one Difficulty step per effect with a bonus level above 0
 * @returns {{ name: string, img?: string, system: { lootType: 'blueprint', blueprint: object } }}
 */
export function potionRecipeSeed(potion, parts = []) {
  const name = text(potion?.name);
  const img = text(potion?.img);
  const enchantments = (Array.isArray(parts) ? parts : [])
    .filter((p) => EFFECT_USES.has(p?.use) && Number(p.bonusLevel) > 0)
    .map((p) => ({
      label: text(p.label) || name,
      category: text(p.category) || 'other',
      // A template's bonus level is a whole number; an effect worth a fraction (a short heal over time) rounds, at least 1.
      bonusLevel: Math.max(1, Math.round(Number(p.bonusLevel))),
      materials: [],
      rows: {}
    }));
  return {
    name,
    ...(img ? { img } : {}),
    system: {
      lootType: 'blueprint',
      blueprint: {
        mode: 'item',
        output: { uuid: potionSourceUuid(potion).uuid, identifier: itemIdentifier(potion), name },
        quantity: 1,
        skills: { all: [], any: [identityTag('skill', ALCHEMY_SKILL_IDENTIFIER)], none: [] },
        tables: { all: [ALCHEMY_TABLE_TAG], any: [], none: [] },
        oneRoll: enchantments.length > 1,
        enchantments
      }
    }
  };
}

/**
 * The writer's Alchemy Rank for Write recipe: the best acting Rank (bonuses, the soft cap and a floor rule included) of its
 * Alchemy skill items; 0 with none.
 * @param {{ items?: Iterable<object> }} actor
 * @returns {number}
 */
export function writeRecipeRank(actor) {
  let best = 0;
  for (const item of actor?.items ?? []) {
    if (item?.type !== 'skill' || itemIdentifier(item) !== ALCHEMY_SKILL_IDENTIFIER) continue;
    best = Math.max(best, actingRank(item));
  }
  return best;
}
