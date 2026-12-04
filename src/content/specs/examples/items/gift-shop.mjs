/**
 * src/content/specs/examples/items/gift-shop.mjs
 * Release set "Gift Shop": the four things the studio's merchants stock. Set debris is Misc. Junk, which a merchant buys and sells at its
 * own junk price. The two NPCs in `../actors/gift-shop.mjs` embed copies of these. Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';

export const FOAM_FINGER_IDENTIFIER = 'studio-foam-finger';
export const BOTTLED_WATER_IDENTIFIER = 'complimentary-bottled-water';
export const SET_DEBRIS_IDENTIFIER = 'bag-of-set-debris';
export const HEADSHOT_IDENTIFIER = 'signed-headshot';

export const SPECS = Object.freeze([
  {
    type: 'gear',
    _id: exampleId('gs', 'i', 1),
    name: 'Studio Foam Finger',
    img: 'icons/svg/hazard.svg',
    system: {
      identifier: FOAM_FINGER_IDENTIFIER,
      slot: 'accessory',
      description: '<p>Number one, according to the printing on it. Wearable, waveable, and not rated for anything else. The shop will haggle, but not below what the finger cost to foam.</p>',
      value: 40,
      minPrice: 30
    }
  },
  {
    type: 'loot',
    _id: exampleId('gs', 'i', 2),
    name: 'Complimentary Bottled Water',
    img: 'icons/svg/regen.svg',
    system: {
      identifier: BOTTLED_WATER_IDENTIFIER,
      description: '<p>Complimentary, in the sense that it is on the receipt. Sealed, room temperature, and lightly branded.</p>',
      lootType: 'consumable',
      value: 5,
      quantity: 12
    }
  },
  {
    type: 'loot',
    _id: exampleId('gs', 'i', 3),
    name: 'Bag of Set Debris',
    img: 'icons/svg/item-bag.svg',
    system: {
      identifier: SET_DEBRIS_IDENTIFIER,
      description: '<p>Splinters, glitter and one shoe. Swept up after the last taping and sold by the bag, because nobody would take it for free.</p>',
      lootType: 'crafting',
      quantity: 30,
      tags: ['material.crafting', 'material.misc_junk']
    }
  },
  {
    type: 'loot',
    _id: exampleId('gs', 'i', 4),
    name: 'Signed Headshot',
    img: 'icons/svg/mystery-man.svg',
    system: {
      identifier: HEADSHOT_IDENTIFIER,
      description: '<p>An eight-by-ten of a presenter who has since left the program. The signature is stamped. The shop would like you to treat that as a detail.</p>',
      lootType: 'treasure',
      value: 250,
      minPrice: 200,
      quantity: 1
    }
  }
]);
