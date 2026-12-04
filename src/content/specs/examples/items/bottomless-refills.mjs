/**
 * Unreleased set "Bottomless Refills": weapons and ammunition that bend the ammunition count. `exampleId('br', 'i', n)`:
 *   1 Confetti Bolts     a stack of special bolts whose rows ride the Attack that fired them (a damage die and a debuff)
 *   2 Studio Crossbow   a crossbow that never runs out of basic bolts and offers the Confetti Bolts beside them
 *   3 Starter's Pistol   a handgun that takes no bullets (`rule.endless-ammunition`) and must be reloaded after every six shots (`ammunition.magazine`)
 * Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';

export const SPECS = Object.freeze([
  {
    type: 'gear',
    _id: exampleId('br', 'i', 1),
    name: 'Confetti Bolts',
    img: 'icons/svg/target.svg',
    system: {
      identifier: 'confetti-bolts',
      quantity: 10,
      description: '<p>Ten crossbow bolts packed with a party popper and a bad attitude. Each one spent adds 1d4 Fire damage to the Attack that fired it, and a hit leaves the target in Stage Fright. A bolt never rides an Attack it did not fire, and it still rides when it was the last one in the box.</p>',
      tags: ['ammo.bolt'],
      damageModifiers: [
        { mode: 'add', dice: '1d4', damageType: 'Fire', label: 'Popper blast' }
      ],
      onHit: { debuffs: ['stage-fright'] }
    }
  },
  {
    type: 'gear',
    _id: exampleId('br', 'i', 2),
    name: 'Studio Crossbow',
    img: 'icons/svg/target.svg',
    system: {
      identifier: 'studio-crossbow',
      description: '<p>The prop department swears the quiver refills itself overnight. Plain bolts are never asked for and never counted, so the crossbow fires with an empty pack; keep a box of Confetti Bolts and each shot asks whether to load one.</p>',
      slot: 'hands',
      isWeapon: true,
      quantity: 1,
      tags: ['weapon.crossbow', 'weaponClass.ranged', 'weaponGroup.ranged', 'rule.endless-basic-ammunition'],
      associatedSkills: ['crossbow'],
      ammunition: { query: { all: ['ammo.bolt'] }, perAttack: 1 }
    }
  },
  {
    type: 'gear',
    _id: exampleId('br', 'i', 3),
    name: 'Starter\'s Pistol',
    img: 'icons/svg/target.svg',
    system: {
      identifier: 'starters-pistol',
      description: '<p>Fires a loud noise and a puff of smoke, which the production calls a bullet. The crew insists you go through the motions of reloading it after every six shots, and the sixth Attack card will remind you.</p>',
      slot: 'hands',
      isWeapon: true,
      quantity: 1,
      tags: ['weapon.handgun', 'weaponClass.ranged', 'weaponGroup.ranged', 'rule.endless-ammunition'],
      associatedSkills: ['handgun'],
      ammunition: { magazine: 6 }
    }
  }
]);
