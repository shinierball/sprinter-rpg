/**
 * src/content/specs/examples/items/night-market.mjs
 * Unreleased set "Night Market": the documents the neighborhood and the quest of that set link by uuid or identifier.
 *   `exampleId('nm', 'i', 1)` Stallkeeper's Favour, a buff: the boon of the set's NPC, named by its identifier
 *   `exampleId('nm', 'i', 2)` Paper Lantern, loot found in the neighborhood
 *   `exampleId('nm', 'i', 3)` Night Market Pass, loot the neighborhood rewards
 *   `exampleId('nm', 'i', 4)` Numbered Claim Tag, the quest's key item
 *   `exampleId('nm', 'i', 5)` Lost Prop Voucher, the quest's reward item
 * Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';

/** The identifier the set's NPC row names as its boon (`boon.buff`). */
export const NIGHT_MARKET_BOON = 'stallkeepers-favour';

/** A loot item with no rules of its own: a thing to find, to carry or to be given, at a pinned price. */
const treasure = (n, name, identifier, value, description) => ({
  type: 'loot',
  _id: exampleId('nm', 'i', n),
  name,
  img: 'icons/svg/item-bag.svg',
  system: { identifier, description: `<p>${description}</p>`, lootType: 'treasure', value, quantity: 1 }
});

export const SPECS = Object.freeze([
  {
    type: 'buff',
    _id: exampleId('nm', 'i', 1),
    name: 'Stallkeeper\'s Favour',
    img: 'icons/svg/aura.svg',
    system: {
      identifier: NIGHT_MARKET_BOON,
      description: '<p>A stallkeeper has put in a word for you with the other stalls. For an hour, +1 Charisma: prices come down and doors are held.</p>',
      grants: [{ kind: 'stat', stat: 'cha', value: 1, label: 'Stallkeeper\'s Favour' }],
      durationConfig: { type: 'hours', value: 1 }
    }
  },
  treasure(2, 'Paper Lantern', 'paper-lantern', 15, 'A lantern with a stall number on it. Lit, it makes the alley friendlier and the shadows more specific.'),
  treasure(3, 'Night Market Pass', 'night-market-pass', 40, 'A laminated pass that is valid at every stall and honoured at none. The stallkeepers like to see it anyway.'),
  treasure(4, 'Numbered Claim Tag', 'numbered-claim-tag', 5, 'A brass tag stamped 0000. Somewhere on this floor is the prop it claims.'),
  treasure(5, 'Lost Prop Voucher', 'lost-prop-voucher', 100, 'Good for one prop, one time, at the counter that closed last week.')
]);
