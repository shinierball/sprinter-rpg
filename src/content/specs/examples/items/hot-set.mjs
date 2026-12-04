/**
 * src/content/specs/examples/items/hot-set.mjs
 * Unreleased set "Hot Set": a weapon's attack and its aura are two separate things. `exampleId('hs', 'i', 1..2)`.
 *   1 Pyro Cue Cannon   a ranged weapon whose attack is a 15-foot cone (`area`) and which also has an aura
 *                       that scorches enemies within 10 feet of its wielder (`aura`, `targetFilter: enemies`)
 *   2 Space Heater Mace a melee weapon whose attack hits one target (empty `area`) and whose aura takes in
 *                       everyone within 5 feet and burns the enemies among them (`aura`, `targetFilter: both`)
 * Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';

const id = (n) => exampleId('hs', 'i', n);

export const SPECS = Object.freeze([
  {
    type: 'gear',
    _id: id(1),
    name: 'Pyro Cue Cannon',
    img: 'icons/svg/fire.svg',
    system: {
      identifier: 'pyro-cue-cannon',
      description: '<p>Built for finales, licensed for nothing. Its attack is a 15-foot cone of flame. Separately, while you carry it, its pilot light scorches every enemy within 10 feet of you for 1d4 Fire damage at the start of each round, whether or not you fire.</p>',
      slot: 'hands',
      isWeapon: true,
      quantity: 1,
      tags: ['weapon.improvised', 'weaponClass.ranged', 'weaponGroup.ranged'],
      associatedSkills: ['improvised-weapons'],
      area: { hasArea: true, shape: 'cone', radius: 15, targetFilter: 'enemies' },
      aura: {
        hasAura: true,
        radius: 10,
        targetFilter: 'enemies',
        hasPeriodicDamage: true,
        periodicDamageFormula: '1d4',
        periodicDamageType: 'Fire'
      }
    }
  },
  {
    type: 'gear',
    _id: id(2),
    name: 'Space Heater Mace',
    img: 'icons/svg/combat.svg',
    system: {
      identifier: 'space-heater-mace',
      description: '<p>A mace with a heating coil bolted to the head. Swing it and one target gets hit. Carry it and its glow takes in everyone within 5 feet of you, allies included, but only the enemies get cooked, a little each round; the warranty covers nobody.</p>',
      slot: 'hands',
      isWeapon: true,
      quantity: 1,
      tags: ['weapon.warhammer', 'weaponClass.melee', 'weaponGroup.bashing'],
      associatedSkills: ['warhammer'],
      aura: {
        hasAura: true,
        radius: 5,
        targetFilter: 'both',
        hasPeriodicDamage: true,
        periodicDamageFormula: '1',
        periodicDamageType: 'Fire'
      }
    }
  }
]);
