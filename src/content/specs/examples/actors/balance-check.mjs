/**
 * src/content/specs/examples/actors/balance-check.mjs
 * Unreleased set "Balance Check", actors: the stock party the balance report (`scripts/combat-sim-balance.mjs`) fights every
 * mob group against. Four crawlers, each a Level 1 start with one way to hurt something, so the Combat Simulator has a party
 * with a melee Strength weapon, a melee Dexterity weapon, a ranged weapon and a spell:
 *   `exampleId('bc', 'a', 1)` Marcy Delacroix-Oyelaran, Club (Strength melee)
 *   `exampleId('bc', 'a', 2)` Tobias Quill, Dagger (Dexterity melee)
 *   `exampleId('bc', 'a', 3)` Priya Nakamura-Webb, Bow (ranged, Dexterity)
 *   `exampleId('bc', 'a', 4)` Gus Applebaum, Pyrotechnic Cue (the spell start, with its mana potions)
 * Stat totals follow the other Level 1 examples (twenty-one points, Floor 1). Original text, written for this system.
 */
import '../../../../data/builders/crawler-payload.mjs'; // registers the `crawler` payload delegate (pure)
import { exampleId } from '../ids.mjs';

const id = (n) => exampleId('bc', 'a', n);

export const SPECS = Object.freeze([
  {
    type: 'crawler',
    _id: id(1),
    name: 'Marcy Delacroix-Oyelaran',
    crawlerNumber: '#7101',
    species: 'crawler',
    floor: 'Floor 1',
    stats: { str: 6, dex: 3, con: 5, int: 3, cha: 4 },
    starterMode: 'weapon',
    starterWeapon: 'club',
    description: 'Was the stagehand who kept the heavy doors from slamming, and takes the work to heart.',
    pastTrauma: 'A rigging accident that was nobody\'s fault on paper.',
    looseEnds: 'A union card that expired during the premiere.',
    regrets: 'Volunteering to hold the other end.'
  },
  {
    type: 'crawler',
    _id: id(2),
    name: 'Tobias Quill',
    crawlerNumber: '#7102',
    species: 'crawler',
    floor: 'Floor 1',
    stats: { str: 3, dex: 6, con: 4, int: 4, cha: 4 },
    starterMode: 'weapon',
    starterWeapon: 'dagger',
    description: 'A process server who found out the summons goes both ways.',
    pastTrauma: 'Served papers to the wrong building and was thanked for it.',
    looseEnds: 'One envelope that was never delivered.',
    regrets: 'Signing for it.'
  },
  {
    type: 'crawler',
    _id: id(3),
    name: 'Priya Nakamura-Webb',
    crawlerNumber: '#7103',
    species: 'crawler',
    floor: 'Floor 1',
    stats: { str: 3, dex: 6, con: 4, int: 4, cha: 4 },
    starterMode: 'weapon',
    starterWeapon: 'bow',
    description: 'A community-theatre archer who was only ever meant to hit the painted target.',
    pastTrauma: 'A matinee in which the target moved.',
    looseEnds: 'A quiver with the wrong sponsor on it.',
    regrets: 'Learning to aim.'
  },
  {
    type: 'crawler',
    _id: id(4),
    name: 'Gus Applebaum',
    crawlerNumber: '#7104',
    species: 'crawler',
    floor: 'Floor 1',
    stats: { str: 3, dex: 4, con: 4, int: 6, cha: 4 },
    starterMode: 'spell',
    description: 'A special-effects assistant who trusts a cue sheet more than a person.',
    pastTrauma: 'A smoke test, a closed door and a very long weekend.',
    looseEnds: 'A cue sheet with one line crossed out in someone else\'s hand.',
    regrets: 'Reading the sheet out loud.'
  }
]);
