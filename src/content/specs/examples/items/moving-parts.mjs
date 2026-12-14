/**
 * src/content/specs/examples/items/moving-parts.mjs
 * Unreleased set "Moving Parts" (10.81): two plain items made from Misc. Junk by blueprints that name no Skill, so the
 * plain craft step rolls the book's default (core p. 222). `exampleId('mp', 'i', 1..4)`.
 *   1 Wind-Up Spotlight                plain Gear tagged `crafting.moving_parts`: its blueprint rolls Engineering
 *   2 Blueprint: Wind-Up Spotlight     an item blueprint with a size and no Skills
 *   3 Cardboard Prop Crate             plain Gear with no moving parts: its blueprint rolls Fabricate
 *   4 Blueprint: Cardboard Prop Crate  an item blueprint with a size and no Skills
 * Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';
import { exampleUuid } from '../refs.mjs';
import { MOVING_PARTS_TAG } from '../../../../data/tag-vocabulary.mjs';

const id = (n) => exampleId('mp', 'i', n);

/** A plain Gear spec: no slot, not a weapon, carried. */
const plainGear = (n, name, identifier, img, description, tags = []) => ({
  type: 'gear',
  _id: id(n),
  name,
  img,
  system: { identifier, slot: '', isWeapon: false, equipped: false, quantity: 1, description, tags }
});

const blueprint = (n, name, identifier, description, output, size) => ({
  type: 'loot',
  _id: id(n),
  name,
  img: 'icons/svg/book.svg',
  system: {
    identifier,
    description,
    lootType: 'blueprint',
    quantity: 1,
    // A size gives the plain item its hours, its junk and its Difficulty; no Skills are named, so the book's default rolls
    blueprint: { mode: 'item', output, quantity: 1, size }
  }
});

export const SPECS = Object.freeze([
  plainGear(1, 'Wind-Up Spotlight', 'wind-up-spotlight', 'icons/svg/light.svg',
    '<p>A spring, a ratchet and a lamp that swings toward whoever is losing. It has moving parts, so it is built with Engineering, and it is carried, not worn.</p>',
    [MOVING_PARTS_TAG]),
  blueprint(2, 'Blueprint: Wind-Up Spotlight', 'blueprint-wind-up-spotlight',
    '<p>Eleven pages of springs and one of apology. It names no Skill: a plain item with moving parts is made with Engineering.</p>',
    { uuid: exampleUuid('examples-items', 'Item', id(1)), identifier: 'wind-up-spotlight', name: 'Wind-Up Spotlight' }, 'medium'),
  plainGear(3, 'Cardboard Prop Crate', 'cardboard-prop-crate', 'icons/svg/item-bag.svg',
    '<p>A crate with nothing inside it that moves. Fabricate makes it, and the audience applauds the box.</p>'),
  blueprint(4, 'Blueprint: Cardboard Prop Crate', 'blueprint-cardboard-prop-crate',
    '<p>Fold along the dotted line, then along the other dotted line. It names no Skill: a plain item with no moving parts is made with Fabricate.</p>',
    { uuid: exampleUuid('examples-items', 'Item', id(3)), identifier: 'cardboard-prop-crate', name: 'Cardboard Prop Crate' }, 'small')
]);
