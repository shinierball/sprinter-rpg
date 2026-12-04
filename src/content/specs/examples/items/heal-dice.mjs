/**
 * src/content/specs/examples/items/heal-dice.mjs
 * Unreleased set "Heal Dice": heals that roll. `exampleId('hd', 'i', 1..3)`: 1 a self spell whose heal is `1d4`, becomes
 * `1d6` at Rank 5 and `2d6` at Rank 10 (the break also runs a short rest's benefits) and reaches `full` at Rank 15
 * (`healing.barsFormula` on the base and on rank breaks, `healing.restBenefit`); 2 a touch spell whose heal is `rank`
 * (the Rank's damage die) with a flat Health Bar bonus from Rank 5; 3 a Skill that heals one more Health Bar slot per
 * degree above a Standard Success (`healing.perDegree`). All text is original.
 */
import { exampleId } from '../ids.mjs';

export const SPECS = Object.freeze([
  {
    type: 'spell',
    _id: exampleId('hd', 'i', 1),
    name: 'Intermission Pep Talk',
    img: 'icons/svg/regen.svg',
    system: {
      identifier: 'intermission-pep-talk',
      rank: 1,
      duration: 'Instantaneous',
      stat: 'cha',
      manaCost: 3,
      range: 'Self',
      checkType: 'passive',
      healing: { hasHealing: true, barsFormula: '1d4', targetFilter: 'self' },
      rankBreaks: {
        rank5: { rank: 5, healing: { barsFormula: '1d6' } },
        rank10: { rank: 10, healing: { barsFormula: '2d6', restBenefit: 'short' } },
        rank15: { rank: 15, healing: { barsFormula: 'full' } }
      },
      description: '<p>You tell yourself the cameras are off. Roll 1d4 Health Bar slots back. At Rank 5 the number is 1d6. At Rank 10 it is 2d6 and you also get the benefits of a short rest, as if you had sat down. At Rank 15 the talk is so good you are healed to full.</p>'
    }
  },
  {
    type: 'spell',
    _id: exampleId('hd', 'i', 2),
    name: 'Clap Track Placard',
    img: 'icons/svg/sound.svg',
    system: {
      identifier: 'clap-track-placard',
      rank: 1,
      duration: 'Instantaneous',
      stat: 'cha',
      manaCost: 3,
      range: 'Touch',
      checkType: 'passive',
      healing: { hasHealing: true, barsFormula: 'rank', targetFilter: 'allies' },
      rankBreaks: {
        rank5: { rank: 5, healing: { barsBonus: 1 } },
        rank10: { rank: 10, healing: { barsBonus: 1 } }
      },
      description: '<p>Flip the sign over someone and the room claps them better. They regain as many Health Bar slots as the roll of your Rank\'s damage die: a flat 1 at Rank 1, 1d6 at Rank 7. From Rank 5 and again at Rank 10, add one more slot. The claps are prerecorded.</p>'
    }
  },
  {
    type: 'skill',
    _id: exampleId('hd', 'i', 3),
    name: 'Bandage by Committee',
    img: 'icons/svg/heal.svg',
    system: {
      identifier: 'bandage-by-committee',
      stat: 'int',
      rank: 1,
      description: '<p>Several people hold the gauze and one person holds the clipboard. Roll the Skill check against a Difficulty the GM sets. A Standard Success heals 1 Health Bar slot on an ally you can touch, and every degree above that (Amazing, Critical) heals one more.</p>',
      tags: ['action.heal', 'skillGroup.utility'],
      healing: { hasHealing: true, barsFormula: '1', perDegree: 1, targetFilter: 'allies' }
    }
  }
]);
