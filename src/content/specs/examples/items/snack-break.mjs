/**
 * src/content/specs/examples/items/snack-break.mjs
 * Unreleased set "Snack Break": the two documents of hunger. `exampleId('sb', 'i', 1)` is a debuff whose duration is the
 * state "Until the crawler eats" (`durationConfig.type: until_fed`): a long rest and a cure-all leave it, eating ends it.
 * `exampleId('sb', 'i', 2)` is a gear item whose `checkModifiers` row reads `check.resist` plus
 * `situation.hunger_thirst`, so it adds to the check made to resist hunger and thirst and to no other. All text is original.
 */
import { exampleId } from '../ids.mjs';

const q = (all = [], any = [], none = []) => ({ all, any, none });

export const SPECS = Object.freeze([
  {
    type: 'debuff',
    _id: exampleId('sb', 'i', 1),
    name: 'Craft Table Withdrawal',
    img: 'icons/svg/downgrade.svg',
    system: {
      identifier: 'craft-table-withdrawal',
      severity: 'Minor',
      description: '<p>The spread was cleared at noon and nobody told your stomach. You take a -1 penalty on Charisma checks. Sleeping does not help, and neither does a cure for everything: it ends when you eat.</p>',
      duration: 'Until the crawler has eaten',
      checkModifiers: [{ kind: 'bonus', value: -1, label: 'Hangry on camera', condition: q(['stat.cha']) }],
      durationConfig: { type: 'until_fed', value: 0 }
    }
  },
  {
    type: 'gear',
    _id: exampleId('sb', 'i', 2),
    name: 'Emergency Contestant Granola',
    img: 'icons/svg/pawprint.svg',
    system: {
      identifier: 'emergency-contestant-granola',
      slot: 'accessory',
      description: '<p>A bar of oats and legal disclaimers, sealed in your pocket until further notice. While you wear it, you get +1 on a check to resist hunger and thirst. The bar is never eaten; the rules say that would be a different item.</p>',
      checkModifiers: [
        { kind: 'bonus', value: 1, label: 'Something in the pocket', condition: q(['check.resist', 'situation.hunger_thirst']) }
      ]
    }
  }
]);
