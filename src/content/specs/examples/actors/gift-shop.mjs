/**
 * src/content/specs/examples/actors/gift-shop.mjs
 * Release set "Gift Shop": two NPC merchants, `exampleId('gs', 'a', 1)` and `exampleId('gs', 'a', 2)`. The Studio Gift Shop
 * keeps the default rates, a purse and all four set items; the Late-Night Cart asks double (the traveling merchant's price,
 * core rulebook p. 331), pays half and does not haggle. Stock is embedded as copies of the set items made without their
 * `_id` (the pack gives each its own). Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';
import {
  SPECS as GIFT_SHOP_ITEMS, FOAM_FINGER_IDENTIFIER, BOTTLED_WATER_IDENTIFIER, SET_DEBRIS_IDENTIFIER, HEADSHOT_IDENTIFIER
} from '../items/gift-shop.mjs';

/** The Studio Gift Shop sells and buys at the item's gold value. */
const SHOP_RATE = 100;
/** The Late-Night Cart: the traveling merchant's double price (p. 331), and half value when it buys. */
const CART_SELL_RATE = 200;
const CART_BUY_RATE = 50;
/** Gold a point of Misc. Junk, and how many units make a bulk lot. */
const JUNK_PRICE = 2;
const BULK_FROM = 10;
/** The Studio Gift Shop keeps a purse: it starts with, and each 30-hour day refills to, a First Floor shop's suggested restock (1,000 x floor squared). */
const SHOP_PURSE = 1000;

/** An embedded copy of a set item: the same spec, no `_id`. */
function embedded(identifier) {
  const spec = GIFT_SHOP_ITEMS.find((s) => s.system?.identifier === identifier);
  if (!spec) throw new Error(`gift shop example: no item ${identifier}`);
  const { _id, ...rest } = structuredClone(spec);
  return rest;
}

const stat = (value) => ({ value });

export const SPECS = Object.freeze([
  {
    type: 'npc',
    _id: exampleId('gs', 'a', 1),
    name: 'Studio Gift Shop',
    img: 'icons/svg/chest.svg',
    system: {
      abilities: { str: stat(3), dex: stat(4), con: stat(5), int: stat(6), cha: stat(9) },
      details: { level: 1, notes: 'A counter, a register and a sign that says "Exit Through Here". Sells what the show sells, and buys back what it can resell.' },
      currency: { gold: SHOP_PURSE },
      merchant: { enabled: true, sellRate: SHOP_RATE, buyRate: SHOP_RATE, acceptsHaggling: true, junkPrice: JUNK_PRICE, bulkFrom: BULK_FROM, tracksPurse: true, restock: SHOP_PURSE }
    },
    items: [embedded(FOAM_FINGER_IDENTIFIER), embedded(BOTTLED_WATER_IDENTIFIER), embedded(SET_DEBRIS_IDENTIFIER), embedded(HEADSHOT_IDENTIFIER)]
  },
  {
    type: 'npc',
    _id: exampleId('gs', 'a', 2),
    name: 'Late-Night Cart',
    img: 'icons/svg/chest.svg',
    system: {
      abilities: { str: stat(4), dex: stat(5), con: stat(5), int: stat(5), cha: stat(7) },
      details: { level: 1, notes: 'Rolls in after the cameras stop. Prices are posted, final, and double. Does not discuss them.' },
      merchant: { enabled: true, sellRate: CART_SELL_RATE, buyRate: CART_BUY_RATE, acceptsHaggling: false, junkPrice: JUNK_PRICE, bulkFrom: BULK_FROM }
    },
    items: [embedded(BOTTLED_WATER_IDENTIFIER)]
  }
]);
