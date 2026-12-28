/**
 * src/content/specs/examples/mobs/waiver-season.mjs
 * Unreleased set "Waiver Season", the mob: a swarm. A Mob Creator state: the Identity select sets `creature.swarm` as its type (its
 * name shows as the type) and the tag picker adds `creature.humanoid`. `exampleId('ws', 'a', 1)`.
 * Original text, written for this system.
 */
import '../../../../data/builders/mob-payload.mjs'; // registers the `mob` payload delegate (pure)
import { exampleId } from '../ids.mjs';

export const SPECS = Object.freeze([
  {
    type: 'mob',
    _id: exampleId('ws', 'a', 1),
    name: 'Studio Audience Overflow',
    img: 'icons/svg/skull.svg',
    level: 3,
    designFloor: 2,
    size: 'large',
    creatureType: 'Swarm',
    tags: ['creature.swarm', 'creature.humanoid'],
    abilities: { str: 4, dex: 4, con: 5, int: 2, cha: 3 },
    description: 'Everyone who was told the studio was full and came anyway. They move as one and they all want the good seats.',
    aiDescription: 'Please remain seated. The audience would like to remind you that you are in its seat.',
    attacks: [
      {
        name: 'Standing Ovation',
        toHitStat: 'str',
        damageStat: 'str',
        dice: 1, die: 'd8',
        damageType: 'Bludgeoning',
        tags: ['weaponClass.natural'],
        effects: 'Four hundred people stand up at once. You are in the aisle.'
      }
    ]
  }
]);
