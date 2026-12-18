/**
 * src/content/specs/examples/mobs/wild-card.mjs
 * Unreleased set "Wild Card" (10.91): one mob whose first attack deals one of several damage types, picked at each roll
 * (`baseDamage.damageTypes`): the second attack has one type, so the pair shows both kinds side by side.
 * Each is a Mob Creator state: the replay (`tests/integration/mob-creator-replay.test.mjs`) enters it through the creator.
 * `exampleId('wc', 'a', 1)`. Original text, written for this system.
 */
import '../../../../data/builders/mob-payload.mjs'; // registers the `mob` payload delegate (pure)
import { exampleId } from '../ids.mjs';

export const SPECS = Object.freeze([
  {
    type: 'mob',
    _id: exampleId('wc', 'a', 1),
    name: 'Prop Saboteur',
    img: 'icons/svg/skull.svg',
    level: 4,
    designFloor: 3,
    size: 'medium',
    creatureType: 'Humanoid',
    abilities: { str: 4, dex: 6, con: 4, int: 5, cha: 3 },
    description: 'Has been tampering with the set since before the set was built. The paperwork lists what he did to the equipment as "improvements".',
    aiDescription: 'Whatever he touched last is what goes wrong next. He keeps no record, so nobody knows which it will be.',
    attacks: [
      {
        name: 'Cut the Wrong Wire',
        toHitStat: 'dex',
        damageStat: 'dex',
        dice: 2, die: 'd6',
        damageType: 'Physical',
        damageTypes: ['Acid', 'Electric', 'Fire', 'Ice'],
        hitDifficulty: 12,
        rangeFeet: 30,
        effects: 'The type is whichever piece of equipment he sabotaged that morning: acid, electric, fire or ice. The attacker picks it each time it is rolled.'
      },
      {
        name: 'Dropped Sandbag',
        toHitStat: 'str',
        damageStat: 'str',
        dice: 1, die: 'd8',
        damageType: 'Bludgeoning',
        hitDifficulty: 10,
        rangeFeet: 10
      }
    ]
  }
]);
