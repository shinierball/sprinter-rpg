/**
 * src/content/specs/examples/items/gem-counter.mjs
 * Unreleased set "Gem Counter": two weapons set with the Workbench's four gems, each drawn on the bench as authored.
 * `exampleId('gc', 'i', 1..2)`.
 *   1 Showroom Cudgel   a stat gem (+2 Strength) and a guard gem (1 off every hit)
 *   2 Sparkler Saber    a Skill gem (+1 Rank to its own Skill) and a ward gem (Fire resistance)
 * Every weapon names a weapon type and a Skill a new world has (Base Skills). Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';

const id = (n) => exampleId('gc', 'i', n);

const weapon = (n, name, img, system) => ({
  type: 'gear',
  _id: id(n),
  name,
  img,
  system: { slot: 'hands', isWeapon: true, quantity: 1, ...system }
});

export const SPECS = Object.freeze([
  weapon(1, 'Showroom Cudgel', 'icons/svg/shield.svg', {
    identifier: 'showroom-cudgel',
    description: '<p>A display club with two rhinestones glued into the pommel, because the jeweller was paid by the stone. One makes whoever holds it stronger, +2 Strength while it is equipped. The other turns a little of every hit aside: 1 less damage from every hit taken.</p>',
    tags: ['weapon.club', 'weaponClass.melee', 'weaponGroup.bashing'],
    associatedSkills: ['club'],
    grants: [{ kind: 'stat', stat: 'str', value: 2 }],
    defenseModifiers: [{ kind: 'reduction', flat: 1 }]
  }),
  weapon(2, 'Sparkler Saber', 'icons/svg/sword.svg', {
    identifier: 'sparkler-saber',
    description: '<p>The prop department sets a gemstone in the guard of every saber that has to survive a pyrotechnics cue. One teaches the wielder a little more about the Longsword, +1 Rank to it while the saber is equipped. The other is rated against flame: Fire damage is halved, which the studio calls Fire resistance and the insurer calls a miracle.</p>',
    tags: ['weapon.longsword', 'weaponClass.melee', 'weaponGroup.edge'],
    associatedSkills: ['longsword'],
    grants: [{ kind: 'skill', identifier: 'longsword', value: 1 }],
    defenseModifiers: [{ kind: 'resistance', damageType: 'Fire' }]
  })
]);
