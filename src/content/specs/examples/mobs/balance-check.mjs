/**
 * src/content/specs/examples/mobs/balance-check.mjs
 * Unreleased set "Balance Check", mobs: the mob group the balance report fights the stock party (`../actors/balance-check.mjs`)
 * on each floor. Three mobs of rising level and design floor with plain attacks, so the measured band reflects dice and Health
 * and not a rule the simulator lists as not simulated:
 *   `exampleId('bc', 'a', 11)` Clipboard Marshal, level 1, Floor 1 (one melee attack)
 *   `exampleId('bc', 'a', 12)` Catering Cart, level 3, Floor 2 (a melee attack and a 5-foot burst)
 *   `exampleId('bc', 'a', 13)` Sponsor Liaison, level 5, Floor 3 (a ranged attack)
 * Original text, written for this system.
 */
import '../../../../data/builders/mob-payload.mjs'; // registers the `mob` payload delegate (pure)
import { exampleId } from '../ids.mjs';

export const SPECS = Object.freeze([
  {
    type: 'mob',
    _id: exampleId('bc', 'a', 11),
    name: 'Clipboard Marshal',
    img: 'icons/svg/skull.svg',
    level: 1,
    designFloor: 1,
    size: 'medium',
    creatureType: 'Humanoid',
    tags: [],
    abilities: { str: 4, dex: 3, con: 4, int: 3, cha: 3 },
    description: 'Wears a lanyard and a hi-vis vest and is certain the vest confers authority. It directs traffic that is not there.',
    aiDescription: 'Welcome to the audience queue. The marshal will now move you along. You will be moved along whether or not you were queuing.',
    attacks: [
      {
        name: 'Clipboard Whack',
        toHitStat: 'str',
        damageStat: 'str',
        dice: 1, die: 'd6',
        damageType: 'Bludgeoning',
        effects: 'It has a form for this.'
      }
    ]
  },
  {
    type: 'mob',
    _id: exampleId('bc', 'a', 12),
    name: 'Catering Cart',
    img: 'icons/svg/skull.svg',
    level: 3,
    designFloor: 2,
    size: 'medium',
    creatureType: 'Construct',
    tags: [],
    abilities: { str: 5, dex: 3, con: 5, int: 2, cha: 2 },
    description: 'A three-tier trolley that left the green room on a schedule nobody wrote down. The urn on top is always hot.',
    aiDescription: 'Refreshments are now being served at speed. Please take a scone. Please take it from the front.',
    attacks: [
      {
        name: 'Trolley Shove',
        toHitStat: 'str',
        damageStat: 'str',
        dice: 1, die: 'd8',
        damageType: 'Bludgeoning',
        effects: 'The wheel locks as it connects.'
      },
      {
        name: 'Urn Spill',
        toHitStat: 'dex',
        damageStat: 'con',
        dice: 1, die: 'd6',
        damageType: 'Fire',
        rangeFeet: 10,
        area: { shape: 'burst', radius: 5 },
        cooldown: { value: 2, unit: 'rounds' },
        effects: 'The tea is served exactly as hot as the contract says.'
      }
    ]
  },
  {
    type: 'mob',
    _id: exampleId('bc', 'a', 13),
    name: 'Sponsor Liaison',
    img: 'icons/svg/skull.svg',
    level: 5,
    designFloor: 3,
    size: 'medium',
    creatureType: 'Humanoid',
    tags: [],
    abilities: { str: 3, dex: 6, con: 5, int: 5, cha: 5 },
    description: 'Stands well back and throws branded merchandise at the people it is trying to impress.',
    aiDescription: 'This moment is brought to you by someone who would like you to hold still. A free gift is on its way. It is on its way fast.',
    attacks: [
      {
        name: 'Branded Dart',
        toHitStat: 'dex',
        damageStat: 'dex',
        dice: 1, die: 'd8',
        damageType: 'Piercing',
        rangeFeet: 30,
        effects: 'It has a logo on the flights. The logo is not a rating.'
      }
    ]
  }
]);
