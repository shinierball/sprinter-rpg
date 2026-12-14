/**
 * src/content/specs/examples/mobs/night-market.mjs
 * Unreleased set "Night Market", mobs: the two kinds of local the neighborhood lists, `exampleId('nm', 'a', 2)` Queue Jumper and
 * `exampleId('nm', 'a', 3)` Lantern Hawker, and its Neighborhood Boss `exampleId('nm', 'a', 4)` The Night Auditor. Each local
 * carries the neighborhood's membership tag (`neighborhood.night-market`) and the vendors' faction; the hawker also carries the
 * set's own tag. Original text, written for this system.
 */
import '../../../../data/builders/mob-payload.mjs'; // registers the `mob` payload delegate (pure)
import { exampleId } from '../ids.mjs';
import { EXAMPLE_LANTERN_LIT_TAG } from '../refs.mjs';

const LOCAL = ['neighborhood.night-market', 'faction.night-market-vendors'];

export const SPECS = Object.freeze([
  {
    type: 'mob',
    _id: exampleId('nm', 'a', 2),
    name: 'Queue Jumper',
    img: 'icons/svg/skull.svg',
    level: 1,
    designFloor: 1,
    size: 'medium',
    creatureType: 'Humanoid',
    tags: [...LOCAL],
    abilities: { str: 4, dex: 4, con: 4, int: 3, cha: 3 },
    description: 'Appears at the front of every line and has never once been seen arriving. Defends its place with a folding stool.',
    aiDescription: 'Excuse me, I was here first. I was here before first. Please step back from the front of the line.',
    attacks: [
      {
        name: 'Folding Stool',
        toHitStat: 'str',
        damageStat: 'str',
        dice: 1, die: 'd6',
        damageType: 'Bludgeoning',
        effects: 'You have been moved to the back of the line, which is behind you.'
      }
    ]
  },
  {
    type: 'mob',
    _id: exampleId('nm', 'a', 3),
    name: 'Lantern Hawker',
    img: 'icons/svg/skull.svg',
    level: 2,
    designFloor: 1,
    size: 'medium',
    creatureType: 'Humanoid',
    tags: [...LOCAL, EXAMPLE_LANTERN_LIT_TAG.id],
    abilities: { str: 4, dex: 4, con: 4, int: 3, cha: 3 },
    description: 'Sells paper lanterns from a pole and lights them for you, whether or not you asked. The lit ones are not for sale.',
    aiDescription: 'Lanterns, lanterns, three for the price of two! The price of two is not displayed. Step closer to see it.',
    attacks: [
      {
        name: 'Hot Pole',
        toHitStat: 'str',
        damageStat: 'str',
        dice: 1, die: 'd8',
        damageType: 'Bludgeoning',
        effects: 'The pole is lit at the far end and the near end both.'
      }
    ]
  },
  {
    type: 'mob',
    _id: exampleId('nm', 'a', 4),
    name: 'The Night Auditor',
    img: 'icons/svg/skull.svg',
    level: 3,
    designFloor: 1,
    size: 'medium',
    creatureType: 'Humanoid',
    tags: ['neighborhood.night-market'],
    bossTier: 'neighborhood',
    abilities: { str: 6, dex: 5, con: 6, int: 7, cha: 4 },
    description: 'Walks the market after the stalls close, counting the takings and the tenants. Nothing is ever missing from his ledger, and anything that is gets added.',
    aiDescription: 'Good evening. I will be reviewing your accounts. You do not have accounts. I will be creating some.',
    attacks: [
      {
        name: 'Ledger Slam',
        toHitStat: 'str',
        damageStat: 'str',
        dice: 2, die: 'd6',
        damageType: 'Bludgeoning',
        effects: 'The ledger is very large and has your name in it.'
      }
    ]
  }
]);
