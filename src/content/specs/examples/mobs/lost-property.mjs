/**
 * src/content/specs/examples/mobs/lost-property.mjs
 * Unreleased set "Lost Property": two mobs whose `loot[]` shows containers holding things.
 *   `exampleId('lo', 'a', 1)` Carousel Warden: a chest that holds a sack and a claim stub, the sack holds a glove, and a
 *     hat box sits loose beside the chest. The nesting is chest > sack > glove.
 *   `exampleId('lo', 'a', 2)` Apothecary Cart Attendant: an alchemy starter chest stocked with five different
 *     ingredients (a held item stays a real item of the same actor, so a stocked chest lives on an actor).
 * `containedIn` names the `_id` of a container in the same `loot[]`, so each loot row carries an explicit `_id`
 * (`exampleId('lo', 'i', 2..12)`): the ids stay stable across releases (CLAUDE.md, pack content). Original text,
 * written for this system.
 */
import '../../../../data/builders/mob-payload.mjs'; // registers the `mob` payload delegate (pure)
import { exampleId } from '../ids.mjs';

/** The loot ids, by role, so a `containedIn` reads as the thing it names. */
const IDS = Object.freeze({
  chest: exampleId('lo', 'i', 2),
  sack: exampleId('lo', 'i', 3),
  glove: exampleId('lo', 'i', 4),
  stub: exampleId('lo', 'i', 5),
  hatBox: exampleId('lo', 'i', 6),
  starterChest: exampleId('lo', 'i', 7),
  ingredients: Object.freeze([8, 9, 10, 11, 12].map((n) => exampleId('lo', 'i', n)))
});

export const SPECS = Object.freeze([
  {
    type: 'mob',
    _id: exampleId('lo', 'a', 1),
    name: 'Carousel Warden',
    img: 'icons/svg/skull.svg',
    level: 3,
    designFloor: 2,
    size: 'medium',
    creatureType: 'Construct',
    tags: [],
    abilities: { str: 5, dex: 3, con: 5, int: 2, cha: 2 },
    description: 'Rides the baggage carousel in the arrivals set and will not let anything on it be collected. It keeps the best of the unclaimed luggage in a chest and polishes the chest between segments.',
    aiDescription: 'Please do not touch the luggage. The luggage is not yours. The luggage has never been yours. The Warden will now polish it.',
    attacks: [
      {
        name: 'Conveyor Shove',
        toHitStat: 'str',
        damageStat: 'str',
        dice: 1, die: 'd8',
        damageType: 'Bludgeoning',
        effects: 'You will be returned to the start of the belt.'
      }
    ],
    loot: [
      { _id: IDS.chest, name: 'Unclaimed Baggage Chest', quantity: 1, lootType: 'treasure', tags: ['container.chest'], description: 'A steamer chest with forty years of stickers and no owner.' },
      { _id: IDS.sack, name: 'Lost Property Sack', quantity: 1, lootType: 'treasure', tags: ['container.sack'], containedIn: IDS.chest, description: 'A drawstring sack tagged "HOLD FOR COLLECTION". Nobody has collected it.' },
      { _id: IDS.glove, name: 'Single Left Glove', quantity: 1, lootType: 'treasure', containedIn: IDS.sack, value: 2, description: 'Its right-hand partner is somewhere on another floor.' },
      { _id: IDS.stub, name: 'Claim Ticket Stub', quantity: 1, lootType: 'treasure', containedIn: IDS.chest, value: 1, description: 'Half of a ticket. The Warden holds the other half and will not say which half is yours.' },
      { _id: IDS.hatBox, name: 'Hat Box, Unlabelled', quantity: 1, lootType: 'treasure', tags: ['container.box'], description: 'A round cardboard box that rattles. The Warden carries it loose.' }
    ]
  },
  {
    type: 'mob',
    _id: exampleId('lo', 'a', 2),
    name: 'Apothecary Cart Attendant',
    img: 'icons/svg/skull.svg',
    level: 2,
    designFloor: 2,
    size: 'medium',
    creatureType: 'Humanoid',
    tags: [],
    abilities: { str: 3, dex: 4, con: 4, int: 5, cha: 4 },
    description: 'Pushes a squeaking cart through the concourse selling nothing. The cart carries one chest, and the chest is the only well-organised thing on the floor.',
    aiDescription: 'Welcome to the apothecary cart! Everything is sold out except the starter chest, which is not for sale and is also the only thing we have.',
    attacks: [
      {
        name: 'Cart Ram',
        toHitStat: 'str',
        damageStat: 'str',
        dice: 1, die: 'd6',
        damageType: 'Bludgeoning',
        effects: 'The squeak is free of charge.'
      }
    ],
    loot: [
      { _id: IDS.starterChest, name: 'Alchemy Starter Chest', quantity: 1, lootType: 'treasure', tags: ['container.chest'], value: 40, description: 'A lacquered chest with a brass latch and five labelled compartments, each holding something different.' },
      { _id: IDS.ingredients[0], name: 'Dried Greasepaint Flakes', quantity: 4, lootType: 'treasure', tags: ['material.crafting'], containedIn: IDS.starterChest, value: 3, description: 'Scraped from the inside of a dressing-room mirror.' },
      { _id: IDS.ingredients[1], name: 'Bottled Stage Fog', quantity: 2, lootType: 'treasure', tags: ['material.crafting'], containedIn: IDS.starterChest, value: 5, description: 'Smells of hot lights and a long wait.' },
      { _id: IDS.ingredients[2], name: 'Powdered Marking Chalk', quantity: 6, lootType: 'treasure', tags: ['material.crafting'], containedIn: IDS.starterChest, value: 2, description: 'It was used to mark the spot. The spot has been moved.' },
      { _id: IDS.ingredients[3], name: 'Sprig of Plastic Laurel', quantity: 3, lootType: 'treasure', tags: ['material.crafting'], containedIn: IDS.starterChest, value: 4, description: 'A winner\'s wreath, harvested from the winner.' },
      { _id: IDS.ingredients[4], name: 'Vial of Applause Sap', quantity: 1, lootType: 'treasure', tags: ['material.crafting'], containedIn: IDS.starterChest, value: 8, description: 'Tapped from a seat cushion in the front row.' }
    ]
  }
]);
