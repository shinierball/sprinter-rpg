/**
 * src/content/specs/examples/mobs/backlot-tour.mjs
 * Unreleased set "The Backlot Tour", mobs: the two local kinds of the Backlot neighborhood, `exampleId('bt', 'a', 5)` and `exampleId('bt', 'a', 6)`,
 * plain level-1 mobs carrying the neighborhood's membership tag (`neighborhood.backlot`), so the Sound Stage fight's roster draws them.
 * Original text, written for this system.
 */
import '../../../../data/builders/mob-payload.mjs'; // registers the `mob` payload delegate (pure)
import { exampleId } from '../ids.mjs';

const LOCAL = ['neighborhood.backlot'];

export const SPECS = Object.freeze([
  {
    type: 'mob',
    _id: exampleId('bt', 'a', 5),
    name: 'Clipboard Usher',
    img: 'icons/svg/skull.svg',
    level: 1,
    designFloor: 1,
    size: 'medium',
    creatureType: 'Humanoid',
    tags: [...LOCAL],
    abilities: { str: 4, dex: 4, con: 4, int: 3, cha: 3 },
    description: 'Seats the audience and has been told the audience is you. Checks your name against a list that is mostly crossed out, then checks it again.',
    aiDescription: 'Row F. Seat nine. It has been given to someone else. So has seat ten.',
    attacks: [
      {
        name: 'Heavy Clipboard',
        toHitStat: 'str',
        damageStat: 'str',
        dice: 1, die: 'd6',
        damageType: 'Bludgeoning',
        effects: 'The clipboard is returned with a note attached.'
      }
    ]
  },
  {
    type: 'mob',
    _id: exampleId('bt', 'a', 6),
    name: 'Cue Card Gremlin',
    img: 'icons/svg/skull.svg',
    level: 1,
    designFloor: 1,
    size: 'small',
    creatureType: 'Humanoid',
    tags: [...LOCAL],
    abilities: { str: 3, dex: 5, con: 3, int: 4, cha: 3 },
    description: 'Lives in the cue-card rack and holds up the wrong card at the wrong time. Fond of the one that says APPLAUSE.',
    aiDescription: 'LAUGH. GASP. LAUGH AGAIN. THIS CARD IS UPSIDE DOWN.',
    attacks: [
      {
        name: 'Paper Cut',
        toHitStat: 'dex',
        damageStat: 'dex',
        dice: 1, die: 'd4',
        damageType: 'Slashing',
        effects: 'The card is held up afterwards so the audience can see.'
      }
    ]
  }
]);
