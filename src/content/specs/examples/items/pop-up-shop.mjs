/**
 * src/content/specs/examples/items/pop-up-shop.mjs
 * Release set "Pop-Up Shop": a contestant rents the back of their room to the viewing public (a house rule, not from the
 * books). `exampleId('pu', 'i', 1..3)`:
 *   1  Fold-Out Sales Counter: a Storefront space upgrade that sells at 110%, buys at 60% and accepts haggling
 *   2  Unsigned Headshot: loot priced by hand at 40; the shop lists it at 55
 *   3  Lucky Lanyard: gear with one Stat grant and no price set, so it is worth what its effects are worth
 * The space that holds all three, its owner and a visitor are in `../actors/pop-up-shop.mjs`. Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';

export const COUNTER_ID = exampleId('pu', 'i', 1);
export const HEADSHOT_ID = exampleId('pu', 'i', 2);
export const LANYARD_ID = exampleId('pu', 'i', 3);

export const SPECS = Object.freeze([
  {
    type: 'space_upgrade',
    _id: COUNTER_ID,
    name: 'Fold-Out Sales Counter',
    img: 'icons/svg/upgrade.svg',
    system: {
      identifier: 'fold-out-sales-counter',
      description: '<p>House rule. A counter that folds out of the wall, with a bell for customers and a second bell, wired separately, for the producers. Mark stash items for sale on the Shop tab and other crawlers can buy them while you are away. It sells at 110% of an item\'s worth, buys at 60% and takes a haggle.</p>',
      tags: ['upgrade.trade'],
      tier: 1,
      cost: 10000,
      purchased: true,
      storefront: { enabled: true, sellRate: 110, buys: true, buyRate: 60, acceptsHaggling: true }
    }
  },
  {
    type: 'loot',
    _id: HEADSHOT_ID,
    name: 'Unsigned Headshot',
    img: 'icons/svg/mystery-man.svg',
    system: {
      identifier: 'unsigned-headshot',
      description: '<p>An eight-by-ten of a contestant with excellent teeth. The signature is coming in a later episode. The price was set by hand, at 40.</p>',
      lootType: 'treasure',
      value: 40,
      valueSet: true,
      quantity: 1
    }
  },
  {
    type: 'gear',
    _id: LANYARD_ID,
    name: 'Lucky Lanyard',
    img: 'icons/svg/aura.svg',
    system: {
      identifier: 'lucky-lanyard',
      slot: 'accessory',
      description: '<p>Worn by someone who was waved through every door on the lot. Wearing it adds +1 Charisma. Nobody typed in a price: the shop asks what its effect is worth.</p>',
      grants: [{ kind: 'stat', stat: 'cha', value: 1, label: 'Waved through' }]
    }
  }
]);
