/**
 * src/content/specs/examples/items/hit-your-mark.mjs
 * Unreleased set "Hit Your Mark": the floor crew shoves, and the contestants practise standing still.
 * `exampleId('hm', 'i', 1)` is a weapon (a GM may give it to a mob) whose two `forcedMove` rows read how badly the target's Evade failed
 * (`situation.evade_major_fail` pushes, `situation.evade_critical_fail` slides); `exampleId('hm', 'i', 2)` is a passive
 * skill whose `forcedMoveResist` row cuts one foot of forced movement per Rank; `exampleId('hm', 'i', 3)` is gear that
 * grants three Ranks of that skill. A contestant who owns the skill has the gear add Ranks to it; one who does not has
 * the skill at the gear's three Ranks alone, and the skill's rows apply at that Rank. All text is original.
 */
import { exampleId } from '../ids.mjs';

const q = (all = [], any = [], none = []) => ({ all, any, none });

export const SPECS = Object.freeze([
  {
    type: 'gear',
    _id: exampleId('hm', 'i', 1),
    name: 'Floor Buffer Pass',
    img: 'icons/svg/sword.svg',
    system: {
      identifier: 'floor-buffer-pass',
      slot: 'hands',
      isWeapon: true,
      baseDamage: { dice: '1d4', stat: 'str', damageType: 'Bludgeoning' },
      tags: ['weapon.club', 'weaponClass.melee'],
      associatedSkills: ['club'],
      description: '<p>The cleaning crew does not stop for contestants. The buffer deals 1d4 Bludgeoning damage plus Strength. A target whose Evade failed by 10 or more, or was a Natural 1, is pushed 10 feet away from the buffer; on a Natural 1 the card also offers a 5 foot slide. The Game Master or the target\'s owner moves the token.</p>',
      damageModifiers: [
        { mode: 'forcedMove', option: 'push', value: 10, label: 'Wet floor', condition: q(['situation.evade_major_fail']) },
        { mode: 'forcedMove', option: 'slide', value: 5, label: 'Signage optional', condition: q(['situation.evade_critical_fail']) }
      ]
    }
  },
  {
    type: 'skill',
    _id: exampleId('hm', 'i', 2),
    name: 'Mark Discipline',
    img: 'icons/svg/shield.svg',
    system: {
      identifier: 'mark-discipline',
      stat: 'con',
      rank: 1,
      description: '<p>The tape on the floor says where you stand, and you take it personally. Passive: a push, pull or slide moves you 1 foot less for each Rank of this skill. Each Rank, from any source, counts.</p>',
      tags: ['skillGroup.combat'],
      defenseModifiers: [
        { kind: 'forcedMoveResist', value: 1, scaleBy: { source: 'rank' }, label: 'Hit your mark' }
      ]
    }
  },
  {
    type: 'gear',
    _id: exampleId('hm', 'i', 3),
    name: 'Gaffer-Taped Sneakers',
    img: 'icons/svg/up.svg',
    system: {
      identifier: 'gaffer-taped-sneakers',
      slot: 'feet',
      description: '<p>Three layers of tape across each sole, labelled in marker with where the toes go. While you wear them, your Mark Discipline has 3 more Ranks. Own the skill and they add to it; do not, and they lend you the skill at Rank 3 for as long as you wear them.</p>',
      grants: [{ kind: 'skill', identifier: 'mark-discipline', value: 3 }]
    }
  }
]);
