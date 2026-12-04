/**
 * src/content/specs/examples/items/cutting-room.mjs
 * Unreleased set "Cutting Room Floor": the Salvage craft rows. `exampleId('cu', 'i', 1..2)`: 1 a Skill whose `salvageCheck` rows
 * (45 minutes keeping half from Rank 0, keeping all from Rank 8) follow a different ladder from the canon Salvage Skill's; 2 a
 * clapperboard whose `craftReroll` row gives the owner a reroll of a failed craft from a Skill-less gear item. Original text.
 */
import { exampleId } from '../ids.mjs';

export const SPECS = Object.freeze([
  {
    type: 'skill',
    _id: exampleId('cu', 'i', 1),
    name: 'Prop Stripping',
    img: 'icons/svg/combat.svg',
    system: {
      identifier: 'prop-stripping',
      description: '<p>Between takes you pull the good screws out of whatever just fell apart on camera. After a failed craft you may roll this Unopposed: it takes 45 minutes and a Success keeps half the materials the failure cost you. From Rank 8 a Success keeps all of them. The studio is not liable for what is left.</p>',
      stat: 'int',
      rank: 1,
      checkType: 'skill',
      checkNote: 'Unopposed',
      craftModifiers: [
        { kind: 'salvageCheck', label: 'Strip the set (45 min, half)', value: 45, multiplier: 0.5, minRank: 0, scope: 'owner' },
        { kind: 'salvageCheck', label: 'Strip the set (45 min, all)', value: 45, multiplier: 1, minRank: 8, scope: 'owner' }
      ]
    }
  },
  {
    type: 'gear',
    _id: exampleId('cu', 'i', 2),
    name: 'Second Take Clapperboard',
    img: 'icons/svg/clockwork.svg',
    system: {
      identifier: 'second-take-clapperboard',
      description: '<p>Borrowed from the sponsor\'s closet. Whoever carries it may take a failed or nearly failed craft again with Advantage, for ten more minutes. The second take is the one that airs.</p>',
      slot: 'accessory',
      quantity: 1,
      craftModifiers: [
        { kind: 'craftReroll', label: 'Take two', value: 10 }
      ]
    }
  }
]);
