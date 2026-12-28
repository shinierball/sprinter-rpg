/**
 * src/content/specs/examples/actors/backlot-tour.mjs
 * Unreleased set "The Backlot Tour", actors: the four example crawlers who stand at the Crawler Entrance of the Backlot scene,
 * one per way to fight, so a Game Master can try every station with someone suited to it:
 *   `exampleId('bt', 'a', 1)` Bev Okonkwo-Lund, Boom Pole (a Club, Strength melee)
 *   `exampleId('bt', 'a', 2)` Desmond Pike, Prop Letter Opener (a Dagger, Dexterity melee)
 *   `exampleId('bt', 'a', 3)` Ines Calloway, Bow (ranged, Dexterity)
 *   `exampleId('bt', 'a', 4)` Rupert Gage-Mbeki (the spell start, with its mana potions)
 * Each is the Crawler Creator's own Floor 1 start (twenty-one stat points). `ownership.default` is OWNER, so every player owns all four after
 * the Adventure is imported (the pack build has no user id to write). Original text, written for this system.
 */
import '../../../../data/builders/crawler-payload.mjs'; // registers the `crawler` payload delegate (pure)
import { exampleId } from '../ids.mjs';

const id = (n) => exampleId('bt', 'a', n);

/** `CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER`: the level every player holds over the four. */
const OWNER = 3;

const base = (n) => ({ type: 'crawler', _id: id(n), species: 'crawler', floor: 'Floor 1', ownership: { default: OWNER } });

export const SPECS = Object.freeze([
  {
    ...base(1),
    name: 'Bev Okonkwo-Lund',
    crawlerNumber: '#8801',
    stats: { str: 6, dex: 3, con: 5, int: 3, cha: 4 },
    starterMode: 'weapon',
    starterWeapon: 'club',
    starterWeaponName: 'Boom Pole',
    description: 'Held the boom microphone over other people\'s arguments for eleven seasons and has opinions about all of them.',
    pastTrauma: 'A live finale with no rehearsal.',
    looseEnds: 'A headset still tuned to the old channel.',
    regrets: 'Agreeing to "just one more take".'
  },
  {
    ...base(2),
    name: 'Desmond Pike',
    crawlerNumber: '#8802',
    stats: { str: 3, dex: 6, con: 4, int: 4, cha: 4 },
    starterMode: 'weapon',
    starterWeapon: 'dagger',
    starterWeaponName: 'Prop Letter Opener',
    description: 'An audience coordinator who could seat four hundred people in six minutes and is still timing it.',
    pastTrauma: 'A fire drill during a cliffhanger.',
    looseEnds: 'A clipboard of seat numbers for a building that no longer has seats.',
    regrets: 'Counting out loud.'
  },
  {
    ...base(3),
    name: 'Ines Calloway',
    crawlerNumber: '#8803',
    stats: { str: 3, dex: 6, con: 4, int: 4, cha: 4 },
    starterMode: 'weapon',
    starterWeapon: 'bow',
    description: 'The understudy for a woman who was fired out of a cannon nightly, and who took up archery as the safer career.',
    pastTrauma: 'A dress rehearsal with live ammunition.',
    looseEnds: 'A costume with someone else\'s name sewn in.',
    regrets: 'Reading the contract.'
  },
  {
    ...base(4),
    name: 'Rupert Gage-Mbeki',
    crawlerNumber: '#8804',
    stats: { str: 3, dex: 4, con: 4, int: 6, cha: 4 },
    starterMode: 'spell',
    description: 'A teleprompter operator who reads ahead of everyone, out loud, which is how he found the spell.',
    pastTrauma: 'A scroll speed set by an intern.',
    looseEnds: 'A script with the last page missing.',
    regrets: 'Skipping to the end.'
  }
]);
