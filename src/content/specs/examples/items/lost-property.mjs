/**
 * src/content/specs/examples/items/lost-property.mjs
 * Unreleased set "Lost Property": the contestant-issue backpack. `exampleId('lo', 'i', 1)`. The chests, sacks and boxes
 * are the loot of the set's two mobs (mobs/lost-property.mjs): a container holds only items of its own actor. Original
 * text, written for this system.
 */
import { exampleId } from '../ids.mjs';

export const SPECS = Object.freeze([
  {
    type: 'gear',
    _id: exampleId('lo', 'i', 1),
    name: 'Regulation Contestant Backpack',
    img: 'icons/svg/chest.svg',
    system: {
      identifier: 'regulation-contestant-backpack',
      slot: 'back',
      value: 20,
      tags: ['container.backpack'],
      description: '<p>Issued at intake in one size, which is no size. Holds other items the wearer owns; the straps are adjustable and the adjustment is final.</p>'
    }
  }
]);
