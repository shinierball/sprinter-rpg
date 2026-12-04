/**
 * Merchant rules (core book pp. 99, 195; Toolkit p. 91). Pure: no document is imported here, so the NPC model can import it.
 */
import { firstScalar } from '../../utils/first-scalar.mjs';
import { sameParty } from '../../utils/combat/party.mjs';
import { endedDays } from '../../utils/time/timing.mjs';

/** Gold a point a merchant pays or asks for Misc. Junk (core p. 99). */
export const DEFAULT_JUNK_PRICE = 2;

/** Percent of an item's gold value a merchant asks and pays when the GM has set nothing (one gold value per item, core p. 189). */
const DEFAULT_RATE = 100;

/** Gold a point Misc. Junk sells for to any merchant, not negotiable (core p. 99). */
export const JUNK_SALE_GOLD = 1;

/** Minutes one haggle takes (core p. 195: "You spend 5 minutes haggling"). */
export const HAGGLE_MINUTES = 5;

/** The skill a haggle is rolled with, found by its identity tag. */
export const NEGOTIATION_QUERY = Object.freeze({ any: ['id.skill.negotiation'] });

/**
 * What each trade perk of the core book's merchant class takes in whole percent (core p. 145), and so what the class builder's
 * "Merchant Discount / Interest Bonus" benefit writes for the kind picked (1 Build Point each, p. 159).
 */
export const TRADE_PERK_PERCENT = Object.freeze({ discount: 25, saleBonus: 15, interest: 10 });

/** Percent a successful haggle moves the price (core p. 195). */
const HAGGLE_BASE_PERCENT = 10;

/** Further percent from Rank 10 ("an additional 10%") and Rank 15 ("an additional 15%") (core p. 195). */
const HAGGLE_RANK_STEPS = Object.freeze([{ rank: 10, percent: 10 }, { rank: 15, percent: 15 }]);

/** From this Rank, party members can buy or sell at the haggler's price (core p. 195). */
const HAGGLE_PARTY_RANK = 5;

/** The restock a merchant's input suggests is this many gold times the floor squared (Question 2951: 1,000 on the First Floor, 4,000 on the Second). */
export const RESTOCK_SUGGESTION_GOLD = 1000;

/** The sides a haggle can move: the haggler names one when rolling (Question 2952 c). */
export const HAGGLE_SIDES = Object.freeze(['buy', 'sell']);

/** A price never goes below nothing: a discount stops at the whole price. */
export const PERCENT_MAX = 100;

const whole = (raw, fallback) => {
  const n = Number(firstScalar(raw, fallback));
  return Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : fallback;
};

const flag = (raw, fallback) => {
  const v = firstScalar(raw, fallback);
  if (v === 'false') return false;
  return typeof v === 'boolean' ? v : Boolean(v);
};

/**
 * The sanitised merchant settings of an actor, or null when it is not an enabled NPC.
 * @param {{ type?: string, system?: { merchant?: object } }|null|undefined} actor
 * @returns {{ sellRate: number, buyRate: number, acceptsHaggling: boolean, junkPrice: number, bulkFrom: number, endlessStock: boolean, tracksPurse: boolean, restock: number, restockedAt: number, haggles: Array<{ actorUuid: string, percent: number, rank: number, messageId: string, cardTime: number, side?: 'buy'|'sell', usedBy?: string[] }> }|null}
 */
export function merchantConfig(actor) {
  if (actor?.type !== 'npc') return null;
  const m = actor.system?.merchant;
  if (!m || flag(m.enabled, false) !== true) return null;
  return {
    sellRate: whole(m.sellRate, DEFAULT_RATE),
    buyRate: whole(m.buyRate, DEFAULT_RATE),
    acceptsHaggling: flag(m.acceptsHaggling, true),
    junkPrice: whole(m.junkPrice, DEFAULT_JUNK_PRICE),
    bulkFrom: whole(m.bulkFrom, 0),
    endlessStock: flag(m.endlessStock, false),
    tracksPurse: flag(m.tracksPurse, false),
    restock: whole(m.restock, 0),
    restockedAt: whole(m.restockedAt, 0),
    haggles: cleanHaggles(m.haggles)
  };
}

const text = (raw) => {
  const v = firstScalar(raw, '');
  return typeof v === 'string' ? v : '';
};

/** A listing's typed price: a whole number of at least 0, else null (the automatic ask). */
const listingPrice = (raw) => {
  const v = firstScalar(raw, null);
  const n = v === null || v === '' ? NaN : Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : null;
};

/**
 * The sanitised storefront block of a space upgrade's `system` (a house rule), or null when it is not enabled. The shape is
 * `merchantConfig`'s, so the quote and the haggle run on it unchanged; the purse is the owner's gold and never refills.
 * @param {{ storefront?: object }|null|undefined} system an upgrade's `system`
 * @returns {null|{ sellRate: number, buyRate: number, acceptsHaggling: boolean, junkPrice: number, bulkFrom: number, endlessStock: boolean, tracksPurse: boolean, restock: number, restockedAt: number, haggles: Array<object>, buys: boolean, listings: Array<{ itemId: string, price: number|null }>, visitorUuids: string[] }}
 */
export function storefrontConfig(system) {
  const s = system?.storefront;
  if (!s || flag(s.enabled, false) !== true) return null;
  const listings = [];
  for (const row of Array.isArray(s.listings) ? s.listings : []) {
    const itemId = text(row?.itemId);
    if (itemId !== '' && !listings.some((l) => l.itemId === itemId)) listings.push({ itemId, price: listingPrice(row?.price) });
  }
  return {
    sellRate: whole(s.sellRate, DEFAULT_RATE),
    buyRate: whole(s.buyRate, DEFAULT_RATE),
    acceptsHaggling: flag(s.acceptsHaggling, true),
    junkPrice: DEFAULT_JUNK_PRICE,
    bulkFrom: 0,
    endlessStock: false,
    tracksPurse: true,
    restock: 0,
    restockedAt: 0,
    haggles: cleanHaggles(s.haggles),
    buys: flag(s.buys, false),
    listings,
    visitorUuids: [...new Set((Array.isArray(s.visitorUuids) ? s.visitorUuids : []).map(text).filter((u) => u !== ''))]
  };
}

/**
 * A storefront's stock: the entries whose item is listed, in listing order, each given `ask` when its listing has a price.
 * A listing whose item is not among the entries yields nothing.
 * @param {Array<{ id: string }>} entries `tradeEntry(...)` of every stock item in the stash
 * @param {Array<{ itemId: string, price: number|null }>} listings `storefrontConfig(...).listings`
 */
export function listedEntries(entries, listings) {
  const byId = new Map((Array.isArray(entries) ? entries : []).map((e) => [e.id, e]));
  const out = [];
  for (const { itemId, price } of Array.isArray(listings) ? listings : []) {
    const entry = byId.get(itemId);
    if (entry) out.push(price === null || price === undefined ? entry : { ...entry, ask: price });
  }
  return out;
}

/** The listings whose item is still in `itemIds`; the list as given when nothing goes. */
export function prunedListings(listings, itemIds) {
  const list = Array.isArray(listings) ? listings : [];
  const held = new Set(itemIds);
  const kept = list.filter((l) => held.has(l.itemId));
  return kept.length === list.length ? list : kept;
}

/**
 * The listings after one change to one item: `{ listed: true }` adds it unpriced, `{ listed: false }` removes it, `{ price }`
 * sets the typed price of a listed item (null or '' clears it to the automatic ask). The list is returned as given when nothing changes.
 * @param {Array<{ itemId: string, price: number|null }>} listings
 * @param {string} itemId
 * @param {{ listed?: boolean, price?: number|null|'' }} change
 */
export function withListing(listings, itemId, change) {
  const list = Array.isArray(listings) ? listings : [];
  const held = list.find((l) => l.itemId === itemId);
  if (change?.listed === false) return held ? list.filter((l) => l !== held) : list;
  if (change?.listed === true && !held) return [...list, { itemId, price: null }];
  if (!held || !('price' in (change ?? {}))) return list;
  const price = listingPrice(change.price);
  return price === held.price ? list : list.map((l) => (l === held ? { ...l, price } : l));
}

/**
 * The stored haggles with every entry's keys read by name; an entry naming no crawler is dropped. `side` and `usedBy` (the
 * crawlers whose one deal the haggle has already covered) appear only when set, so an entry from before them reads as it did.
 */
function cleanHaggles(raw) {
  return (Array.isArray(raw) ? raw : []).map((h) => {
    const side = text(h?.side);
    const usedBy = (Array.isArray(h?.usedBy) ? h.usedBy : []).map(text).filter((u) => u !== '');
    return {
      actorUuid: text(h?.actorUuid), percent: whole(h?.percent, 0), rank: whole(h?.rank, 0),
      messageId: text(h?.messageId), cardTime: whole(h?.cardTime, 0),
      ...(HAGGLE_SIDES.includes(side) ? { side } : {}),
      ...(usedBy.length ? { usedBy } : {})
    };
  }).filter((h) => h.actorUuid !== '');
}

/**
 * The percent a haggle moves the price: nothing on a failure, else the base 10 plus each Rank step reached
 * (core p. 195). The degree of success does not change it.
 * @param {{ rank: number, success: boolean }} args
 */
export function hagglePercent({ rank, success }) {
  if (success !== true) return 0;
  const held = whole(rank, 0);
  return HAGGLE_RANK_STEPS.reduce((sum, step) => (held >= step.rank ? sum + step.percent : sum), HAGGLE_BASE_PERCENT);
}

/** Whether a haggler's party members can trade at the haggler's price: from Rank 5 (core p. 195). */
export function haggleSharesWithParty(rank) {
  return whole(rank, 0) >= HAGGLE_PARTY_RANK;
}

/**
 * The haggle a trader gets: the best of their own entry and, from a party member whose Rank shares it, theirs.
 * @param {Array<{ actorUuid: string, percent: number, rank: number }>} haggles `merchantConfig(...).haggles`
 * @param {{ uuid?: string }} trader the crawler trading
 * @param {(uuid: string) => object|null} resolve the actor a haggle entry names, for the party test
 * @returns {{ percent: number, byUuid: string, viaParty: boolean, side?: 'buy'|'sell' }} `side` is the one side the haggle moves; absent moves both (a haggle from before sides)
 */
export function haggleFor(haggles, trader, resolve) {
  let best = { percent: 0, byUuid: '', viaParty: false };
  for (const h of Array.isArray(haggles) ? haggles : []) {
    if (trader?.uuid && h.usedBy?.includes(trader.uuid)) continue; // one deal each (Question 2958 a)
    const own = h.actorUuid === trader?.uuid;
    if (!own) {
      if (!haggleSharesWithParty(h.rank)) continue;
      const member = resolve?.(h.actorUuid);
      if (!member || !sameParty(member, trader)) continue;
    }
    if (h.percent > best.percent || (own && h.percent === best.percent && best.viaParty)) best = { percent: h.percent, byUuid: h.actorUuid, viaParty: !own, ...(h.side ? { side: h.side } : {}) };
  }
  return best;
}

/**
 * The haggles after a settled card: the haggler's entry is added, or replaced when the card is the same one (a reroll or a
 * degree shift) or a later one; an older card settled again changes nothing. The list is returned as given when nothing changes.
 * @param {Array<object>} haggles
 * @param {{ actorUuid: string, percent: number, rank: number, messageId: string, cardTime: number }} entry
 */
export function withHaggle(haggles, entry) {
  const list = Array.isArray(haggles) ? haggles : [];
  const held = list.find((h) => h.actorUuid === entry.actorUuid);
  if (!held) return [...list, entry];
  if (held.messageId !== entry.messageId && entry.cardTime <= held.cardTime) return list;
  return list.map((h) => (h === held ? entry : h));
}

/**
 * The haggles after the trader's deal, when a haggle covers one deal (Question 2958 a): the trader's own entry goes, unless
 * their Rank shares it with the party, in which case it stays and names the trader as having had theirs; a party member's
 * entry stays and names them. Returns the list as given when the deal used no haggle.
 * @param {Array<object>} haggles `merchantConfig(...).haggles`
 * @param {{ byUuid: string }} used `haggleFor`'s result for this trader
 * @param {string} traderUuid
 */
export function haggleAfterDeal(haggles, used, traderUuid) {
  const list = Array.isArray(haggles) ? haggles : [];
  const held = list.find((h) => h.actorUuid === used?.byUuid);
  if (!held || !traderUuid) return list;
  if (held.actorUuid === traderUuid && !haggleSharesWithParty(held.rank)) return list.filter((h) => h !== held);
  return list.map((h) => (h === held ? { ...h, usedBy: [...new Set([...(h.usedBy ?? []), traderUuid])] } : h));
}

const asNumber = (raw) => {
  const n = Number(firstScalar(raw, 0));
  return Number.isFinite(n) ? n : 0;
};

/** An item's gold value at a percent rate, rounded down (core p. 56). */
const percentOf = (value, rate) => Math.floor((asNumber(value) * Math.max(0, asNumber(rate))) / 100);

/**
 * What a merchant asks for one unit of its item. An entry that carries `ask` (a storefront listing's typed price) is asked
 * at exactly that, whatever its worth or the rate. A junk item costs the merchant's junk price, whatever its value (core p. 99).
 * @param {{ value?: number, junk?: boolean, ask?: number }} item a trade entry (`tradeEntry`, `listedEntries`)
 * @param {{ sellRate: number, junkPrice: number }} cfg
 */
export function askingPrice(item, cfg) {
  const ask = item?.ask;
  if (typeof ask === 'number' && Number.isFinite(ask) && ask >= 0) return Math.trunc(ask);
  return item?.junk ? cfg.junkPrice : percentOf(item?.value, cfg.sellRate);
}

/**
 * What a merchant pays for one unit of a crawler's item: its gold value at the merchant's buy rate.
 * @param {{ value?: number }} item a trade entry
 * @param {{ buyRate: number }} cfg
 */
export function offerPrice(item, cfg) {
  return percentOf(item?.value, cfg.buyRate);
}

/** What the trader holds after a deal whose net cost was `net`: a shortfall takes the whole purse, a gain adds to it. */
export function goldAfterTrade(held, net) {
  const gold = asNumber(held);
  const cost = asNumber(net);
  return cost > 0 ? Math.max(0, gold - cost) : gold - cost;
}

/**
 * What a merchant that tracks its purse can pay now (Question 2951): its gold, refilled up to its restock when a 30-hour day
 * has ended since its last trade. Read, not swept: nothing writes it at the day boundary. A merchant that never traded
 * (`restockedAt` 0) reads as refilled. The refill never lowers the purse.
 * @param {{ tracksPurse: boolean, restock: number, restockedAt: number }} cfg
 * @param {number} gold the merchant's own `system.currency.gold`
 * @param {number} now world time, seconds
 */
export function merchantPurse(cfg, gold, now) {
  const held = Math.max(0, asNumber(gold));
  if (!cfg?.tracksPurse) return held;
  const refilled = cfg.restockedAt === 0 || endedDays(asNumber(now), asNumber(cfg.restockedAt)).length > 0;
  return refilled ? Math.max(held, cfg.restock) : held;
}

/** What a merchant that tracks its purse holds after a deal whose net cost to the trader was `net`: it pays out no more than it has, and keeps what it is paid. */
export function merchantGoldAfterTrade(held, net) {
  const gold = Math.max(0, asNumber(held));
  const cost = asNumber(net);
  return cost < 0 ? Math.max(0, gold + cost) : gold + cost;
}

const percentWhole = (raw) => Math.max(0, Math.trunc(asNumber(raw)));
const dealPriceOf = (dealPrices, key) => {
  const raw = dealPrices?.[key];
  if (raw === undefined || raw === null || raw === '') return null;
  const n = Number(firstScalar(raw, NaN));
  return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : null;
};

const emptyLine = (line, key) => ({ key, side: line.side, itemId: line.itemId ?? null, qty: 0, unit: 0, base: 0, total: 0, haggled: false, floorHit: false, problems: [] });

function quoteBuyLine(line, key, { cfg, stock, buyPercent, discount, markup, dealPrices }) {
  const out = emptyLine(line, key);
  const entry = stock.find((e) => e.id === line.itemId);
  const qty = Math.trunc(asNumber(line.qty));
  if (!entry || qty < 1) return { ...out, problems: ['invalid'] };
  out.qty = qty;
  out.unit = askingPrice(entry, cfg);
  out.base = out.unit * qty;
  const minTotal = Math.max(0, Math.trunc(asNumber(entry.minPrice))) * qty;
  if (qty > asNumber(entry.quantity) && !cfg.endlessStock) out.problems.push('stock');
  const deal = dealPriceOf(dealPrices, key);
  if (deal !== null) {
    out.total = deal;
    if (deal < minTotal) out.problems.push('floor');
  } else {
    const pct = (entry.junk && !(cfg.bulkFrom > 0 && qty >= cfg.bulkFrom) ? 0 : Math.min(PERCENT_MAX, buyPercent + discount)) - markup;
    const cut = Math.floor((out.base * (PERCENT_MAX - pct)) / 100);
    out.total = Math.max(cut, Math.min(out.base, minTotal));
    out.floorHit = out.total > cut;
  }
  out.haggled = out.total !== out.base;
  return out;
}

function quoteSellLine(line, key, { cfg, wares, sellPercent, saleBonus, dealPrices }) {
  const out = emptyLine(line, key);
  const entry = wares.find((e) => e.id === line.itemId);
  const qty = Math.trunc(asNumber(line.qty));
  if (!entry || qty < 1 || qty > asNumber(entry.quantity)) return { ...out, problems: ['invalid'] };
  out.qty = qty;
  out.unit = offerPrice(entry, cfg);
  out.base = out.unit * qty;
  const deal = dealPriceOf(dealPrices, key);
  out.total = deal ?? Math.floor((out.base * (PERCENT_MAX + sellPercent + saleBonus)) / 100);
  out.haggled = out.total !== out.base;
  return out;
}

function quoteJunkLine(line, key, { junkHeld, dealPrices }) {
  const out = emptyLine({ ...line, side: 'junk' }, key);
  const qty = Math.trunc(asNumber(line.qty));
  if (qty < 1 || qty > junkHeld) return { ...out, problems: ['invalid'] };
  out.qty = qty;
  out.unit = JUNK_SALE_GOLD;
  out.base = qty * JUNK_SALE_GOLD;
  const deal = dealPriceOf(dealPrices, key);
  out.total = deal ?? out.base;
  out.haggled = out.total !== out.base;
  if (deal !== null && deal !== out.base) out.problems.push('junkPrice');
  return out;
}

/**
 * Price one deal: what the trader pays and is paid, and what in it breaks a rule. Pure; the entries are plain data
 * (`tradeEntry`). Each percentage applies to a line's total and rounds down once (core p. 56); the haggle and the GM's
 * discount or sale bonus add. Problem codes: `gold`, `purse`, `stock`, `floor`, `junkPrice` (a Rule Break the trader may confirm)
 * and `invalid` (a line the window never builds: never confirmable).
 * @param {object} args
 * @param {{ sellRate: number, buyRate: number, junkPrice: number, bulkFrom: number, endlessStock: boolean }} args.cfg
 * @param {{ gold: number }} args.trader the trader's purse
 * @param {Array<object>} args.stock the merchant's stock entries
 * @param {Array<object>} args.wares the trader's sellable entries
 * @param {number} [args.junkHeld] the trader's Misc. Junk points
 * @param {Array<{ side: 'buy'|'sell'|'junk', itemId?: string, qty: number }>} args.lines
 * @param {number} [args.percent] the haggle percentage
 * @param {number} [args.discount] the GM's discount on every buy line
 * @param {number} [args.saleBonus] the GM's bonus on every sell line
 * @param {number} [args.markup] a storefront owner's own sale bonus: percent points added to what every buy line costs, stacking with the discount and the haggle as one signed sum
 * @param {Object<string, number>} [args.dealPrices] a GM's total for a line, by line key
 * @param {''|'buy'|'sell'} [args.haggleSide] the one side the haggle moves; '' moves both
 * @param {number|null} [args.merchantGold] what a purse-tracking merchant can pay now (`merchantPurse`); null when it does not track one
 * @returns {{ lines: Array<object>, buyTotal: number, sellTotal: number, net: number, problems: string[], merchantGold: number|null }}
 */
export function quoteTrade({ cfg, trader, stock = [], wares = [], junkHeld = 0, lines = [], percent = 0, discount = 0, saleBonus = 0, markup = 0, dealPrices = {}, haggleSide = '', merchantGold = null }) {
  // A haggle that names a side moves that side's lines only; the other side's lines read a haggle of 0 (Question 2952 c).
  const moves = (side) => (HAGGLE_SIDES.includes(haggleSide) && haggleSide !== side ? 0 : percentWhole(percent));
  const ctx = {
    cfg, stock, wares, dealPrices, junkHeld: Math.max(0, Math.trunc(asNumber(junkHeld))),
    buyPercent: moves('buy'), sellPercent: moves('sell'), discount: percentWhole(discount), saleBonus: percentWhole(saleBonus), markup: percentWhole(markup)
  };
  const quoted = (Array.isArray(lines) ? lines : []).map((line) => {
    const key = line?.side === 'junk' ? 'junk' : `${line?.side}:${line?.itemId}`;
    if (line?.side === 'buy') return quoteBuyLine(line, key, ctx);
    if (line?.side === 'sell') return quoteSellLine(line, key, ctx);
    if (line?.side === 'junk') return quoteJunkLine(line, key, ctx);
    return { ...emptyLine(line ?? {}, key), problems: ['invalid'] };
  });
  const buyTotal = quoted.filter((l) => l.side === 'buy').reduce((sum, l) => sum + l.total, 0);
  const sellTotal = quoted.filter((l) => l.side !== 'buy').reduce((sum, l) => sum + l.total, 0);
  const net = buyTotal - sellTotal;
  const problems = [...new Set(quoted.flatMap((l) => l.problems))];
  if (net > Math.max(0, asNumber(trader?.gold))) problems.push('gold');
  // A merchant that tracks its purse cannot pay more than it holds: a Rule Break the trader may confirm (Question 2951).
  const purse = merchantGold === null || merchantGold === undefined ? null : Math.max(0, asNumber(merchantGold));
  if (purse !== null && -net > purse) problems.push('purse');
  return { lines: quoted, buyTotal, sellTotal, net, problems, merchantGold: purse, discount: ctx.discount, markup: ctx.markup };
}
