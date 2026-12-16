/**
 * src/content/specs/examples/mobs/sure-thing.mjs
 * Unreleased set "Sure Thing" (10.85b): one mob whose first attack carries the "hits automatically" switch (`autoHit`): its card
 * gives the target no Evade and goes straight to damage. The second attack has none, so the pair shows both cards side by side.
 * Each is a Mob Creator state: the replay (`tests/integration/mob-creator-replay.test.mjs`) enters it through the creator.
 * `exampleId('ah', 'a', 1)`. Original text, written for this system.
 */
import '../../../../data/builders/mob-payload.mjs'; // registers the `mob` payload delegate (pure)
import { exampleId } from '../ids.mjs';

export const SPECS = Object.freeze([
  {
    type: 'mob',
    _id: exampleId('ah', 'a', 1),
    name: 'Applause Sign Operator',
    img: 'icons/svg/skull.svg',
    level: 3,
    designFloor: 2,
    size: 'medium',
    creatureType: 'Humanoid',
    abilities: { str: 5, dex: 4, con: 5, int: 3, cha: 3 },
    description: 'Sits above the audience with one button. The sign has never been wrong about when to clap.',
    aiDescription: 'The sign says APPLAUSE. It is not a suggestion, and it is not aimed at the audience.',
    attacks: [
      {
        name: 'Cue Card',
        toHitStat: 'dex',
        damageStat: 'dex',
        dice: 1, die: 'd8',
        damageType: 'Bludgeoning',
        autoHit: true,
        rangeFeet: 30,
        effects: 'It is thrown the moment the sign lights, so there is nothing to dodge.'
      },
      {
        name: 'Swinging Boom',
        toHitStat: 'str',
        damageStat: 'str',
        dice: 1, die: 'd6',
        damageType: 'Bludgeoning',
        hitDifficulty: 12,
        rangeFeet: 10
      }
    ]
  }
]);
