/**
 * src/content/specs/examples/mobs/backstage-pass.mjs
 * Unreleased set "Backstage Pass": the Velvet Rope Troll, `exampleId('bp', 'a', 1)`. Its four traits are reaction traits
 * (each a buff carrying one `reactions` row with `reactor: 'bearer'`: how the troll reacts to the party in front of it). Original
 * text, written for this system.
 */
import '../../../../data/builders/mob-payload.mjs'; // registers the `mob` payload delegate (pure)
import { exampleId } from '../ids.mjs';

export const SPECS = Object.freeze([
  {
    type: 'mob',
    _id: exampleId('bp', 'a', 1),
    name: 'Velvet Rope Troll',
    img: 'icons/svg/skull.svg',
    level: 4,
    designFloor: 3,
    size: 'large',
    creatureType: 'Troll',
    tags: ['creature.troll'],
    abilities: { str: 7, dex: 2, con: 7, int: 2, cha: 3 },
    description: 'Holds the rope at the entrance to the green room and keeps a list. It remembers every name on it, and the ones that are not.',
    aiDescription: 'Our bouncer tonight is a troll, a rope and a clipboard. He is not on the guest list. He is the guest list.',
    attacks: [
      {
        name: 'Rope Line',
        toHitStat: 'str',
        damageStat: 'str',
        dice: 1, die: 'd10',
        damageType: 'Bludgeoning',
        effects: 'The rope is velvet. The stanchion is not.'
      }
    ],
    traits: [
      {
        name: 'Remembers Your Skulls',
        type: 'reaction',
        reactions: [{ reactor: 'bearer', kind: 'attitude', option: 'opposed', label: 'Remembers your skulls', condition: { all: [], any: ['subject.mark.player_killer'], none: [] } }]
      },
      {
        name: 'Will Not Hear You Out',
        type: 'reaction',
        reactions: [{ reactor: 'bearer', kind: 'check', option: 'disadvantage', label: 'Will not hear you out', condition: { all: [], any: ['subject.mark.player_killer'], none: [] } }]
      },
      {
        name: 'Top Ten Pass',
        type: 'reaction',
        reactions: [{ reactor: 'bearer', kind: 'note', label: 'Lets Top Ten through without a wristband', condition: { all: [], any: ['subject.mark.top_ten'], none: [] } }]
      },
      {
        name: 'Selfie Toll',
        type: 'reaction',
        reactions: [{ reactor: 'bearer', kind: 'note', notoriety: 3, label: 'Asks for a selfie first' }]
      }
    ]
  }
]);
