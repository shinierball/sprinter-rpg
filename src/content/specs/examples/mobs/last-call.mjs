/**
 * src/content/specs/examples/mobs/last-call.mjs
 * Unreleased set "Last Call", mobs: the bar-back `exampleId('lc', 'a', 1)`, a plain level-1 mob the neighborhood lists as its one
 * local kind, and the closing manager `exampleId('lc', 'a', 2)`, a Neighborhood Boss (`bossTier`, so a scenario never scales it).
 * Both carry the neighborhood's membership tag (`neighborhood.last-call`). Original text, written for this system.
 */
import '../../../../data/builders/mob-payload.mjs'; // registers the `mob` payload delegate (pure)
import { exampleId } from '../ids.mjs';

const LOCAL = ['neighborhood.last-call'];

export const SPECS = Object.freeze([
  {
    type: 'mob',
    _id: exampleId('lc', 'a', 1),
    name: 'Bar-Back',
    img: 'icons/svg/skull.svg',
    level: 1,
    designFloor: 1,
    size: 'medium',
    creatureType: 'Humanoid',
    tags: [...LOCAL],
    abilities: { str: 4, dex: 4, con: 4, int: 3, cha: 3 },
    description: 'Restocks the bar between the end of the night and the start of the next one, and has not been told the second one never comes. Carries a crate in each hand and will not put either down.',
    aiDescription: 'Mind your back. Mind your front. Mind the crate, it has a corner.',
    attacks: [
      {
        name: 'Crate of Empties',
        toHitStat: 'str',
        damageStat: 'str',
        dice: 1, die: 'd6',
        damageType: 'Bludgeoning',
        effects: 'The empties are returned to you, one at a time.'
      }
    ]
  },
  {
    type: 'mob',
    _id: exampleId('lc', 'a', 2),
    name: 'The Closing Manager',
    img: 'icons/svg/skull.svg',
    level: 3,
    designFloor: 1,
    size: 'medium',
    creatureType: 'Humanoid',
    tags: [...LOCAL],
    bossTier: 'neighborhood',
    abilities: { str: 6, dex: 5, con: 6, int: 6, cha: 5 },
    description: 'Locks the doors at the stroke of last call and then announces last call. Nobody has been seen leaving since, and the manager considers this a good night.',
    aiDescription: 'We are now closed. We have been closed for some time. Please finish your drink. It is not your drink.',
    attacks: [
      {
        name: 'Bunch of Keys',
        toHitStat: 'str',
        damageStat: 'str',
        dice: 2, die: 'd6',
        damageType: 'Bludgeoning',
        effects: 'None of the keys fit anything, including the door.'
      }
    ]
  }
]);
