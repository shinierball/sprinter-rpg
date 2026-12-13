/**
 * src/content/specs/examples/items/boom-operator.mjs
 * Unreleased set "Boom Operator": creature reach, how far a creature's own touch and melee reach. The three
 * mobs are `mobs/boom-operator.mjs`; `exampleId('bo', 'i', 1..3)` here.
 *   1 Glitter Tap                   an attack spell by touch: it reaches as far as its caster does
 *   2 Selfie Stick of Benediction   a Reach-group polearm that carries its wielder's touch out to its own reach
 *   3 Stagehand of Unusual Length   a race built with the point-build benefit Long Reach (a house rule), 10 ft
 * Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';

const id = (n) => exampleId('bo', 'i', n);

export const SPECS = Object.freeze([
  {
    type: 'spell',
    _id: id(1),
    name: 'Glitter Tap',
    img: 'icons/svg/aura.svg',
    system: {
      identifier: 'glitter-tap',
      stat: 'int',
      rank: 1,
      manaCost: 2,
      range: 'Touch',
      checkType: 'attack',
      delivery: 'touch',
      description: '<p>A tap that leaves glitter on everything and an opinion on everyone. The target must be within your touch: 1d4 + Int Holy damage. A creature with long reach, or wings, taps from farther away, and the studio considers that a feature.</p>',
      tags: ['element.holy'],
      baseDamage: { dice: '1d4', stat: 'int', damageType: 'Holy' }
    }
  },
  {
    type: 'gear',
    _id: id(2),
    name: 'Selfie Stick of Benediction',
    img: 'icons/svg/sword.svg',
    system: {
      identifier: 'selfie-stick-of-benediction',
      slot: 'hands',
      isWeapon: true,
      quantity: 1,
      description: '<p>The host\'s blessing now arrives at a hygienic distance. Its wielder\'s touch Spells and Skills reach as far as the pole does, 10 feet for most, and farther for a long-limbed wielder. Attacks with it are only a pole.</p>',
      tags: ['weapon.polearm', 'weaponClass.melee', 'weaponGroup.reach', 'weaponProp.channels_touch'],
      associatedSkills: ['polearm'],
      wieldMode: 'two_handed'
    }
  },
  {
    type: 'race',
    _id: id(3),
    name: 'Stagehand of Unusual Length',
    img: 'icons/svg/upgrade.svg',
    description: 'Hired for the high rigging and never asked to come down. +1 Strength and +1 Constitution, and arms that reach 10 feet, the same as a Reach weapon: its attacks, its touch Spells and Skills and the space it threatens all reach that far.',
    size: 'medium',
    stats: { str: 1, con: 1 },
    selectedBenefits: [
      { id: 'extreme_long_reach' }
    ]
  }
]);
