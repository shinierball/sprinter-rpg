/**
 * src/content/specs/examples/mobs/casting-call.mjs
 * Unreleased set "Casting Call": three mobs that carry the six creature tags 10.82t added, two tags each. The first tag is the
 * creature type the Mob Creator's Identity select sets (and its name shows as the type); the second is added with the tag picker.
 * Each is a Mob Creator state: the replay (`tests/integration/mob-creator-replay.test.mjs`) enters it through the creator.
 * `exampleId('cl', 'a', 1..3)`.
 *   Understudy of the Understudy   `creature.shapeshifter`, `creature.monstrous`
 *   Craft Services Cabinet          `creature.construct`, `creature.mimic`
 *   Continuity Error                `creature.aberration`, `creature.insectoid`
 * Original text, written for this system.
 */
import '../../../../data/builders/mob-payload.mjs'; // registers the `mob` payload delegate (pure)
import { exampleId } from '../ids.mjs';

export const SPECS = Object.freeze([
  {
    type: 'mob',
    _id: exampleId('cl', 'a', 1),
    name: 'Understudy of the Understudy',
    img: 'icons/svg/skull.svg',
    level: 3,
    designFloor: 2,
    size: 'medium',
    creatureType: 'Shapeshifter',
    tags: ['creature.shapeshifter', 'creature.monstrous'],
    abilities: { str: 4, dex: 5, con: 4, int: 3, cha: 5 },
    description: 'Learned every part in the show, then learned the people playing them. Leaves the green room as whoever you were hoping to see.',
    aiDescription: 'Tonight the role of your oldest friend will be played by someone else. Please applaud when it takes off the face.',
    attacks: [
      {
        name: 'Borrowed Embrace',
        toHitStat: 'str',
        damageStat: 'str',
        dice: 1, die: 'd8',
        damageType: 'Bludgeoning',
        tags: ['weaponClass.natural'],
        effects: 'It hugs like someone it has met. It has not met you.'
      }
    ]
  },
  {
    type: 'mob',
    _id: exampleId('cl', 'a', 2),
    name: 'Craft Services Cabinet',
    img: 'icons/svg/skull.svg',
    level: 4,
    designFloor: 2,
    size: 'large',
    creatureType: 'Construct',
    tags: ['creature.construct', 'creature.mimic'],
    abilities: { str: 6, dex: 2, con: 7, int: 2, cha: 3 },
    description: 'A snack cabinet bolted to the wall, with a sign that says Help Yourself. It means it as a threat.',
    aiDescription: 'Please help yourself to a bagel. The cabinet will be helping itself to the rest of you.',
    attacks: [
      {
        name: 'Snack Drawer Slam',
        toHitStat: 'str',
        damageStat: 'str',
        dice: 2, die: 'd6',
        damageType: 'Bludgeoning',
        tags: ['weaponClass.natural'],
        effects: 'The drawer closes on your hand. The label inside says the hand was complimentary.'
      }
    ]
  },
  {
    type: 'mob',
    _id: exampleId('cl', 'a', 3),
    name: 'Continuity Error',
    img: 'icons/svg/skull.svg',
    level: 2,
    designFloor: 1,
    size: 'small',
    creatureType: 'Aberration',
    tags: ['creature.aberration', 'creature.insectoid'],
    abilities: { str: 2, dex: 6, con: 3, int: 3, cha: 2 },
    description: 'It was a prop one scene ago. Now it has too many legs and a different hat, and nobody in editing will admit to it.',
    aiDescription: 'In the last shot it was a teacup. We have chosen not to explain the legs.',
    attacks: [
      {
        name: 'Wrong Number of Legs',
        toHitStat: 'dex',
        damageStat: 'dex',
        dice: 1, die: 'd6',
        damageType: 'Piercing',
        tags: ['weaponClass.natural'],
        effects: 'Each hit is described differently by each witness.'
      }
    ]
  }
]);
