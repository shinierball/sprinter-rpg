/**
 * src/content/specs/examples/items/fitting-room.mjs
 * Unreleased set "Fitting Room": one example for each way the gear Workbench can dress a contestant, each made only from the
 * bench's parts, so each opens on its bench as authored and is a starting point for "Start from one like it".
 * `exampleId('ft', 'i', 1..13)`:
 *    1 Colander Helm            head: Plating 2, a Fire ward, Counts as armour
 *    2 Dustbin Lid              hands, not a weapon: Plating 1, Splash guard, Line attack only, Retaliation 1d4 Piercing
 *    3 Sequin Cape              back: Reflection, Hard to hit, a Psychic ward set to Weak
 *    4 Mood Ring                accessory: a +1 Charisma stat gem, an Evade boost
 *    5 Studio Lamp Hat          head, cloth: Light, Night lens
 *    6 Staff Lanyard            neck: an aura (allies, 10 ft) that grants Crowd Roar, a Crowd Roar charm on the wearer
 *    7 Contestant Tiara         head: a +1 Strength stat gem and a Spotlight Glare curse
 *    8 Panic Button Brooch      accessory: Use button, Single use, a heal outcome
 *    9 Applause Placard            hands, not a weapon: Charges 3, a Crowd Roar outcome; no Worn, so it takes a hand
 *   10 Stunt Arrows             an ammunition stack tagged ammo.arrow, drawn as the arrow bundle
 *   11 Fizzy Courage            accessory, Single use, a Crowd Roar outcome: drawn as the bottle
 *   12 Crowd Roar               buff (the set's own; the lanyard, the sign and the soda name it)
 *   13 Spotlight Glare          debuff (the set's own; the tiara names it)
 * Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';

const id = (n) => exampleId('ft', 'i', n);
const q = (all = [], any = [], none = []) => ({ all, any, none });
const gear = (n, name, img, system) => ({ type: 'gear', _id: id(n), name, img, system: { quantity: 1, ...system, isWeapon: false } });

/** The line-attack query a shield's Splash guard and its requirement share: a line that is not a spell. */
const lineNotSpell = () => q(['shape.line'], [], ['kind.spell']);

export const SPECS = Object.freeze([
  gear(1, 'Colander Helm', 'icons/svg/mage-shield.svg', {
    identifier: 'colander-helm',
    description: '<p>Kitchenware, issued as armour. It has holes, and the holes are rated. It adds 2 to your Damage Reduction and resists Fire, because steam goes out the way it came in. The department counts it as armour and so does the sheet.</p>',
    slot: 'head',
    tags: ['kind.armor'],
    drBonus: 2,
    defenseModifiers: [{ kind: 'resistance', damageType: 'Fire' }]
  }),
  gear(2, 'Dustbin Lid', 'icons/svg/shield.svg', {
    identifier: 'dustbin-lid',
    description: '<p>A shield only in the sense that a contestant is holding it. It adds 1 to your Damage Reduction, and a blow that lands on it rings and hits back for 1d4 Piercing. Your line attacks that are not spells splash 5 feet wider while you carry it. It asks you to have a line attack to carry; wear it without one and it asks for a Rule Break.</p>',
    slot: 'hands',
    drBonus: 1,
    defenseModifiers: [{ kind: 'retaliate', dice: '1d4', damageType: 'Piercing' }],
    attackModifiers: [{ kind: 'areaBonus', option: 'splash', value: 5, advantage: 'advantage', scope: 'owner', condition: lineNotSpell() }],
    requirements: [{ kind: 'hasAction', query: lineNotSpell(), label: '' }]
  }),
  gear(3, 'Sequin Cape', 'icons/svg/aura.svg', {
    identifier: 'sequin-cape',
    description: '<p>Catches every light in the room and throws it back at whoever is looking. A blow that costs you a Health Bar slot costs the attacker one too, and attacks against you roll with Disadvantage because nobody can see where you are. Psychic damage is the exception: the sequins hold no opinion on it, and you are Weak to it.</p>',
    slot: 'back',
    defenseModifiers: [
      { kind: 'reflect', value: 1 },
      { kind: 'attackerAdvantage', option: 'disadvantage' },
      { kind: 'vulnerability', damageType: 'Psychic' }
    ]
  }),
  gear(4, 'Mood Ring', 'icons/svg/circle.svg', {
    identifier: 'mood-ring',
    description: '<p>Colours change with how you feel, and the colour is always pink. It adds 1 to Charisma and 1 to your Evade, since it is hard to hit someone who is smiling that much.</p>',
    slot: 'accessory',
    grants: [{ kind: 'stat', stat: 'cha', value: 1 }],
    defenseModifiers: [{ kind: 'evade', value: 1 }]
  }),
  gear(5, 'Studio Lamp Hat', 'icons/svg/light.svg', {
    identifier: 'studio-lamp-hat',
    description: '<p>A soft cap with a bulb on the peak, powered by something the wardrobe department will not name. It sheds light around you while you carry it, and lets you see 30 feet in the dark through its dim little lens.</p>',
    slot: 'head',
    light: { bright: 20, dim: 40 },
    senses: { darkvision: 30 }
  }),
  gear(6, 'Staff Lanyard', 'icons/svg/aura.svg', {
    identifier: 'staff-lanyard',
    description: '<p>A cord with a laminated badge that says STAFF, which you are not. Allies within 10 feet of you gain Crowd Roar, and you keep Crowd Roar yourself for as long as you wear it.</p>',
    slot: 'neck',
    aura: { hasAura: true, radius: 10, targetFilter: 'allies', grantedBuffs: ['crowd-roar'] },
    persistentBuffs: ['crowd-roar']
  }),
  gear(7, 'Contestant Tiara', 'icons/svg/levels.svg', {
    identifier: 'contestant-tiara',
    description: '<p>Rhinestones and a comb that grips like a promise. It adds 1 to Strength, since you have to carry it with dignity. The audience watches the tiara and you take on Spotlight Glare while you wear it.</p>',
    slot: 'head',
    grants: [{ kind: 'stat', stat: 'str', value: 1 }],
    persistentDebuffs: ['spotlight-glare']
  }),
  gear(8, 'Panic Button Brooch', 'icons/svg/target.svg', {
    identifier: 'panic-button-brooch',
    description: '<p>A pin with a red button and a tag that says IN CASE OF. Press it and you recover a Health Bar slot. It works once; what is left is a spent pin, which is still taking up room.</p>',
    slot: 'accessory',
    hasActivatedAbility: true,
    tags: ['usage.consumable'],
    usedInto: 'spent-item',
    outcomes: [{ name: '', weight: 0, type: 'heal', targetType: 'self', healBars: 1 }]
  }),
  gear(9, 'Applause Placard', 'icons/svg/sound.svg', {
    identifier: 'applause-placard',
    description: '<p>A lit sign on a stick that reads APPLAUSE. It is not worn, it is held, so it takes a hand. Raise it up to three times and you gain Crowd Roar; after that the bulb needs a rest.</p>',
    slot: 'hands',
    hasActivatedAbility: true,
    charges: { value: 3, max: 3 },
    outcomes: [{ name: '', weight: 0, type: 'buff', buffIdentifier: 'crowd-roar', targetType: 'self' }]
  }),
  gear(10, 'Stunt Arrows', 'icons/svg/target.svg', {
    identifier: 'stunt-arrows',
    description: '<p>Ten arrows with rubber heads and a certificate of authenticity. They do nothing a plain arrow would not, which is the stunt.</p>',
    slot: 'hands',
    quantity: 10,
    tags: ['ammo.arrow']
  }),
  gear(11, 'Fizzy Courage', 'icons/consumables/potions/bottle-round-corked-red.webp', {
    identifier: 'fizzy-courage',
    description: '<p>Soda from the craft services table, relabelled by someone who wanted you to feel brave. Drink it and you gain Crowd Roar. The bottle stays; the bravery does not.</p>',
    slot: 'accessory',
    hasActivatedAbility: true,
    tags: ['usage.consumable'],
    usedInto: 'empty-bottle',
    outcomes: [{ name: '', weight: 0, type: 'buff', buffIdentifier: 'crowd-roar', targetType: 'self' }]
  }),
  {
    type: 'buff',
    _id: id(12),
    name: 'Crowd Roar',
    img: 'icons/svg/sound.svg',
    system: {
      identifier: 'crowd-roar',
      description: '<p>Somewhere above you a producer is holding a sign. For ten minutes you gain +1 Charisma and the room behaves as if you were winning.</p>',
      durationConfig: { type: 'minutes', value: 10 },
      grants: [{ kind: 'stat', stat: 'cha', value: 1 }]
    }
  },
  {
    type: 'debuff',
    _id: id(13),
    name: 'Spotlight Glare',
    img: 'icons/svg/blind.svg',
    system: {
      identifier: 'spotlight-glare',
      severity: 'Minor',
      description: '<p>The light finds you and stays. You take -1 to Evade checks for as long as it does, which is as long as you are in the show.</p>',
      durationConfig: { type: 'permanent', value: 0 },
      defenseModifiers: [{ kind: 'evade', value: -1 }]
    }
  }
]);
