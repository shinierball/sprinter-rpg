/**
 * src/content/specs/examples/items/spokesmodel-ensemble.mjs
 * Unreleased set "Spokesmodel's Ensemble": four pieces that share `set.spokesmodel` (size 4) and a full-set buff.
 * `exampleId('sp', 'i', 1..5)`:
 *   1 Spokesmodel Gloves       hands: Constitution 2, +3 with two of the set, +5 more with three (cumulative tier rows)
 *   2 Spokesmodel Sash         torso: Resistance to Bludgeoning; with three of the set it is all physical (replaces)
 *   3 Spokesmodel Smile Guard  head: Immunity to Poison; with two of the set, immune to Charmed and Charm Offensive
 *   4 Spokesmodel Microphone   accessory: an Objection spell, Rank 5 once a day (two of the set: Rank 10 once a day;
 *                              three: Rank 15 once a scene); with all four, an even chance to Reflect 1 Health Bar slot
 *   5 Spokesmodel of the Week  buff (the full-set buff): +10% to each Stat after flat bonuses, +15 to Crowd Warmer
 * The set's definition is `gearSets` (registered by default-content-provider.mjs).
 * Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';
import { gearSetTag, gearSetTierTag, selfTag } from '../../../../data/tag-vocabulary.mjs';

const SET_ID = 'spokesmodel';
const id = (n) => exampleId('sp', 'i', n);
const q = (all = [], any = [], none = []) => ({ all, any, none });
const tierTag = (n) => selfTag(gearSetTierTag(SET_ID, n));
/** Held with `n` pieces of the set or more; with `until`, ends at that many (the sheet's Tier select and "until next tier"). */
const tier = (n, until = 0) => q([tierTag(n)], [], until ? [tierTag(until)] : []);
/** Held only while fewer than `n` pieces are worn: the own bonus a later tier replaces. */
const below = (n) => q([], [], [tierTag(n)]);
const gear = (n, name, img, system) => ({ type: 'gear', _id: id(n), name, img, system: { quantity: 1, ...system, isWeapon: false, tags: [gearSetTag(SET_ID), ...(system.tags ?? [])] } });

/** The full-set buff's Stat rows: each Stat gets the set's percent, taken after its flat bonuses. */
const percentRows = ['str', 'dex', 'con', 'int', 'cha'].map((stat) => ({ kind: 'stat', stat, value: 0, percent: 10, percentFrom: 'flats' }));

export const SPECS = Object.freeze([
  gear(1, 'Spokesmodel Gloves', 'icons/svg/mage-shield.svg', {
    identifier: 'spokesmodel-gloves',
    tags: ['rule.worn'],
    description: '<p>White gloves for waving at the crowd, one size that fits the camera. They add 2 to Constitution on their own, 3 more with two pieces of the set, and 5 more with three. The gloves are laminated. Do not wave at the camera unless prompted.</p>',
    slot: 'hands',
    grants: [
      { kind: 'stat', stat: 'con', value: 2 },
      { kind: 'stat', stat: 'con', value: 3, condition: tier(2) },
      { kind: 'stat', stat: 'con', value: 5, condition: tier(3) }
    ]
  }),
  gear(2, 'Spokesmodel Sash', 'icons/svg/shield.svg', {
    identifier: 'spokesmodel-sash',
    description: '<p>A satin sash with a sponsor\'s name on it, which is the only thing about it that can be bruised. It resists Bludgeoning on its own. With three pieces of the set worn, the sash resists all physical damage, Bludgeoning, Piercing and Slashing, and the sponsor is thrilled.</p>',
    slot: 'torso',
    defenseModifiers: [
      { kind: 'resistance', damageType: 'Bludgeoning', condition: below(3) },
      { kind: 'resistance', damageType: 'Bludgeoning', condition: tier(3) },
      { kind: 'resistance', damageType: 'Piercing', condition: tier(3) },
      { kind: 'resistance', damageType: 'Slashing', condition: tier(3) }
    ]
  }),
  gear(3, 'Spokesmodel Smile Guard', 'icons/svg/terror.svg', {
    identifier: 'spokesmodel-smile-guard',
    description: '<p>A mouthpiece that holds your smile in place while the rest of you is having a difficult afternoon. It makes you Immune to Poison. With two pieces of the set on, nobody can charm you either: Charmed and Charm Offensive do not land. The smile is load-bearing. Nobody has asked what it does to your teeth.</p>',
    slot: 'head',
    defenseModifiers: [
      { kind: 'immunity', damageType: 'Poison' },
      { kind: 'effectImmunity', condition: q([tierTag(2)], ['condition.charmed', 'condition.charm_offensive']) }
    ]
  }),
  gear(4, 'Spokesmodel Microphone', 'icons/svg/sound.svg', {
    identifier: 'spokesmodel-microphone',
    description: '<p>A handheld microphone with a foam head and a cable that goes nowhere. It gives you Objection, at Rank 5 once a day. With two pieces of the set Objection is Rank 10 once a day, and with three it is Rank 15 once a scene. With all four pieces on, the feedback finds the person who hit you: any blow that costs you a Health Bar slot has an even chance (a 1 on 1d2) of costing them one too.</p>',
    slot: 'accessory',
    defenseModifiers: [{ kind: 'reflect', value: 1, flat: 1, dice: '1d2', condition: tier(4) }],
    grants: [
      { kind: 'spell', identifier: 'objection-sustained', rank: 5, cooldown: { value: 1, unit: 'day' }, condition: below(2) },
      { kind: 'spell', identifier: 'objection-sustained', rank: 10, cooldown: { value: 1, unit: 'day' }, condition: tier(2, 3) },
      { kind: 'spell', identifier: 'objection-sustained', rank: 15, cooldown: { value: 1, unit: 'scene' }, condition: tier(3) }
    ]
  }),
  {
    type: 'buff',
    _id: id(5),
    name: 'Spokesmodel of the Week',
    img: 'icons/svg/sound.svg',
    system: {
      identifier: 'spokesmodel-of-the-week',
      description: '<p>Held for as long as all four pieces are worn. Every Stat gains 10% of its score after the flat bonuses are added, and you gain 15 to Crowd Warmer. The producers have a photograph of you that they will not let you see.</p>',
      durationConfig: { type: 'permanent', value: 0 },
      grants: [...percentRows, { kind: 'skill', identifier: 'crowd-warmer', value: 15 }]
    }
  }
]);

/**
 * The set's definition: `registry.registerGearSet` takes it (`{ id, label, size, buff, description }`). `buff` is the
 * full-set buff's `system.identifier`.
 */
export const gearSets = Object.freeze([
  Object.freeze({
    id: SET_ID,
    label: 'Spokesmodel\'s Ensemble',
    size: 4,
    buff: 'spokesmodel-of-the-week',
    description: 'Four pieces for a contestant who has been told to look approachable. Laminated.'
  })
]);
