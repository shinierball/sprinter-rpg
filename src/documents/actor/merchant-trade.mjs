/**
 * Trading with a merchant. The trader's client quotes a deal (`quoteFor`), asks one Rule Break confirm for what the quote
 * breaks and sends it to the GM (`requestTrade`). The GM's client re-quotes from the documents, never trusting a number
 * in the request, refuses it when the totals moved, and writes both actors and the receipt in one go (`merchantTrade`).
 * A deal-price, discount or sale-bonus adjustment is honoured only from a GM.
 */
import { langText } from '../../utils/lang-text.mjs';
import { registerRelayAction, requestRelay } from '../../utils/gm-relay.mjs';
import { runKeyed } from '../../utils/keyed-queue.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { merchantConfig, quoteTrade, goldAfterTrade, haggleFor, haggleAfterDeal, merchantGoldAfterTrade, prunedListings } from '../../data/rules/merchant-rules.mjs';
import { isStockItem, isSellableItem, tradeEntry, purseOf, worldNow } from './merchant-stock.mjs';
import { tradeProfile, profileStock, profilePurse, isShopOwner } from './trade-profile.mjs';
import { tradeRowsFor } from './trade-rows.mjs';
import { userOwnsActor, userRunsSpace } from './personal-space-links.mjs';
import { applyJunkPlan } from './misc-junk.mjs';
import { planJunkSpend, junkPoints } from '../../utils/crafting/craft-materials.mjs';
import { confirmRuleBreak, withRuleBreak } from '../../utils/rule-break.mjs';
import { ruleBreakBadgeHtml } from '../../utils/rule-break-visibility.mjs';
import { ownerAndGmIds } from '../../utils/owner-recipients.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { withFlags } from '../../utils/flags.mjs';
import { isContainer, contentsOf } from '../../utils/gear/containers.mjs';
import { moveItemTree } from '../item/container-moves.mjs';

const MERCHANT_TRADE_RELAY = 'merchantTrade';
const MERCHANT_TRADE_FLAG = 'merchantTrade';
/** The flag on the "Open for business" card: `{ merchantUuid }`, the merchant its Trade button opens. */
export const MERCHANT_SHOP_FLAG = 'merchantShop';
/** The chat action behind the card's Trade button. */
const MERCHANT_TRADE_OPEN_ACTION = 'merchantTradeOpen';

/** The merchant strings the window and the receipt share. */
export const merchantText = langText({
  'COG.Merchant.Junk': 'Misc. Junk',
  'COG.Merchant.Problem.title': 'Rule Break',
  'COG.Merchant.Problem.ask': 'This deal breaks a rule. Trade anyway as a Rule Break?',
  'COG.Merchant.Problem.gold': 'Insufficient gold ({held} held, {cost} to pay).',
  'COG.Merchant.Problem.stock': 'More units than the merchant holds.',
  'COG.Merchant.Problem.purse': '{name} can pay {purse} gold; this sale owes {owed}.',
  'COG.Merchant.Problem.floor': 'A price under an item\'s minimum.',
  'COG.Merchant.Problem.junkPrice': 'Junk that is not 1 gold a point.',
  'COG.Merchant.Problem.stash': '{name}\'s stash is full.',
  'COG.Merchant.Receipt.Bought': 'Bought',
  'COG.Merchant.Receipt.Sold': 'Sold',
  'COG.Merchant.Receipt.Paid': 'Paid',
  'COG.Merchant.Receipt.Received': 'Received',
  'COG.Merchant.Receipt.WithHeld': 'with {count} items inside',
  'COG.Merchant.Receipt.WithHeldOne': 'with 1 item inside',
  'COG.Merchant.Receipt.Discount': 'Your discount: {percent}%',
  'COG.Merchant.Receipt.OwnerBonus': 'The owner\'s sale bonus: +{percent}%',
  'COG.Merchant.Shop.Title': 'Open for business',
  'COG.Merchant.Shop.Line': '{name} is open for business.',
  'COG.Merchant.Shop.Trade': 'Trade'
});
const loc = merchantText;

/**
 * A list of `{ side, itemId, qty }` lines from untrusted data: only those three keys survive, and lines for one item on one
 * side (all junk lines count as one) merge into the first, quantities summed, so a repeated line is priced and stock-checked
 * once, as its total. A line with no known side stays as it is (the quote marks it invalid).
 */
function cleanLines(raw) {
  const lines = (Array.isArray(raw) ? raw : []).map((l) => ({ side: l?.side, itemId: typeof l?.itemId === 'string' ? l.itemId : undefined, qty: l?.qty }));
  const merged = new Map();
  const out = [];
  for (const line of lines) {
    if (!['buy', 'sell', 'junk'].includes(line.side)) { out.push(line); continue; }
    const key = line.side === 'junk' ? 'junk' : `${line.side}:${line.itemId}`;
    const first = merged.get(key);
    if (first) first.qty = (Number(first.qty) || 0) + (Number(line.qty) || 0);
    else { merged.set(key, line); out.push(line); }
  }
  return out;
}

/**
 * The GM's adjustments from untrusted data. The trader's own perks (`tradeModifiers` rows) add to the GM's two percents,
 * and a storefront owner's sale bonus becomes `markup`; both quote paths and the relay's re-quote come through here, so each sees the same numbers.
 */
function cleanAdjust(raw, trader, owner = null) {
  const deals = raw?.dealPrices && typeof raw.dealPrices === 'object' ? raw.dealPrices : {};
  const adjust = { dealPrices: { ...deals }, discount: Number(raw?.discount) || 0, saleBonus: Number(raw?.saleBonus) || 0 };
  const perks = tradeRowsFor(trader);
  adjust.discount += perks.discount;
  adjust.saleBonus += perks.saleBonus;
  // At a storefront the owner's own sale bonus raises what a buyer pays (Question 2968 c); an NPC merchant has no owner
  if (owner) adjust.markup = tradeRowsFor(owner).saleBonus;
  return adjust;
}

/**
 * The storefront profile of a space (a house rule), or null. The deal, the haggle,
 * the card and the window ask this where they asked `merchantConfig`.
 * @param {Actor|null|undefined} actor
 * @returns {import('./trade-profile.mjs').TradeProfile|null}
 */
export function storefrontProfile(actor) {
  const profile = tradeProfile(actor);
  return profile?.kind === 'storefront' ? profile : null;
}

/** The items in a space's stash: every embedded item that is not an installed upgrade (what its capacity counts). */
const stashItems = (space) => [...(space.items ?? [])].filter((item) => item.type !== 'space_upgrade');

/**
 * `quoteFor` for a storefront: the stock is the listed stash items, the purse the owner's gold
 * (never refilled), the haggle names a side. The shop buys only when its owner ticked Buys, never junk, and each sell line
 * takes one stash slot (a full stash is the `stash` problem, a Rule Break the trader may confirm).
 */
function quoteForStorefront(profile, trader, lines, adjust) {
  const { cfg, shop } = profile;
  const stock = profileStock(profile);
  const wares = cfg.buys ? [...trader.items].filter(isSellableItem).map(tradeEntry) : [];
  const haggle = haggleFor(cfg.haggles, trader, resolveActorByUuid);
  const quote = quoteTrade({
    cfg, trader: { gold: trader.system?.currency?.gold }, stock, wares, junkHeld: 0,
    lines: cleanLines(lines), percent: haggle.percent, haggleSide: haggle.side, merchantGold: profilePurse(profile), ...cleanAdjust(adjust, trader, profile.purseActor)
  });
  const sells = quote.lines.filter((l) => l.side === 'sell' && !l.problems.includes('invalid')).length;
  const capacity = Number(shop.system?.effectiveStashCapacity ?? shop.system?.stashCapacity) || 100;
  if (sells > 0 && stashItems(shop).length + sells > capacity) quote.problems.push('stash');
  return nameLines(quote, stock, wares);
}

/**
 * Price a deal between a merchant and a trader from their documents.
 * @param {Actor} merchant an enabled merchant NPC, or a personal space with a Storefront
 * @param {Actor} trader a crawler (an NPC the GM plays, at a storefront)
 * @param {Array<{ side: string, itemId?: string, qty: number }>} lines
 * @param {{ dealPrices?: object, discount?: number, saleBonus?: number }} [adjust] the GM's adjustments
 * @returns {object|null} `quoteTrade`'s result with each line's `name`, or null when the actor is no merchant
 */
export function quoteFor(merchant, trader, lines, adjust = {}) {
  const storefront = storefrontProfile(merchant);
  if (storefront) return quoteForStorefront(storefront, trader, lines, adjust);
  const cfg = merchantConfig(merchant);
  if (!cfg) return null;
  const stock = [...merchant.items].filter(isStockItem).map(tradeEntry);
  const wares = [...trader.items].filter(isSellableItem).map(tradeEntry);
  const haggle = haggleFor(cfg.haggles, trader, resolveActorByUuid);
  const quote = quoteTrade({
    cfg, trader: { gold: trader.system?.currency?.gold }, stock, wares, junkHeld: junkPoints([...trader.items]),
    lines: cleanLines(lines), percent: haggle.percent, haggleSide: haggle.side, merchantGold: purseOf(merchant, cfg), ...cleanAdjust(adjust, trader)
  });
  return nameLines(quote, stock, wares);
}

const nameLines = (quote, stock, wares) => {
  const named = (entries, l) => entries.find((e) => e.id === l.itemId)?.name ?? '';
  quote.lines = quote.lines.map((l) => ({ ...l, name: l.side === 'junk' ? loc('COG.Merchant.Junk') : named(l.side === 'buy' ? stock : wares, l) }));
  return quote;
};

/**
 * The parties of a request, or null when it is not one the relay may serve. At a storefront the trader is a crawler other
 * than its owner, or an NPC the requesting GM plays; `profile` is set for a storefront.
 */
function tradeParties(payload, requester) {
  const merchant = resolveActorByUuid(payload?.merchantUuid);
  const trader = resolveActorByUuid(payload?.traderUuid);
  const profile = storefrontProfile(merchant);
  if (profile) {
    const may = trader?.type === 'crawler' ? !isShopOwner(profile, trader) : (trader?.type === 'npc' && requester?.isGM === true);
    if (!may || !requester || !(requester.isGM === true || userOwnsActor(trader, requester))) return null;
    return { merchant, trader, profile };
  }
  if (trader?.type !== 'crawler' || !merchantConfig(merchant)) return null;
  if (!requester || !(requester.isGM === true || userOwnsActor(trader, requester))) return null;
  return { merchant, trader };
}

/** A copy of an item for a trade: `qty` units, gear taken off, a Rule Break recorded. The id stays (a tree keeps its own). */
function shapeCopy(data, qty, ruleBreak) {
  data.system = { ...data.system, quantity: qty };
  if (data.type === 'gear') data.system.equipped = false;
  return ruleBreak ? withRuleBreak(data) : data;
}

function copyData(item, qty, ruleBreak) {
  const data = shapeCopy(item.toObject(), qty, ruleBreak);
  delete data._id;
  return data;
}

/** Whether a line moves a container with what it holds: containers on, items inside, and every unit of the stack goes (4305 c). */
const movesTree = (item, qty) => isContainer(item) && contentsOf(item).length > 0 && qty >= (Number(item.system?.quantity) || 1);

/**
 * Copy the bought lines from the holder (the merchant, or a storefront's space) onto the trader, and the sold lines from the trader onto the holder.
 * A container that holds items goes as a tree, everything in it, for its own price (the Book 8 cleaner-bot exploit, deliberate);
 * the line then records `held` for the receipt and its originals are already gone (`done` lists the item ids). `keepBought`: the
 * holder's stock stays (endless stock), so a bought tree is copied only.
 * @returns {Promise<Set<string>>} the ids of the lines moved as trees
 */
async function copyGoods(holder, trader, quote, ruleBreak, { keepBought = false } = {}) {
  const done = new Set();
  const sides = [['buy', holder, trader, keepBought], ['sell', trader, holder, false]];
  for (const [side, from, to, keepOriginal] of sides) {
    const plain = [];
    for (const line of quote.lines.filter((l) => l.side === side)) {
      const item = from.items.get(line.itemId);
      if (!movesTree(item, line.qty)) { plain.push(copyData(item, line.qty, ruleBreak)); continue; }
      line.held = contentsOf(item, { deep: true }).length;
      done.add(`${side}:${line.itemId}`);
      await moveItemTree(item, to, { keepOriginal, editRoot: (data) => shapeCopy(data, line.qty, ruleBreak) });
    }
    if (plain.length) await to.createEmbeddedDocuments('Item', plain);
  }
  return done;
}

const linePlan = (quote, side, done = new Set()) => quote.lines.filter((l) => l.side === side && !done.has(`${side}:${l.itemId}`)).map((l) => ({ itemId: l.itemId, quantity: l.qty }));

/** ", with 4 items inside" after a container line that went as a tree (4305 c). */
const heldNote = (line) => (line.held ? `, ${escapeAttr(line.held === 1 ? loc('COG.Merchant.Receipt.WithHeldOne') : loc('COG.Merchant.Receipt.WithHeld', { count: line.held }))}` : '');

function receiptHtml(trader, merchant, quote, ruleBreak) {
  const verb = { buy: 'Bought', sell: 'Sold', junk: 'Sold' };
  const rows = quote.lines.map((l) => `<li>${escapeAttr(loc(`COG.Merchant.Receipt.${verb[l.side]}`))} ${escapeAttr(l.qty)} &times; ${escapeAttr(l.name)}${heldNote(l)}: ${escapeAttr(l.total)}</li>`).join('');
  const net = quote.net > 0 ? loc('COG.Merchant.Receipt.Paid') : loc('COG.Merchant.Receipt.Received');
  const badge = ruleBreak ? ` ${ruleBreakBadgeHtml()}` : '';
  // A storefront owner's sale bonus raised the price: say so beside the buyer's own discount, so the buyer sees why
  const why = quote.markup > 0 ? `<p>${escapeAttr(loc('COG.Merchant.Receipt.Discount', { percent: quote.discount }))}; ${escapeAttr(loc('COG.Merchant.Receipt.OwnerBonus', { percent: quote.markup }))}</p>` : '';
  return `<div class="cog-merchant-receipt"><p><strong>${escapeAttr(trader.name)}</strong> &harr; ${escapeAttr(merchant.name)}${badge}</p><ul>${rows}</ul>${why}<p>${escapeAttr(net)}: ${Math.abs(quote.net)}</p></div>`;
}

async function postReceipt(trader, merchant, quote, ruleBreak, alsoTo = []) {
  const data = withFlags({
    content: receiptHtml(trader, merchant, quote, ruleBreak),
    speaker: globalThis.ChatMessage?.getSpeaker?.({ actor: trader }),
    whisper: [...new Set([...ownerAndGmIds(trader), ...alsoTo])]
  }, { [MERCHANT_TRADE_FLAG]: { merchantUuid: merchant.uuid, traderUuid: trader.uuid, net: quote.net, ruleBreak } });
  return globalThis.ChatMessage?.create?.(ruleBreak ? withRuleBreak(data, quote.problems.join(',')) : data);
}

/** Write a deal that passed every check: copies first, then the stacks, then the gold, then the receipt. */
async function writeTrade(merchant, trader, quote, cfg, ruleBreak) {
  const junkLine = quote.lines.find((l) => l.side === 'junk');
  const junkPlan = junkLine ? planJunkSpend([...trader.items], junkLine.qty).plan : [];
  const trees = await copyGoods(merchant, trader, quote, ruleBreak, { keepBought: cfg.endlessStock });
  if (!cfg.endlessStock) await applyJunkPlan(merchant, linePlan(quote, 'buy', trees));
  await applyJunkPlan(trader, linePlan(quote, 'sell', trees));
  await applyJunkPlan(trader, junkPlan);
  const held = Number(trader.system?.currency?.gold) || 0;
  const next = goldAfterTrade(held, quote.net);
  if (next !== held) await trader.update({ 'system.currency.gold': next });
  await writeMerchantSide(merchant, trader, quote, cfg);
  await postReceipt(trader, merchant, quote, ruleBreak);
}

/**
 * Write a storefront deal that passed every check: the goods between the trader and the stash,
 * the trader's gold, the owner's gold (the purse), the haggle the trader used spent and the listings of vanished items
 * dropped in one write to the storefront upgrade, then the receipt, whispered to both sides and the GM.
 */
async function writeStorefrontTrade(profile, trader, quote, ruleBreak) {
  const { shop: space, purseActor: owner, configItem, cfg } = profile;
  const ownerGold = profilePurse(profile);
  const trees = await copyGoods(space, trader, quote, ruleBreak);
  await applyJunkPlan(space, linePlan(quote, 'buy', trees));
  await applyJunkPlan(trader, linePlan(quote, 'sell', trees));
  const held = Number(trader.system?.currency?.gold) || 0;
  const next = goldAfterTrade(held, quote.net);
  if (next !== held) await trader.update({ 'system.currency.gold': next });
  const ownerNext = merchantGoldAfterTrade(ownerGold, quote.net);
  if (ownerNext !== ownerGold) await owner.update({ 'system.currency.gold': ownerNext });
  const update = {};
  const haggles = haggleAfterDeal(cfg.haggles, haggleFor(cfg.haggles, trader, resolveActorByUuid), trader.uuid);
  if (haggles !== cfg.haggles) update['system.storefront.haggles'] = haggles;
  const listings = prunedListings(cfg.listings, stashItems(space).map((item) => item.id));
  if (listings !== cfg.listings) update['system.storefront.listings'] = listings;
  if (Object.keys(update).length) await configItem.update(update);
  await postReceipt(trader, space, quote, ruleBreak, ownerAndGmIds(owner));
}

/**
 * The merchant's side of a deal, one update: its purse pays out or takes in what the deal netted
 * and stamps the trade time, and the haggle the trader used is spent (it covers one deal, Question 2958 a).
 */
async function writeMerchantSide(merchant, trader, quote, cfg) {
  const update = {};
  if (cfg.tracksPurse) {
    update['system.currency.gold'] = merchantGoldAfterTrade(purseOf(merchant, cfg), quote.net);
    update['system.merchant.restockedAt'] = Math.max(1, worldNow()); // 0 means "never traded"
  }
  const haggles = haggleAfterDeal(cfg.haggles, haggleFor(cfg.haggles, trader, resolveActorByUuid), trader.uuid);
  if (haggles !== cfg.haggles) update['system.merchant.haggles'] = haggles;
  if (Object.keys(update).length) await merchant.update(update);
}

async function applyTrade(payload, requester) {
  if (!tradeParties(payload, requester)) return { ok: false, reason: 'refused' };
  return runKeyed(`merchant:${payload.merchantUuid}`, async () => {
    const { merchant, trader, profile } = tradeParties(payload, requester);
    const adjust = requester.isGM === true ? payload.adjust : {};
    const quote = quoteFor(merchant, trader, payload.lines, adjust);
    if (quote.problems.includes('invalid')) return { ok: false, reason: 'invalid' };
    if (quote.buyTotal !== payload.expected?.buyTotal || quote.sellTotal !== payload.expected?.sellTotal) return { ok: false, reason: 'changed', quote };
    if (quote.problems.length && payload.ruleBreak !== true) return { ok: false, reason: 'rule-break', problems: quote.problems, quote };
    if (profile) await writeStorefrontTrade(profile, trader, quote, quote.problems.length > 0);
    else await writeTrade(merchant, trader, quote, merchantConfig(merchant), quote.problems.length > 0);
    return { ok: true, quote };
  });
}

registerRelayAction(MERCHANT_TRADE_RELAY, {
  authorize: (payload, requester) => tradeParties(payload, requester) !== null,
  apply: applyTrade
});

/** The name a problem code's text calls: the owner pays a storefront's purse; every other code (and every other shop) names the shop. */
export function problemName(code, merchant) {
  const profile = storefrontProfile(merchant);
  return code === 'purse' && profile ? profile.purseActor.name : merchant.name;
}

function problemLines(quote, trader, merchant) {
  return quote.problems.map((code) => {
    if (code === 'gold') return loc('COG.Merchant.Problem.gold', { held: Number(trader.system?.currency?.gold) || 0, cost: quote.net });
    if (code === 'purse') return loc('COG.Merchant.Problem.purse', { name: problemName(code, merchant), purse: quote.merchantGold, owed: -quote.net });
    return loc(`COG.Merchant.Problem.${code}`);
  });
}

/**
 * Trade from the trader's client: quote, confirm what breaks a rule, and ask the GM's client to write it.
 * @param {Actor} merchant
 * @param {Actor} trader a crawler the user owns
 * @param {Array<{ side: string, itemId?: string, qty: number }>} lines
 * @param {{ adjust?: object, ruleBreak?: boolean, interactive?: boolean }} [options] `adjust` counts only for a GM
 * @returns {Promise<object|null>} `{ ok, reason?, quote? }`
 */
export async function requestTrade(merchant, trader, lines, { adjust = {}, ruleBreak = false, interactive } = {}) {
  const isGM = Boolean(globalThis.game?.user?.isGM);
  const sent = isGM ? adjust : {};
  const quote = quoteFor(merchant, trader, lines, sent);
  if (!quote) return { ok: false, reason: 'invalid' };
  if (quote.problems.includes('invalid')) return { ok: false, reason: 'invalid', quote };
  let confirmed = false;
  if (quote.problems.length) {
    const res = await confirmRuleBreak({
      title: loc('COG.Merchant.Problem.title'),
      message: loc('COG.Merchant.Problem.ask'),
      detailLines: problemLines(quote, trader, merchant),
      options: { ruleBreak, interactive }
    });
    if (!res.confirmed) return { ok: false, reason: 'cancelled', quote };
    confirmed = true;
  }
  const payload = {
    merchantUuid: merchant.uuid, traderUuid: trader.uuid, lines: cleanLines(lines), adjust: sent, ruleBreak: confirmed,
    expected: { buyTotal: quote.buyTotal, sellTotal: quote.sellTotal }
  };
  const reply = await requestRelay(MERCHANT_TRADE_RELAY, payload, { direct: isGM });
  if (!reply.ok) return { ok: false, reason: reply.reason };
  return reply.result;
}

/**
 * The "Open for business" card: a public chat message whose Trade button opens the merchant window for whoever presses
 * it. The button names no merchant; the card's flag does.
 * @param {Actor} merchant an enabled merchant NPC (the GM posts it), or a space with a Storefront; the GM or its owner's player posts it)
 * @returns {Promise<ChatMessage|null>} null for a client that may not post it or for an actor that is no merchant
 */
export async function postShopCard(merchant) {
  const may = storefrontProfile(merchant) ? userRunsSpace(merchant) : Boolean(globalThis.game?.user?.isGM && merchantConfig(merchant));
  if (!may) return null;
  const content = `<div class="cog-chat-card cog-merchant-shop-card">
    <header class="cog-card-header"><h3><i class="fa-solid fa-store"></i> ${escapeAttr(loc('COG.Merchant.Shop.Title'))}</h3></header>
    <div class="cog-card-body"><p>${escapeAttr(loc('COG.Merchant.Shop.Line', { name: merchant.name }))}</p>
    <div class="cog-card-actions"><button type="button" class="cog-btn cog-btn-primary" data-action="${MERCHANT_TRADE_OPEN_ACTION}"><i class="fa-solid fa-coins"></i> ${escapeAttr(loc('COG.Merchant.Shop.Trade'))}</button></div></div>
  </div>`;
  return globalThis.ChatMessage?.create?.(withFlags({
    speaker: globalThis.ChatMessage?.getSpeaker?.({ actor: merchant }),
    content
  }, { [MERCHANT_SHOP_FLAG]: { merchantUuid: merchant.uuid } }));
}

let opener = null;

/**
 * Set the function that opens the merchant window on a merchant (`hooks/ready.mjs`; the window is `apps/` code, above
 * this file). Null clears it.
 * @param {((options: { merchant: Actor }) => (Promise<unknown>|unknown))|null} fn
 */
export function setMerchantOpener(fn) {
  opener = typeof fn === 'function' ? fn : null;
}

/**
 * Open the merchant window for the current user, who may be a player.
 * @param {{ merchantUuid: string }} options
 * @returns {Promise<boolean>} whether a window was asked to open
 */
export async function openMerchant({ merchantUuid } = {}) {
  if (!opener) return false;
  const merchant = resolveActorByUuid(merchantUuid);
  if (!merchantConfig(merchant) && !storefrontProfile(merchant)) return false;
  await opener({ merchant });
  return true;
}
