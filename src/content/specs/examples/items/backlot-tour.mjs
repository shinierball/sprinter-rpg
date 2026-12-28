/**
 * src/content/specs/examples/items/backlot-tour.mjs
 * Unreleased set "The Backlot Tour", the boxes and the key Prop Storage places. `exampleId('bt', 'i', 1..4)`:
 * 1 Prop Crate (loot type `box`: gold and the key to the strongbox, in plain sight); 2 Strongbox Key (`item.key`, its identifier is the
 * strongbox's lock key id); 3 Strongbox (a box the scene places locked, in plain sight); 4 Closet Stash (a box tagged hidden, so its cache is
 * for the Game Master's eyes until found). All text is original.
 */
import { SYSTEM_ID } from '../../../../constants.mjs';
import { exampleId } from '../ids.mjs';

const id = (n) => exampleId('bt', 'i', n);
const itemUuid = (n) => `Compendium.${SYSTEM_ID}.examples-items.Item.${id(n)}`;

export const STRONGBOX_KEY_IDENTIFIER = 'strongbox-key';

export const SPECS = Object.freeze([
  {
    type: 'loot',
    _id: id(1),
    name: 'Prop Crate',
    img: 'icons/containers/boxes/crate-wooden-brown.webp',
    system: {
      identifier: 'prop-crate',
      description: '<p>A crate stamped PROPS, nailed shut and then un-nailed by someone in a hurry. The strongbox key is in the straw, where the last person to need it left it.</p>',
      lootType: 'box',
      quantity: 1,
      box: {
        tier: 'bronze',
        contents: [
          { kind: 'item', uuid: itemUuid(2), identifier: STRONGBOX_KEY_IDENTIFIER, itemType: 'loot', name: 'Strongbox Key', quantity: 1 },
          { kind: 'gold', formula: '1d6' }
        ],
        whenEmpty: ''
      }
    }
  },
  {
    type: 'loot',
    _id: id(2),
    name: 'Strongbox Key',
    img: 'icons/sundries/misc/key-steel.webp',
    system: {
      identifier: STRONGBOX_KEY_IDENTIFIER,
      description: '<p>A small steel key on a loop of gaffer tape. It fits the strongbox in Prop Storage, and the tape says so in marker.</p>',
      lootType: 'treasure',
      quantity: 1,
      value: 0,
      valueSet: true,
      tags: ['item.key']
    }
  },
  {
    type: 'loot',
    _id: id(3),
    name: 'Strongbox',
    img: 'icons/containers/chest/chest-reinforced-steel-red.webp',
    system: {
      identifier: 'strongbox',
      description: '<p>A steel box bolted to the floor, which is a strong opinion about a box. Whoever has the key, or the patience, gets what is inside.</p>',
      lootType: 'box',
      quantity: 1,
      box: {
        tier: 'bronze',
        contents: [{ kind: 'gold', formula: '3d6' }, { kind: 'magicItem', tier: 'bronze' }],
        whenEmpty: ''
      }
    }
  },
  {
    type: 'loot',
    _id: id(4),
    name: 'Closet Stash',
    img: 'icons/containers/bags/sack-simple-leather-brown.webp',
    system: {
      identifier: 'closet-stash',
      description: '<p>A sack tucked behind a rack of costumes that have not been worn since the pilot. The crew hid it from the crew.</p>',
      lootType: 'box',
      quantity: 1,
      tags: ['trap.concealment.hidden'],
      box: {
        tier: 'bronze',
        contents: [{ kind: 'gold', formula: '2d6' }],
        whenEmpty: ''
      }
    }
  }
]);
