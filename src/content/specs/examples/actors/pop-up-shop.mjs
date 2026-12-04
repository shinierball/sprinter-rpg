/**
 * src/content/specs/examples/actors/pop-up-shop.mjs
 * Release set "Pop-Up Shop": a crawler, the personal space whose back room is a shop, and a bounty hunter who browses.
 * `exampleId('pu', 'a', 1..3)`: 1 Dana Whitlock (the owner), 2 Whitlock's Back Room (a personal space with a Storefront
 * upgrade and two things for sale), 3 Vell, Bounty Hunter (Browsing), an NPC merchant the space's market lists. The space
 * embeds the set's three items with their own `_id`s (the Storefront's listings name them): the Unsigned Headshot is listed
 * at 55 and the Lucky Lanyard is listed with no price, so it sells at its worth. Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';
import { SPECS as POP_UP_ITEMS, COUNTER_ID, HEADSHOT_ID, LANYARD_ID } from '../items/pop-up-shop.mjs';

const OWNER = exampleId('pu', 'a', 1);
const SPACE = exampleId('pu', 'a', 2);
const VELL = exampleId('pu', 'a', 3);
const uuid = (id) => `Actor.${id}`;

/** The headshot's typed price, in gold. */
const HEADSHOT_PRICE = 55;
/** The browsing hunter's purse, and the rate at which it pays and asks. */
const VELL_PURSE = 300;

/** An embedded copy of a set item, keeping its `_id` (the Storefront's listings name it). */
function embedded(id) {
  const spec = POP_UP_ITEMS.find((s) => s._id === id);
  if (!spec) throw new Error(`pop-up shop example: no item ${id}`);
  return structuredClone(spec);
}

/** The Storefront the space holds: the set's counter with the two listings and the market written in. */
function counterWithListings() {
  const counter = embedded(COUNTER_ID);
  counter.system.storefront.listings = [
    { itemId: HEADSHOT_ID, price: HEADSHOT_PRICE },
    { itemId: LANYARD_ID, price: null }
  ];
  counter.system.storefront.visitorUuids = [uuid(VELL)];
  return counter;
}

/** A stock copy for the hunter's own shelf: the same spec, no `_id` (the pack gives it one). */
function stockCopy(id) {
  const { _id, ...rest } = embedded(id);
  return rest;
}

const stat = (value) => ({ value });

export const SPECS = Object.freeze([
  {
    type: 'crawler',
    _id: OWNER,
    name: 'Dana Whitlock',
    crawlerNumber: '#5301',
    species: 'crawler',
    floor: 'Floor 2',
    stats: { str: 3, dex: 4, con: 4, int: 5, cha: 5 },
    starterMode: 'weapon',
    description: 'A former sales rep who sees every door as a storefront with the wrong sign on it. Tags prices in grease pencil and refuses to say what anything cost her.',
    pastTrauma: 'Was told the floor was zoned for retail.',
    looseEnds: 'A loyalty card with one stamp left.',
    regrets: 'Offering a refund policy.'
  },
  {
    type: 'personal_space',
    _id: SPACE,
    name: 'Whitlock\'s Back Room',
    img: 'icons/svg/house.svg',
    owner: { crawlerUuid: uuid(OWNER), crawlerName: 'Dana Whitlock' },
    occupantUuids: [uuid(OWNER)],
    rank: 1,
    quests: [],
    outsideFeed: [],
    amenities: 'A counter that folds out of the wall, two shelves and a bell.',
    notes: 'The back of a room, rented to the viewing public. The Unsigned Headshot is priced at 55; the Lucky Lanyard has no price, so it sells at what it is worth, at the counter\'s sell rate.',
    items: [counterWithListings(), embedded(HEADSHOT_ID), embedded(LANYARD_ID)]
  },
  {
    type: 'npc',
    _id: VELL,
    name: 'Vell, Bounty Hunter (Browsing)',
    img: 'icons/svg/chest.svg',
    system: {
      abilities: { str: stat(7), dex: stat(6), con: stat(6), int: stat(5), cha: stat(4) },
      details: { level: 6, notes: 'Between warrants. Browses every shop on the floor, buys one thing, and leaves a review nobody asked for.' },
      currency: { gold: VELL_PURSE },
      merchant: { enabled: true, sellRate: 100, buyRate: 100, acceptsHaggling: false, tracksPurse: true, restock: VELL_PURSE }
    },
    items: [stockCopy(HEADSHOT_ID)]
  }
]);
