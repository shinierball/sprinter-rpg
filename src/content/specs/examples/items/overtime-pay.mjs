/**
 * src/content/specs/examples/items/overtime-pay.mjs
 * Unreleased set "Overtime Pay": rank breaks at any Rank. `exampleId('ot', 'i', 1..3)`: 1 a spell with breaks at Ranks
 * 5, 10 and 15, two at Rank 17 and a total-damage multiplier at 18; 2 a skill with a break at Rank 16 and multipliers at
 * 18 and 20; 3 a weapon with a break at Rank 16 and a multiplier at 19. No book prints an Upgrade above Rank 15, so
 * Ranks 16 to 20 here are authoring room. Each break carries its own Rank and a stable id. All text is original.
 */
import { exampleId } from '../ids.mjs';

const id = (n) => exampleId('ot', 'i', n);

export const SPECS = Object.freeze([
  {
    type: 'spell',
    _id: id(1),
    name: 'Encore Request',
    img: 'icons/svg/aura.svg',
    system: {
      identifier: 'encore-request',
      rank: 1,
      stat: 'cha',
      manaCost: 3,
      range: '20 feet',
      checkType: 'attack',
      description: '<p>The crowd asks again, and the target is the thing being asked for. 1d6 + Cha Sonic damage, 20 feet. It adds 1d4 Sonic damage at each of Rank 5, 10 and 15. At Rank 17 two clauses apply at once: the range grows 10 feet and anything it leaves behind lasts 1 minute longer. At Rank 18 the whole total is doubled.</p>',
      tags: ['element.sonic'],
      baseDamage: { dice: '1d6', stat: 'cha', damageType: 'Sonic' },
      rankBreaks: {
        encore5: { rank: 5, damageDice: '1d4', damageType: 'Sonic' },
        encore10: { rank: 10, damageDice: '1d4', damageType: 'Sonic' },
        encore15: { rank: 15, damageDice: '1d4', damageType: 'Sonic' },
        encore17a: { rank: 17, rangeBonus: 10 },
        encore17b: { rank: 17, durationBonus: 1 },
        encore18: { rank: 18, damageMultiplier: 2 }
      }
    }
  },
  {
    type: 'skill',
    _id: id(2),
    name: 'Overtime Gavel Work',
    img: 'icons/svg/sword.svg',
    system: {
      identifier: 'overtime-gavel-work',
      stat: 'str',
      rank: 0,
      description: '<p>Bringing the house to order, repeatedly. Base Damage: 1d8 + Str Bludgeoning. At Rank 16 each hit adds 1d6 Bludgeoning damage. At Rank 18 the total is doubled, and at Rank 20 it is tripled instead: the best of them applies, not both.</p>',
      tags: ['skillGroup.weapon', 'skillGroup.combat', 'action.attack', 'weapon.club', 'weaponClass.melee'],
      isAttack: true,
      hasDamage: true,
      baseDamage: { dice: '1d8', stat: 'str', damageType: 'Bludgeoning' },
      rankBreaks: {
        gavel16: { rank: 16, damageDice: '1d6', damageType: 'Bludgeoning' },
        gavel18: { rank: 18, damageMultiplier: 2 },
        gavel20: { rank: 20, damageMultiplier: 3 }
      }
    }
  },
  {
    type: 'gear',
    _id: id(3),
    name: 'Union-Rate Gavel',
    img: 'icons/svg/sword.svg',
    system: {
      identifier: 'union-rate-gavel',
      slot: 'hands',
      isWeapon: true,
      description: '<p>Paid by the swing. It uses Overtime Gavel Work and deals 1d8 + Str Bludgeoning. Its own break at Rank 16 adds 5 feet of reach, and its break at Rank 19 doubles the total damage.</p>',
      tags: ['weapon.club', 'weaponClass.melee'],
      associatedSkills: ['overtime-gavel-work'],
      baseDamage: { dice: '1d8', stat: 'str', damageType: 'Bludgeoning' },
      rankBreaks: {
        reach16: { rank: 16, rangeBonus: 5 },
        double19: { rank: 19, damageMultiplier: 2 }
      }
    }
  }
]);
