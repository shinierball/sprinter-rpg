/**
 * src/content/specs/examples/mobs/ratings-slump.mjs
 * Unreleased set "Ratings Slump", mobs: a mob made to arrive in numbers and a mob the System AI will not touch.
 *   `exampleId('rs', 'a', 1)` Filler Contestant: level 2, tagged `mob.summoned` (it stays out of a Boss's action count) and `mob.stream`
 *     (it gives no experience and no loot), so one dropped onto a scene by hand pays nothing, as one a Mob Stream sends does.
 *   `exampleId('rs', 'a', 2)` The Continuity Supervisor: level 4, tagged `rule.imbalance-proof`, so the AI Imbalance dial adds no Floor bonus to it.
 * Original text, written for this system.
 */
import '../../../../data/builders/mob-payload.mjs'; // registers the `mob` payload delegate (pure)
import { exampleId } from '../ids.mjs';

export const SPECS = Object.freeze([
  {
    type: 'mob',
    _id: exampleId('rs', 'a', 1),
    name: 'Filler Contestant',
    img: 'icons/svg/skull.svg',
    level: 2,
    designFloor: 1,
    size: 'medium',
    creatureType: 'Humanoid',
    isSummoned: true,
    tags: ['mob.stream'],
    abilities: { str: 4, dex: 4, con: 4, int: 3, cha: 3 },
    description: 'Sent in when the numbers dip. Arrives with a lanyard, a smile and no idea which show this is. Nobody has asked for a name, and nobody will.',
    aiDescription: 'Welcome, contestant. You were not on the list. Neither was the last one.',
    attacks: [
      {
        name: 'Clipboard Swing',
        toHitStat: 'str',
        damageStat: 'str',
        dice: 1, die: 'd4',
        damageType: 'Bludgeoning',
        effects: 'The clipboard is blank. The swing is not.'
      }
    ]
  },
  {
    type: 'mob',
    _id: exampleId('rs', 'a', 2),
    name: 'The Continuity Supervisor',
    img: 'icons/svg/skull.svg',
    level: 4,
    designFloor: 2,
    size: 'medium',
    creatureType: 'Humanoid',
    tags: ['rule.imbalance-proof'],
    abilities: { str: 4, dex: 5, con: 5, int: 7, cha: 4 },
    description: 'Keeps every scene exactly as it was. The System AI changes the odds of everything else in the building and has never been able to change this.',
    aiDescription: 'The cup was on the left. It was on the left in the last take. Put it back on the left.',
    attacks: [
      {
        name: 'Reshoot',
        toHitStat: 'dex',
        damageStat: 'int',
        dice: 1, die: 'd8',
        damageType: 'Psychic',
        effects: 'You are asked to do that again, exactly as before.'
      }
    ]
  }
]);
