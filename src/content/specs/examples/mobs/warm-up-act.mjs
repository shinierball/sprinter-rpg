/**
 * src/content/specs/examples/mobs/warm-up-act.mjs
 * Unreleased set "Warm-Up Act", mobs. `exampleId('wu', 'a', 1..2)`:
 *   1 Foam Audience Member  level 2, Small: a stagehand in a foam audience mask who claps at the wrong moments; one folding-chair swing
 *   2 Applause Engine       a generator (`mob.generator`, key `applause`) that makes a Foam Audience Member on a round trigger and on kills,
 *                       can be shut off by a skill check or by the lever linked to its key, and explodes when destroyed
 * Each is a Mob Creator state: the generator block is the draft's `spec.generator`, and the two skills it explodes with are
 * `explosionItemsOf(generator)`, the ones the Generator stage adds. Original text, written for this system.
 */
import '../../../../data/builders/mob-payload.mjs'; // registers the `mob` payload delegate (pure)
import { exampleId } from '../ids.mjs';
import { explosionItemsOf } from '../../../../data/mob-creator/generator-spec.mjs';
import { DEFAULT_DISARM_QUERY } from '../../../../models/fields/trap-fields.mjs';

const SEAT_FILLER_ID = exampleId('wu', 'a', 1);
const ENGINE_ID = exampleId('wu', 'a', 2);
/** Where the engine's spawns land: a `spawnZone` Region of this name, else the cells beside the engine. */
const ZONE = 'applause';

const generator = Object.freeze({
  key: 'applause',
  produce: { mode: 'actor', uuid: `Compendium.sprinter-rpg.examples-actors.Actor.${SEAT_FILLER_ID}`, tableUuid: '', zone: ZONE },
  spawnMode: 'auto',
  caps: { maxAlive: 6, budget: 20, lifetimeRounds: 0 },
  triggers: [
    { id: 'trigger-1', kind: 'round', count: 1, every: 1, startRound: 2, scope: 'scene', range: 0, query: { all: [], any: [], none: [] }, includeOwn: false },
    { id: 'trigger-2', kind: 'kill', count: 2, every: 1, startRound: 1, scope: 'scene', range: 0, query: { all: [], any: [], none: [] }, includeOwn: false },
    { id: 'trigger-3', kind: 'manual', count: 1, every: 1, startRound: 1, scope: 'scene', range: 0, query: { all: [], any: [], none: [] }, includeOwn: false }
  ],
  disarms: [
    { id: 'disarm-1', kind: 'skill', checks: 2, dc: null, query: { all: [...DEFAULT_DISARM_QUERY.all], any: [...DEFAULT_DISARM_QUERY.any], none: [...DEFAULT_DISARM_QUERY.none] }, key: '', consume: false },
    { id: 'disarm-2', kind: 'switch', checks: 1, dc: null, query: { all: [], any: [], none: [] }, key: '', consume: false }
  ],
  onDisarm: 'inert',
  explodes: true,
  grade: 'E',
  rankFollowsFloor: true,
  rank: 1
});

/** Its Self Destruct and the Contingency naming it, each with the `_id` the pack keeps: the engine's id head, `i` and a counter from 91, clear of the position-derived ids (`i00001` and up) of its other items. */
const explosion = explosionItemsOf(generator).map((data, index) => ({ ...data, _id: `${ENGINE_ID.slice(0, 10)}i0009${index + 1}` }));

export const SPECS = Object.freeze([
  {
    type: 'mob',
    _id: SEAT_FILLER_ID,
    name: 'Foam Audience Member',
    img: 'icons/svg/skull.svg',
    level: 2,
    designFloor: 1,
    size: 'small',
    creatureType: 'Humanoid',
    abilities: { str: 3, dex: 4, con: 3, int: 2, cha: 3 },
    description: 'A stagehand in a foam audience mask, hired to make the studio look full. Claps at the wrong moments and is, in every other respect, a very good sport.',
    aiDescription: 'Please welcome the member of our audience who was not asked to be here. He has a chair. He would like you to see the chair.',
    attacks: [
      {
        name: 'Folding-Chair Swing',
        toHitStat: 'str',
        damageStat: 'str',
        dice: 1, die: 'd6',
        damageType: 'Bludgeoning',
        effects: 'The chair folds on the way in. So, briefly, do you.'
      }
    ]
  },
  {
    type: 'mob',
    _id: ENGINE_ID,
    name: 'Applause Engine',
    img: 'icons/svg/skull.svg',
    level: 4,
    designFloor: 2,
    size: 'medium',
    creatureType: 'Construct',
    bars: 3,
    abilities: { str: 1, dex: 1, con: 6, int: 3, cha: 1 },
    description: 'A humming studio console with a red ON AIR bulb. Press a button on it and a person arrives to clap. It has never been seen to stop, and it has a big red lever on the side that somebody else is meant to pull.',
    aiDescription: 'Our audience is made on the premises. Please do not look behind the console. The bulb is on. The bulb is always on.',
    generator,
    items: explosion
  }
]);
