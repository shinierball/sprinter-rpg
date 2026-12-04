/**
 * src/content/specs/examples/items/backstage-pass.mjs
 * Unreleased set "Backstage Pass": one gear item, `exampleId('bp', 'i', 1)`. The Crew Lanyard carries four `reactions`
 * rows that other parties read when they look at its wearer: the stage crew (a faction tag on an NPC or Mob) is not
 * automatically hostile and hears out a social check, crew NPCs give a discount, and trolls are enraged. The rows are
 * `reactor: 'other'` (they say how others react to the holder). Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';

const CREW = 'subject.faction.stage_crew';

export const SPECS = Object.freeze([
  {
    type: 'gear',
    _id: exampleId('bp', 'i', 1),
    name: 'Crew Lanyard',
    img: 'icons/svg/aura.svg',
    system: {
      identifier: 'crew-lanyard',
      slot: 'accessory',
      description: '<p>Laminated, numbered and not yours. The stage crew will not turn on you at first sight, will hear you out, and will take 15% off the craft-services cart. Trolls take it personally: their hits do +1 damage to you for each Floor number. The crew rarely says why.</p>',
      reactions: [
        { reactor: 'other', kind: 'attitude', option: 'reluctant', lapse: 'hostileFloor', label: 'The crew tolerates you', condition: { all: [CREW], any: [], none: [] } },
        { reactor: 'other', kind: 'check', option: 'advantage', label: 'Speaks fluent call sheet', condition: { all: [CREW], any: [], none: [] } },
        { reactor: 'other', kind: 'price', value: 15, label: 'Crew discount', condition: { all: [CREW, 'subject.kind.npc'], any: [], none: [] } },
        { reactor: 'other', kind: 'targeting', option: 'enraged', label: 'Trolls hate the crew', condition: { all: [], any: ['subject.creature.troll'], none: [] } }
      ],
      defenseModifiers: [
        { kind: 'damageTaken', label: 'Union grudge', value: 1, scaleBy: { source: 'floor' }, condition: { all: [], any: ['attacker.creature.troll'], none: [] } }
      ]
    }
  }
]);
