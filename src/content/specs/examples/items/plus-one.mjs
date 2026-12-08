/**
 * src/content/specs/examples/items/plus-one.mjs
 * Release set "Plus One", items. One class whose starting items are two companions, each naming a pet template of the set's
 * actors by identifier (a template carries the tag `id.pet.<identifier>`): an `actor:pet` entry and an `actor:mount` entry.
 * `exampleId('po', 'i', 1..2)`: 1 the class, 2 a pet carrier (tag `pet.carrier`, 12.40: the pet sheet's Stow looks for it). All text is original.
 */
import { exampleId } from '../ids.mjs';

const id = (n) => exampleId('po', 'i', n);
const row = (path, value) => ({ path: `system.${path}`, row: value });

/** The identifiers of the two pet templates (actors/plus-one.mjs tags them `id.pet.<identifier>`). */
export const PLUS_ONE_PET = 'plus-one-goose';
export const PLUS_ONE_MOUNT = 'plus-one-warthog';

export const SPECS = Object.freeze([
  {
    type: 'class',
    _id: id(1),
    name: 'Guest Handler',
    img: 'icons/svg/pawprint.svg',
    description: 'The contract allows one guest. You brought two, and neither of them is an agent. Both were cleared with the animal wrangler, who has since asked not to be named.',
    archetypes: ['archetype.fighter'],
    isEarthClass: false,
    customBenefits: [
      {
        name: 'Cleared Guests',
        rows: [
          row('tags', 'archetype.fighter'),
          row('startingItems', { itemType: 'actor:pet', identifier: PLUS_ONE_PET, mode: 'fixed', quantity: 1, label: 'Plus-One Goose' }),
          row('startingItems', { itemType: 'actor:mount', identifier: PLUS_ONE_MOUNT, mode: 'fixed', quantity: 1, label: 'Plus-One Warthog' })
        ]
      }
    ]
  },
  {
    type: 'gear',
    _id: id(2),
    name: 'Sponsor-Branded Travel Crate',
    img: 'icons/svg/item-bag.svg',
    system: {
      identifier: 'sponsor-branded-travel-crate',
      slot: 'accessory',
      description: '<p>A padded crate with a breathing hole shaped like the sponsor\'s logo. Stow a pet in it and the pet rides in your Inventory, unharmed and a little insulted. Air holes are not guaranteed by the sponsor.</p>',
      tags: ['pet.carrier']
    }
  }
]);
