/**
 * src/content/specs/examples/items/last-call.mjs
 * Unreleased set "Last Call": the two items the neighborhood links.
 *   `exampleId('lc', 'i', 1)` Lost Wristband, loot found in the bar (an item entry group, placed as a cache)
 *   `exampleId('lc', 'i', 2)` Sticky Floor, a trap item (loot type `trap`; a trap entry group, placed as a one-square trap Region)
 * Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';

export const SPECS = Object.freeze([
  {
    type: 'loot',
    _id: exampleId('lc', 'i', 1),
    name: 'Lost Wristband',
    img: 'icons/svg/item-bag.svg',
    system: {
      identifier: 'lost-wristband',
      description: '<p>A paper wristband from an event that ended before anyone present was born. It still admits one, to a room that has been closed for years.</p>',
      lootType: 'treasure',
      value: 10,
      quantity: 1
    }
  },
  {
    type: 'loot',
    _id: exampleId('lc', 'i', 2),
    name: 'Sticky Floor',
    img: 'icons/svg/trap.svg',
    system: {
      identifier: 'sticky-floor',
      description: '<p>A stretch of floor nobody has mopped since the grand opening. Anyone crossing it can try to pull clear (Str); otherwise they leave a boot behind and take d6 Bludgeoning per Floor getting free.</p>',
      lootType: 'trap',
      quantity: 1,
      tags: ['trap.kind.dungeon', 'trap.concealment.hidden'],
      trap: {
        avoid: { mode: 'stat', stat: 'str' },
        effects: { dice: '', damageType: 'Bludgeoning' },
        foundText: 'The floor by the door has a shine that is not polish.',
        springText: 'Your boot stays where it is. The rest of you does not.'
      }
    }
  }
]);
