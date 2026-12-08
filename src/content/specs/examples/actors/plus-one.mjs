/**
 * src/content/specs/examples/actors/plus-one.mjs
 * Release set "Plus One", actors. The two pet templates the set's class names, built through the pet builder (`buildPetPayload`)
 * like the Create Pet modal's pets. Each carries the tag `id.pet.<identifier>` the class's starting-items entry resolves by.
 * `exampleId('po', 'a', 1..2)`: 1 the goose (Friendly, one natural attack), 2 the warthog (a mount: authored Move, Trample, a worn
 * saddle blanket). All text is original.
 */
import '../../../../data/pet-builder.mjs'; // registers the `pet` payload delegate (pure)
import { exampleId } from '../ids.mjs';
import { PLUS_ONE_PET, PLUS_ONE_MOUNT } from '../items/plus-one.mjs';

const id = (n) => exampleId('po', 'a', n);

export const SPECS = Object.freeze([
  {
    type: 'pet',
    _id: id(1),
    name: 'Plus-One Goose',
    img: 'icons/svg/pawprint.svg',
    size: 'small',
    creatureType: 'Beast',
    tags: [`id.pet.${PLUS_ONE_PET}`, 'creature.beast'],
    attitude: 'friendly',
    origin: 'dungeon',
    attacks: [{ name: 'Honk and Bite', stat: 'str', damageDice: '1d4', damageType: 'Piercing' }],
    notes: 'Listed on the guest sheet as "companion, avian." Has opinions about the buffet and expresses them at the buffet.'
  },
  {
    type: 'pet',
    _id: id(2),
    name: 'Plus-One Warthog',
    img: 'icons/svg/pawprint.svg',
    isMount: true,
    attitude: 'bonded',
    creatureType: 'Beast',
    origin: 'dungeon',
    move: 35,
    trample: true,
    gear: [{ name: 'Sponsored Saddle Blanket', slot: 'barding', drBonus: 2 }],
    tags: [`id.pet.${PLUS_ONE_MOUNT}`, 'creature.beast'],
    notes: 'Arrives at the same speed regardless of the invitation time. The blanket carries a sponsor logo that the warthog has never read.'
  }
]);
