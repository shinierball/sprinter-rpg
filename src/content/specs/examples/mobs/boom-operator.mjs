/**
 * src/content/specs/examples/mobs/boom-operator.mjs
 * Unreleased set "Boom Operator": three mobs whose reach is a tag the Mob Creator's Identity picker offers.
 * Each is a Mob Creator state: the replay (`tests/integration/mob-creator-replay.test.mjs`) enters it through the creator.
 * `exampleId('bo', 'a', 1..3)`.
 *   Overhead Boom Swinger    `perk.cog.reach`: its natural attack threatens and hits at 10 feet
 *   Inflatable Tube Mascot   `perk.cog.reach_15` on a Large body: reach is the tag, not the size
 *   Confetti Moth            `perk.cog.winged_reach`: its touch spell reaches 15 feet, its melee and threat zone stay at 5
 * The Moth's spell is a copy of the set's own Glitter Tap, as a creator's pick is. Original text, written for this system.
 */
import '../../../../data/builders/mob-payload.mjs'; // registers the `mob` payload delegate (pure)
import { exampleId } from '../ids.mjs';
import { SPECS as ITEMS } from '../items/boom-operator.mjs';

/** A copy of one of this set's items, by identifier, the way a mob made in the Mob Creator holds a picked document. */
function copyOf(identifier) {
  const { _id, ...rest } = structuredClone(ITEMS.find((item) => item.system.identifier === identifier));
  return rest;
}

export const SPECS = Object.freeze([
  {
    type: 'mob',
    _id: exampleId('bo', 'a', 1),
    name: 'Overhead Boom Swinger',
    img: 'icons/svg/skull.svg',
    level: 2,
    designFloor: 2,
    size: 'medium',
    creatureType: 'Humanoid',
    tags: ['creature.humanoid', 'perk.cog.reach'],
    abilities: { str: 5, dex: 4, con: 4, int: 2, cha: 3 },
    description: 'Holds a microphone on a pole above the scene, and has found out that the pole does not need a microphone.',
    aiDescription: 'Please welcome the man who keeps the sound crew out of shot. He has very long arms and a very short temper about the shot.',
    attacks: [
      {
        name: 'Boom Bonk',
        toHitStat: 'str',
        damageStat: 'str',
        dice: 1, die: 'd6',
        damageType: 'Bludgeoning',
        tags: ['weaponClass.natural'],
        effects: 'It arrives from above and slightly to the left of your position, which is out of shot.'
      }
    ]
  },
  {
    type: 'mob',
    _id: exampleId('bo', 'a', 2),
    name: 'Inflatable Tube Mascot',
    img: 'icons/svg/skull.svg',
    level: 3,
    designFloor: 3,
    size: 'large',
    creatureType: 'Construct',
    tags: ['perk.cog.reach_15'],
    abilities: { str: 6, dex: 3, con: 6, int: 1, cha: 4 },
    description: 'Fifteen feet of enthusiasm held up by a leaf blower. Nobody has found the off switch, and nobody has been allowed to look.',
    aiDescription: 'Our mascot has a message about commitment. It would like to deliver it from over there, and then from over here.',
    attacks: [
      {
        name: 'Flail of Enthusiasm',
        toHitStat: 'str',
        damageStat: 'str',
        dice: 1, die: 'd8',
        damageType: 'Bludgeoning',
        tags: ['weaponClass.natural'],
        effects: 'Delivered with a great deal of whooping and a small deflation.'
      }
    ]
  },
  {
    type: 'mob',
    _id: exampleId('bo', 'a', 3),
    name: 'Confetti Moth',
    img: 'icons/svg/skull.svg',
    level: 2,
    designFloor: 2,
    size: 'small',
    creatureType: 'Beast',
    tags: ['perk.cog.winged_reach'],
    abilities: { str: 1, dex: 5, con: 2, int: 5, cha: 4 },
    mana: 6,
    description: 'Drawn to the lights, and then to whoever is standing nearest to them. Its wings are wide enough to tap a target well outside its body.',
    aiDescription: 'Ladies and gentlemen, the moth. It wants you to feel included, and has brought glitter to prove it.',
    attacks: [
      {
        name: 'Wing Flutter',
        toHitStat: 'dex',
        damageStat: 'dex',
        dice: 1, die: 'd4',
        damageType: 'Slashing',
        tags: ['weaponClass.natural'],
        effects: 'Mostly a draught. Occasionally a cut.'
      }
    ],
    items: [copyOf('glitter-tap')]
  }
]);
