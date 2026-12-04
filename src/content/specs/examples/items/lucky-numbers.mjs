/**
 * src/content/specs/examples/items/lucky-numbers.mjs
 * Unreleased set "Lucky Numbers": the `natural.fail.<n>` / `natural.hit.<n>` tag family. `exampleId('ln', 'i', 1..2)`: 1 a Skill
 * whose checks are Critical Fails on a natural 1-5, narrowed to 1-3 from Rank 10 by a rank break that carries its own tag (a tier's
 * tag replaces the item's); 2 a weapon whose attacks are Critical Hits on a natural 18-20. Original text.
 */
import { exampleId } from '../ids.mjs';

export const SPECS = Object.freeze([
  {
    type: 'skill',
    _id: exampleId('ln', 'i', 1),
    name: 'Flaming Baton Routine',
    img: 'icons/svg/fire.svg',
    system: {
      identifier: 'flaming-baton-routine',
      description: '<p>Three lit batons, one live audience and no safety briefing. Every check of this Skill is a Critical Fail on a natural 1 to 5, whatever the total. From Rank 10 the routine is rehearsed and the Critical Fail range narrows to a natural 1 to 3.</p>',
      stat: 'dex',
      rank: 1,
      checkType: 'skill',
      tags: ['skillGroup.utility', 'natural.fail.5'],
      rankBreaks: {
        rank10: { rank: 10, tags: ['natural.fail.3'], notes: 'The Critical Fail range narrows to a natural 1 to 3.' }
      }
    }
  },
  {
    type: 'gear',
    _id: exampleId('ln', 'i', 2),
    name: 'Prize Closet Saber',
    img: 'icons/svg/sword.svg',
    system: {
      identifier: 'prize-closet-saber',
      description: '<p>A saber from the sponsor\'s prize closet, polished by someone who wanted it to be noticed. Its attacks are Critical Hits on a natural 18, 19 or 20, whatever the Evade, and roll Critical Hit damage.</p>',
      slot: 'hands',
      isWeapon: true,
      quantity: 1,
      tags: ['weapon.longsword', 'weaponClass.melee', 'natural.hit.18'],
      associatedSkills: ['longsword']
    }
  }
]);
