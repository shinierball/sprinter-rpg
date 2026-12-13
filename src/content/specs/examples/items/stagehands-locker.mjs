/**
 * src/content/specs/examples/items/stagehands-locker.mjs
 * Unreleased set "Stagehand's Locker" (13.2): plain Gear, gear with no slot that is carried and never worn, and a blueprint
 * that makes one from Misc. Junk. `exampleId('lk', 'i', 1..4)`.
 *   1 Ten-Foot Stage Ladder            plain Gear, the output of 4
 *   2 Sixty Feet of Rigging Rope       plain Gear
 *   3 Gaffer Tape (Industrial Roll)    plain Gear
 *   4 Blueprint: Ten-Foot Stage Ladder an item blueprint: a Large plain item (Table 43: 64 junk, 25 hours)
 * Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';
import { exampleUuid } from '../refs.mjs';

const id = (n) => exampleId('lk', 'i', n);
const q = (all = [], any = [], none = []) => ({ all, any, none });

/** The Prop Shop table type, as the Crafting set's blueprints name it. */
const PROPS = 'crafting.table.props';
const LADDER_ID = id(1);

/** A plain Gear spec: no slot, not a weapon, carried. */
const plainGear = (n, name, identifier, img, description) => ({
  type: 'gear',
  _id: id(n),
  name,
  img,
  system: { identifier, slot: '', isWeapon: false, equipped: false, quantity: 1, description }
});

export const SPECS = Object.freeze([
  plainGear(1, 'Ten-Foot Stage Ladder', 'ten-foot-stage-ladder', 'icons/svg/ladder.svg',
    '<p>Ten feet of aluminium and one warning sticker, peeled. Nobody wears a ladder: it sits in your inventory until you spend a Retrieve action to get it out, or until it is on your Hotlist already. Swung in a hurry it is an improvised weapon, which the union would like you to know is not its intended use.</p>'),
  plainGear(2, 'Sixty Feet of Rigging Rope', 'sixty-feet-of-rigging-rope', 'icons/sundries/survival/rope-wrapped-brown.webp',
    '<p>Rated for one lighting truss or two contestants, whichever the producers decide is heavier. It is carried, not worn, and takes no slot.</p>'),
  plainGear(3, 'Gaffer Tape (Industrial Roll)', 'gaffer-tape-industrial-roll', 'icons/svg/item-bag.svg',
    '<p>Holds the set together, the cables down and the contestants quiet. The roll is never quite as thick as it was yesterday.</p>'),
  {
    type: 'loot',
    _id: id(4),
    name: 'Blueprint: Ten-Foot Stage Ladder',
    img: 'icons/svg/book.svg',
    system: {
      identifier: 'blueprint-ten-foot-stage-ladder',
      description: '<p>Assembly instructions in eleven languages, none of them the one you read. A Large plain item: 64 pieces of Misc. Junk and 25 hours at a Prop Shop table, at the Difficulty of any plain item on this floor.</p>',
      lootType: 'blueprint',
      quantity: 1,
      blueprint: {
        mode: 'item',
        output: { uuid: exampleUuid('examples-items', 'Item', LADDER_ID), identifier: 'ten-foot-stage-ladder', name: 'Ten-Foot Stage Ladder' },
        quantity: 1,
        // A size gives the plain item its hours (size squared), its junk (Table 43) and its Difficulty (10 + 2 x Floor).
        size: 'large',
        skills: q(['skillGroup.crafting']),
        tables: q([PROPS])
      }
    }
  }
]);
