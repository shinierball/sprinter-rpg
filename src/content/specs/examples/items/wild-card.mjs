/**
 * src/content/specs/examples/items/wild-card.mjs
 * Unreleased set "Wild Card": a Weakness worse than double, and an item the magic item generator leaves alone.
 * `exampleId('wc', 'i', n)`.
 *   1 Doused in Stage Fuel  a Debuff: Fire does four times the damage, and DR does not count against it
 *   2 Host's Lucky Cufflinks  gear whose magic is in its words alone, tagged `rule.no-magic-base` (bug hunt 5, G-1b)
 *   3 Missed Cue  a Debuff: no Interrupt Actions for two rounds, tagged `rule.no-interrupt` (bug hunt 6, B-4)
 * Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';

export const SPECS = Object.freeze([
  {
    type: 'debuff',
    _id: exampleId('wc', 'i', 1),
    name: 'Doused in Stage Fuel',
    img: 'icons/svg/fire.svg',
    system: {
      identifier: 'doused-in-stage-fuel',
      severity: 'Major',
      description: '<p>The props department regrets the mix-up. Fire does four times the damage to you, and your DR does not count against it. Please stand clear of the pyrotechnics, the candles and the host.</p>',
      defenseModifiers: [
        { kind: 'vulnerability', damageType: 'Fire', multiplier: 4, label: 'Doused in Stage Fuel' },
        { kind: 'suppress_dr', damageType: 'Fire', label: 'Doused in Stage Fuel' }
      ],
      durationConfig: { type: 'rounds', value: 3 }
    }
  },
  {
    type: 'gear',
    _id: exampleId('wc', 'i', 2),
    name: 'Host\'s Lucky Cufflinks',
    img: 'icons/svg/item-bag.svg',
    system: {
      identifier: 'hosts-lucky-cufflinks',
      slot: 'accessory',
      quantity: 1,
      description: '<p>One of a kind, according to the host, who owns nine pairs. Whatever they do is between the wearer and the GM, and the prize department has been told not to hand out "improved" copies: a loot box never makes its magic item out of these.</p>',
      tags: ['kind.gear', 'rule.no-magic-base']
    }
  },
  {
    type: 'debuff',
    _id: exampleId('wc', 'i', 3),
    name: 'Missed Cue',
    img: 'icons/svg/silenced.svg',
    system: {
      identifier: 'missed-cue',
      severity: 'Minor',
      description: '<p>Your cue never came. Until the end of the next round you cannot take Interrupt Actions: no Evade, and no Skill or Spell that cuts in on someone else\'s turn. The floor manager is very sorry and will not be found.</p>',
      tags: ['rule.no-interrupt'],
      durationConfig: { type: 'rounds', value: 2 }
    }
  }
]);
