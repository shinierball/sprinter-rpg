/**
 * src/content/specs/examples/items/recipe-binders.mjs
 * Release set "Recipe Binders": two recipe books, each a loot item whose `book.recipes[]` are blueprints.
 * `exampleId('rb', 'i', 1..3)`.
 *   1  Craft Services Binder (Props)   discipline Prop Shop; four recipes: an enchant, an item recipe, a locked enchant and one gated on a Skill Rank
 *   2  Green Room Mixology Binder      discipline Alchemy; four recipes, one tagged Concoction, one with no table of its own, one asking for a Skill Rank and a table tier, one hidden
 *   3  Spare Clipboard                 the plain item the binder's item recipe makes
 * Two recipes carry `visibility`: Breakaway Chair (Props) is shown only to a reader with Backstage Brawling at Rank 2, and
 * Producer's Special (Mixology) is hidden from every player. `seenBy` is play state and never authored.
 * Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';
import { exampleUuid } from '../refs.mjs';
import { CRAFT_TAGS } from '../../../../utils/tag/tag-mechanics.mjs';

const id = (n) => exampleId('rb', 'i', n);
const q = (all = [], any = [], none = []) => ({ all, any, none });

const PROPS = 'crafting.table.props';
const ALCHEMIST = 'crafting.table.alchemist';
const SIGNAGE = 'crafting.recipe.signage';
const CRAFTING_SKILLS = q(['skillGroup.crafting']);
const CLIPBOARD_ID = id(3);
const BRAWLING_GATE = { kind: 'skillRank', identifier: 'backstage-brawling', value: 2 };

/** An enchant recipe with one stat step; stat bonuses are Difficulty 10 + 2 x bonus. */
const enchantStep = (stepId, label, stat, materials) => ({
  id: stepId,
  label,
  property: '',
  category: 'stat',
  bonusLevel: 1,
  materials,
  rows: { grants: [{ kind: 'stat', stat, value: 1, label }] }
});

export const SPECS = Object.freeze([
  {
    type: 'loot',
    _id: id(1),
    name: 'Craft Services Binder (Props)',
    img: 'icons/svg/book.svg',
    system: {
      identifier: 'craft-services-binder-props',
      description: '<p>Laminated. Every page says CONFIDENTIAL in a font that is not. Holding it is enough: every recipe inside shows up in the crafting window, grouped under the table it needs.</p>',
      lootType: 'recipe_book',
      quantity: 1,
      book: {
        discipline: PROPS,
        recipes: [
          {
            id: 'rhinestone-lanyard',
            name: 'Rhinestone Lanyard',
            identifier: 'rhinestone-lanyard',
            tags: [],
            description: '<p>Glue rhinestones to a lanyard until it is a lanyard in name only. The item you pick gets +1 Charisma while it is worn. One tub of glitter and two pieces of Misc. Junk, at a Prop Shop table.</p>',
            blueprint: {
              mode: 'enchant',
              skills: CRAFTING_SKILLS,
              tables: q([PROPS]),
              enchantments: [
                enchantStep('rhinestone-lanyard', 'Rhinestone Lanyard', 'cha', [
                  { label: 'Suspicious Glitter', identifier: 'suspicious-glitter', quantity: 1, salvageable: true },
                  { label: 'Misc. Junk', query: q(['material.misc_junk']), quantity: 2, salvageable: true }
                ])
              ]
            }
          },
          {
            id: 'spare-clipboard',
            name: 'Spare Clipboard',
            identifier: 'spare-clipboard',
            tags: [],
            description: '<p>A board, a clip and a promise that it is for someone else. Makes one small item. The size gives its hours and junk, and its Difficulty is that of any plain item on the floor.</p>',
            blueprint: {
              mode: 'item',
              output: { uuid: exampleUuid('examples-items', 'Item', CLIPBOARD_ID), identifier: 'spare-clipboard', name: 'Spare Clipboard' },
              quantity: 1,
              size: 'small',
              skills: CRAFTING_SKILLS,
              tables: q([PROPS])
            }
          },
          {
            id: 'cue-card-glow',
            name: 'Cue Card Glow',
            identifier: 'cue-card-glow',
            tags: [SIGNAGE],
            description: '<p>Makes a cue card visible from the back of the room, and from the next room. Tagged Signage: it stays locked until a studio that holds the Signage license unlocks it.</p>',
            blueprint: {
              mode: 'enchant',
              skills: CRAFTING_SKILLS,
              tables: q([PROPS]),
              enchantments: [
                enchantStep('cue-card-glow', 'Cue Card Glow', 'cha', [
                  { label: 'Misc. Junk', query: q(['material.misc_junk']), quantity: 1, salvageable: true }
                ])
              ]
            }
          },
          {
            id: 'breakaway-chair',
            name: 'Breakaway Chair',
            identifier: 'breakaway-chair',
            tags: [],
            description: '<p>A chair that looks sturdy until someone is thrown into it. The page is only shown to a crawler who already knows how to be thrown: Backstage Brawling at Rank 2.</p>',
            visibility: { hidden: false, requires: [BRAWLING_GATE] },
            blueprint: {
              mode: 'enchant',
              skills: CRAFTING_SKILLS,
              tables: q([PROPS]),
              enchantments: [
                enchantStep('breakaway-chair', 'Breakaway Chair', 'dex', [
                  { label: 'Misc. Junk', query: q(['material.misc_junk']), quantity: 2, salvageable: true }
                ])
              ]
            }
          }
        ]
      }
    }
  },
  {
    type: 'loot',
    _id: id(2),
    name: 'Green Room Mixology Binder',
    img: 'icons/svg/book.svg',
    system: {
      identifier: 'green-room-mixology-binder',
      description: '<p>Sticky in a way the sheet protectors did not prevent. Each recipe ends with the same note: do not serve to the talent.</p>',
      lootType: 'recipe_book',
      quantity: 1,
      book: {
        discipline: ALCHEMIST,
        recipes: [
          {
            id: 'intermission-fizz',
            name: 'Intermission Fizz',
            identifier: 'intermission-fizz',
            tags: [CRAFT_TAGS.processConcoction],
            description: '<p>Something orange, poured over something clear, during a commercial break. Tagged Concoction: each step takes minutes and every ingredient is used up.</p>',
            blueprint: {
              mode: 'enchant',
              skills: CRAFTING_SKILLS,
              tables: q([ALCHEMIST]),
              target: q(['usage.consumable']),
              enchantments: [
                enchantStep('intermission-fizz', 'Intermission Fizz', 'con', [
                  { label: 'Misc. Junk', query: q(['material.misc_junk']), quantity: 1, salvageable: false }
                ])
              ]
            }
          },
          {
            id: 'encore-shot',
            name: 'Encore Shot',
            identifier: 'encore-shot',
            tags: [],
            description: '<p>Whatever is left in the bottom of the other recipe. It names no table of its own, so the binder files it under its own: Alchemy.</p>',
            blueprint: {
              mode: 'enchant',
              skills: CRAFTING_SKILLS,
              target: q(['usage.consumable']),
              enchantments: [
                enchantStep('encore-shot', 'Encore Shot', 'str', [
                  { label: 'Misc. Junk', query: q(['material.misc_junk']), quantity: 1, salvageable: false }
                ])
              ]
            }
          },
          {
            id: 'sweeps-week-spritzer',
            name: 'Sweeps Week Spritzer',
            identifier: 'sweeps-week-spritzer',
            tags: [],
            description: '<p>A drink for a crawler who has done this before, at a bar that has too. It asks for Rank 4 in the Skill and a tier 2 Alchemy table. Short of either, the crafting window warns and asks for a Rule Break.</p>',
            blueprint: {
              mode: 'enchant',
              skills: CRAFTING_SKILLS,
              tables: q([ALCHEMIST]),
              target: q(['usage.consumable']),
              minSkillRank: 4,
              minTableTier: 2,
              enchantments: [
                enchantStep('sweeps-week-spritzer', 'Sweeps Week Spritzer', 'con', [
                  { label: 'Misc. Junk', query: q(['material.misc_junk']), quantity: 1, salvageable: false }
                ])
              ]
            }
          },
          {
            id: 'producers-special',
            name: "Producer's Special",
            identifier: 'producers-special',
            tags: [],
            description: '<p>The recipe the producer keeps for the producer. It is hidden from every player; the Game Master sees it, and can turn the hide off when the producer is feeling generous.</p>',
            visibility: { hidden: true, requires: [] },
            blueprint: {
              mode: 'enchant',
              skills: CRAFTING_SKILLS,
              target: q(['usage.consumable']),
              enchantments: [
                enchantStep('producer-s-special', "Producer's Special", 'int', [
                  { label: 'Misc. Junk', query: q(['material.misc_junk']), quantity: 1, salvageable: false }
                ])
              ]
            }
          }
        ]
      }
    }
  },
  {
    type: 'gear',
    _id: CLIPBOARD_ID,
    name: 'Spare Clipboard',
    img: 'icons/svg/book.svg',
    system: {
      identifier: 'spare-clipboard',
      description: '<p>Holds one sheet of paper and all of your authority.</p>',
      slot: 'accessory',
      isWeapon: false
    }
  }
]);
