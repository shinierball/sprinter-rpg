/**
 * src/content/specs/examples/items/prop-sword.mjs
 * Unreleased set "Rubber Swords": the derived `self.wielding.<weapon tag>` tag. `exampleId('pw', 'i', 1..2)`: 1 a weapon Skill
 * whose Evade row (+1 from Rank 1) names `self.wielding.weapon.dagger`, so it counts only while a dagger is equipped; 2 the dagger,
 * a rubber one from the prop department. Original text.
 */
import { exampleId } from '../ids.mjs';

export const SPECS = Object.freeze([
  {
    type: 'skill',
    _id: exampleId('pw', 'i', 1),
    name: 'Rubber Dagger Fencing',
    img: 'icons/svg/sword.svg',
    system: {
      identifier: 'rubber-dagger-fencing',
      description: '<p>The prop department insists the footwork is real. You gain a +1 Evade Buff, but only while a dagger is equipped: the audience will not believe you dodge with empty hands.</p>',
      stat: 'dex',
      rank: 1,
      checkType: 'attack',
      tags: ['skillGroup.weapon', 'weapon.dagger', 'weaponClass.melee'],
      defenseModifiers: [{ kind: 'evade', value: 1, minRank: 1, condition: { all: ['self.wielding.weapon.dagger'] } }]
    }
  },
  {
    type: 'gear',
    _id: exampleId('pw', 'i', 2),
    name: 'Prop Department Dagger',
    img: 'icons/svg/sword.svg',
    system: {
      identifier: 'prop-department-dagger',
      description: '<p>Rubber, painted silver, signed for at the prop window. Equip it and the Rubber Dagger Fencing Evade Buff applies; leave it in the bag and the audience sees right through you.</p>',
      slot: 'hands',
      isWeapon: true,
      quantity: 1,
      tags: ['weapon.dagger', 'weaponClass.melee'],
      associatedSkills: ['rubber-dagger-fencing']
    }
  }
]);
