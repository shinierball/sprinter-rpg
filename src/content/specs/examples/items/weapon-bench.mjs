/**
 * src/content/specs/examples/items/weapon-bench.mjs
 * Unreleased set "Weapon Bench": one weapon per thing the Workbench's parts write, each drawn on the bench as authored
 * and each a starting point for "Start from one like it". `exampleId('wb', 'i', 1..10)`.
 *   1 Smolder Thrower       an attack shape (a 15-foot cone), its own dice with an element, a Critical Hit moment and an
 *                           Amazing Success that both leave the target Flambe
 *   2 Cold Open Longsword   bonus damage of an element (Ice) and the accuracy gem
 *   3 Matinee Hammer        the two-handed grip and a heavier head (its own dice)
 *   4 Boom Mic Polearm      reach, with the two-handed grip
 *   5 Cue Card Bow          the accuracy gem limited to Aiming
 *   6 Pest Control Club     bonus damage limited to beasts or the undead, except bosses (either / except)
 *   7 Hazard Pay Axe        on-hit debuffs by moment: any hit, and a failed Evade
 *   8 Live Wire Javelin     a Critical Hit moment and a second element
 *   9 Streamer Blaster      an attack shape (a 10-foot burst)
 *  10 Cable Run Crossbow    an attack shape (a 30-foot line)
 * Every weapon names a weapon type and a Skill a new world has (Base Skills). Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';

const id = (n) => exampleId('wb', 'i', n);

const weapon = (n, name, img, system) => ({
  type: 'gear',
  _id: id(n),
  name,
  img,
  system: { slot: 'hands', isWeapon: true, quantity: 1, ...system }
});

export const SPECS = Object.freeze([
  weapon(1, 'Smolder Thrower', 'icons/svg/fire.svg', {
    identifier: 'smolder-thrower',
    description: '<p>Rented for a finale and never returned. Every attack is a 15-foot cone of fire, 2d6 Fire damage in place of the Skill\'s own. A Critical Hit leaves the target Flambe, and so does an Amazing Success, which the studio counts as one effect and bills as two.</p>',
    tags: ['weapon.improvised', 'weaponClass.ranged', 'weaponGroup.ranged'],
    associatedSkills: ['improvised-weapons'],
    area: { hasArea: true, shape: 'cone', radius: 15, targetFilter: 'enemies' },
    baseDamage: { dice: '2d6', damageType: 'Fire' },
    onHit: { crit: { debuffs: ['flambe'] } },
    asTriggers: [{ type: 'debuff', identifier: 'flambe' }]
  }),
  weapon(2, 'Cold Open Longsword', 'icons/svg/sword.svg', {
    identifier: 'cold-open-longsword',
    description: '<p>The blade is chilled before every episode so that the first scene lands. Each hit adds 1d4 Ice damage to the Longsword\'s own, and the pommel gem makes the swing a little more certain: +1 to attack checks.</p>',
    tags: ['weapon.longsword', 'weaponClass.melee'],
    associatedSkills: ['longsword'],
    damageModifiers: [{ mode: 'add', dice: '1d4', damageType: 'Ice' }],
    attackModifiers: [{ kind: 'bonus', value: 1 }]
  }),
  weapon(3, 'Matinee Hammer', 'icons/svg/shield.svg', {
    identifier: 'matinee-hammer',
    description: '<p>Two shows a day and it has never once been lifted with one hand. It takes both hands, and its head is cast heavier than the Skill expects: 2d6 in place of the Warhammer\'s dice.</p>',
    tags: ['weapon.warhammer', 'weaponClass.melee', 'weaponGroup.bashing'],
    associatedSkills: ['warhammer'],
    wieldMode: 'two_handed',
    baseDamage: { dice: '2d6' }
  }),
  weapon(4, 'Boom Mic Polearm', 'icons/svg/sword.svg', {
    identifier: 'boom-mic-polearm',
    description: '<p>Twelve feet of carbon pole with a blade where the microphone used to be. It reaches farther than the person holding it would like, and it takes both hands to keep it out of the shot.</p>',
    tags: ['weapon.polearm', 'weaponClass.melee', 'weaponProp.reach'],
    associatedSkills: ['polearm'],
    wieldMode: 'two_handed'
  }),
  weapon(5, 'Cue Card Bow', 'icons/svg/target.svg', {
    identifier: 'cue-card-bow',
    description: '<p>Its sight is a laminated cue card with a crosshair drawn on it. The crosshair only helps when you stop and take the shot: +2 to attack checks while Aiming.</p>',
    tags: ['weapon.bow', 'weaponClass.ranged', 'weaponGroup.ranged'],
    associatedSkills: ['bow'],
    wieldMode: 'two_handed',
    attackModifiers: [{ kind: 'bonus', value: 2, condition: { all: ['situation.aiming'] } }]
  }),
  weapon(6, 'Pest Control Club', 'icons/svg/shield.svg', {
    identifier: 'pest-control-club',
    description: '<p>A club wired to a battery the size of a lunchbox. Against a beast or the undead each hit adds 1d6 Electric damage. Against a boss it does nothing extra: the boss has a union.</p>',
    tags: ['weapon.club', 'weaponClass.melee', 'weaponGroup.bashing'],
    associatedSkills: ['club'],
    damageModifiers: [{
      mode: 'add', dice: '1d6', damageType: 'Electric',
      condition: { any: ['subject.creature.beast', 'subject.creature.undead'], none: ['subject.mob.boss'] }
    }]
  }),
  weapon(7, 'Hazard Pay Axe', 'icons/svg/sword.svg', {
    identifier: 'hazard-pay-axe',
    description: '<p>Comes with a waiver. Any hit leaves the target Wobbly Knees; a target that fails its Evade by a Major Fail or worse is also Gaffer Taped, because the handle is wrapped in it.</p>',
    tags: ['weapon.axe', 'weaponClass.melee'],
    associatedSkills: ['axe'],
    onHit: {
      debuffs: ['wobbly-knees'],
      evadeFail: { degree: 'major_fail', debuffs: ['gaffer-taped'] }
    }
  }),
  weapon(8, 'Live Wire Javelin', 'icons/svg/lightning.svg', {
    identifier: 'live-wire-javelin',
    description: '<p>A javelin trailing an extension cord that is plugged into nothing. Each hit adds 1d4 Electric damage, and a Critical Hit leaves the target on a Live Wire.</p>',
    tags: ['weapon.javelin', 'weaponClass.ranged', 'weaponGroup.ranged'],
    associatedSkills: ['javelin'],
    damageModifiers: [{ mode: 'add', dice: '1d4', damageType: 'Electric' }],
    onHit: { crit: { debuffs: ['live-wire'] } }
  }),
  weapon(9, 'Streamer Blaster', 'icons/svg/target.svg', {
    identifier: 'streamer-blaster',
    description: '<p>It was supposed to launch streamers. It launches a 10-foot burst of Sonic noise, and the streamers come along for the ride. Every attack hits whoever stands in the burst, enemies only.</p>',
    tags: ['weapon.shotgun', 'weaponClass.ranged', 'weaponGroup.ranged'],
    associatedSkills: ['shotgun'],
    wieldMode: 'two_handed',
    area: { hasArea: true, shape: 'burst', radius: 10, targetFilter: 'enemies' },
    baseDamage: { damageType: 'Sonic' }
  }),
  weapon(10, 'Cable Run Crossbow', 'icons/svg/target.svg', {
    identifier: 'cable-run-crossbow',
    description: '<p>It fires a bolt on a cable that was meant to carry a camera across the set. Every attack is a line 30 feet long and 5 feet wide, and everything standing in it is a target, enemies only.</p>',
    tags: ['weapon.crossbow', 'weaponClass.ranged', 'weaponGroup.ranged'],
    associatedSkills: ['crossbow'],
    wieldMode: 'two_handed',
    area: { hasArea: true, shape: 'line', lineLength: 30, lineWidth: 5, targetFilter: 'enemies' }
  })
]);
