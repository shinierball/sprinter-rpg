/**
 * The merchant window: what a merchant has for sale, what a crawler can sell it and one deal in a basket, netted into a
 * single payment. A player opens it on one of their own crawlers. The GM's view adds a deal price per line, a store discount and a sale bonus. The window holds no rules:
 * `quoteFor` prices the basket and `requestTrade` writes it; this class holds the draft and lays it out. AppV2 glue only.
 */
import { COGToolApp } from './tool-app.mjs';
import { SYSTEM_PATH } from '../constants.mjs';
import { langText } from '../utils/lang-text.mjs';
import { resolveActorByUuid } from '../utils/actor-uuid.mjs';
import { isNoGmReason } from '../utils/gm-relay.mjs';
import { merchantConfig, askingPrice, offerPrice, haggleFor, HAGGLE_MINUTES } from '../data/rules/merchant-rules.mjs';
import { isStockItem, isSellableItem, isWornGear, tradeEntry } from '../documents/actor/merchant-stock.mjs';
import { userOwnsActor } from '../documents/actor/personal-space-links.mjs';
import { quoteFor, requestTrade, merchantText, storefrontProfile, problemName } from '../documents/actor/merchant-trade.mjs';
import { profileStock, isShopOwner } from '../documents/actor/trade-profile.mjs';
import { rollHaggle, endVisit } from '../documents/actor/merchant-haggle.mjs';
import { junkPoints } from '../utils/crafting/craft-materials.mjs';
import { finiteOrNull } from '../utils/first-scalar.mjs';
import { tradeRowsFor } from '../documents/actor/trade-rows.mjs';
import { reactionPriceDiscount } from '../utils/reactions/reactions.mjs';

const text = langText({
  'COG.Merchant.Window.Title': 'Merchant',
  'COG.Merchant.Window.Closed': 'This merchant is not open for business.',
  'COG.Merchant.Window.NoCrawler': 'No crawler to trade with.',
  'COG.Merchant.Window.Gold': '{name} holds {gold} gold.',
  'COG.Merchant.Window.NoStock': 'Nothing for sale.',
  'COG.Merchant.Window.NoWares': 'Nothing to sell.',
  'COG.Merchant.Window.Asks': 'Asks {price} (value {value} x {rate}%)',
  'COG.Merchant.Window.Offers': 'Offers {price} (value {value} x {rate}%)',
  'COG.ItemValue.PartialTip': 'Some effects could not be priced, so the automatic worth may be low. Set the price by hand if it matters. Not priced:',
  'COG.Merchant.Window.Minimum': 'Minimum price {min} a unit.',
  'COG.Merchant.Window.JunkAsk': 'Misc. Junk at {price} gold a point.',
  'COG.Merchant.Window.JunkSale': 'Misc. Junk sells at 1 gold a point; the price is not negotiable (core p. 99).',
  'COG.Merchant.Window.BulkFrom': 'Haggling applies from {from} points (bulk).',
  'COG.Merchant.Window.Unequip': 'Unequip to sell.',
  'COG.Merchant.Window.DiscountTip': 'A store discount on every buy line, in percent (core p. 145, p. 159).',
  'COG.Reactions.DiscountFrom': 'From reactions: {labels}',
  'COG.Merchant.Window.SaleBonusTip': 'A bonus on the gold from every sale, in percent (core p. 145, p. 159).',
  'COG.Merchant.Window.NetPay': 'Pays {gold}',
  'COG.Merchant.Window.NetGain': 'Receives {gold}',
  'COG.Merchant.Window.NetEven': 'Even',
  'COG.Merchant.Window.NetTip': 'What the trader pays, less what the merchant pays for their goods.',
  'COG.Merchant.Window.MinimumHit': 'The price stops at the item\'s minimum.',
  'COG.Merchant.Window.Done': 'Deal done.',
  'COG.Merchant.Window.Changed': 'The prices changed. Check the deal and confirm again.',
  'COG.Merchant.Window.Refused': 'The deal was refused ({reason}).',
  'COG.Merchant.Window.Haggle': 'Haggle',
  'COG.Merchant.Window.HaggleTip': 'Negotiation, Int-Opposed against the merchant: {minutes} minutes (core p. 195).',
  'COG.Merchant.Window.HaggleChip': 'Haggle {percent}%',
  'COG.Merchant.Window.HaggleChipSide': 'Haggled {percent}% ({side})',
  'COG.Merchant.Window.HaggleSideBuy': 'buying',
  'COG.Merchant.Window.HaggleSideSell': 'selling',
  'COG.Merchant.Window.PurseLine': 'Purse {gold}',
  'COG.Merchant.Window.PurseLineTip': 'What this merchant can pay now (restock {restock} a day).',
  'COG.Merchant.Window.HaggleChipTip': '{name} haggled at Rank {rank}: {percent}% in the crawler\'s favour. It holds until the GM ends the visit or that crawler haggles again.',
  'COG.Merchant.Window.HaggleParty': 'A party member\'s haggle: Rank 5 shares it with the party (core p. 195).',
  'COG.Merchant.Window.PerksChip': 'Perks: {discount}% off, +{saleBonus}% on sales',
  'COG.Merchant.Window.OwnerBonusChip': 'Owner\'s sale bonus: +{percent}%',
  'COG.Merchant.Window.OwnerBonusChipTip': 'This shop\'s owner has a sale bonus, which adds to what you pay here, against your own discount ({discount}% off).',
  'COG.Merchant.Window.PerksChipTip': 'The trader\'s own trade perks, added to every quote with the haggle and the GM\'s percents: {sources}',
  'COG.Merchant.Window.EndVisit': 'End visit',
  'COG.Merchant.Window.EndVisitTip': 'End every haggle with this merchant.',
  'COG.Storefront.Trade.AsksListed': 'Asks {price} (listed price)',
  'COG.Storefront.Trade.NoBuying': 'This shop does not buy.',
  'COG.Storefront.Trade.AlsoHere': 'Also trading here:',
  'COG.Storefront.Trade.OpenVisitor': 'Open this trader\'s own window.',
  'COG.Storefront.Trade.PurseTip': 'What {name} can pay now: their own gold, never refilled.'
});

const int = (value) => {
  const n = finiteOrNull(value);
  return n === null ? null : Math.max(0, Math.trunc(n));
};
const notify = (level, message) => globalThis.ui?.notifications?.[level]?.(message);
const asLineKey = (line) => (line.side === 'junk' ? 'junk' : `${line.side}:${line.itemId}`);

/** The GM's "Partial" chip of a row: the item's worth is automatic and some of its effects could not be priced. */
function partialChip(entry, isGM) {
  if (!isGM || !entry.partial) return {};
  return { partial: true, partialTip: `${text('COG.ItemValue.PartialTip')} ${entry.unpriced.join(', ')}` };
}

export class COGMerchantApp extends COGToolApp {
  static DEFAULT_OPTIONS = {
    id: 'cog-merchant',
    classes: ['cog-sheet-window', 'cog-merchant-app'],
    window: { title: 'COG.Merchant.Window.Title', icon: 'fa-solid fa-store', resizable: true },
    position: { width: 420, height: 'auto' },
    actions: {
      addLine: COGMerchantApp.#onAddLine,
      removeLine: COGMerchantApp.#onRemoveLine,
      confirm: COGMerchantApp.#onConfirm,
      pickTrader: COGMerchantApp.#onPickTrader,
      setDiscount: COGMerchantApp.#onSetDiscount,
      setSaleBonus: COGMerchantApp.#onSetSaleBonus,
      setQty: COGMerchantApp.#onSetQty,
      setDealPrice: COGMerchantApp.#onSetDealPrice,
      haggle: COGMerchantApp.#onHaggle,
      openVisitor: COGMerchantApp.#onOpenVisitor,
      endVisit: COGMerchantApp.#onEndVisit
    }
  };

  static TABS = {
    primary: {
      initial: 'buy',
      tabs: [
        { id: 'buy', label: 'COG.Merchant.Window.Buy' },
        { id: 'sell', label: 'COG.Merchant.Window.Sell' }
      ]
    }
  };

  static TAB_NAV = { group: 'primary', cssClass: 'cog-merchant-tabs cog-tab-buttons', itemClass: 'cog-btn cog-btn-secondary' };

  /** The list is drawn for the chosen tab, so a tab change re-renders the window. */
  static TABS_RERENDER = true;

  static PARTS = {
    head: { template: `${SYSTEM_PATH}/templates/apps/merchant-head.hbs` },
    tabs: { template: `${SYSTEM_PATH}/templates/shared/tab-nav.hbs` },
    body: { template: `${SYSTEM_PATH}/templates/apps/merchant.hbs`, scrollable: ['.cog-merchant-list'] }
  };

  /**
   * The crawlers the current user may trade as: every crawler for a GM, their own for a player.
   * @returns {Actor[]}
   */
  static userCrawlers() {
    const user = globalThis.game?.user;
    return [...(globalThis.game?.actors ?? [])].filter((a) => a.type === 'crawler' && userOwnsActor(a, user));
  }

  /**
   * Open (or refocus) the window on a merchant, for a GM or a player. A player
   * with no crawler of their own is told so.
   * @param {{ merchant: Actor, trader?: Actor }} options
   * @returns {Promise<COGMerchantApp|null>}
   */
  static async open(options = {}) {
    if (!globalThis.game?.user?.isGM && !this.userCrawlers().length) {
      notify('warn', text('COG.Merchant.Window.NoCrawler'));
      return null;
    }
    const existing = foundry.applications.instances.get(this.DEFAULT_OPTIONS.id);
    if (existing instanceof this) await existing.close();
    return new this(options).render({ force: true });
  }

  constructor(options = {}) {
    super(options);
    this.merchantUuid = options.merchant?.uuid ?? '';
    this.traderUuid = options.trader?.uuid ?? '';
    this.#clearDeal();
    this.discount = 0;
    this.discountTyped = false; // true once the GM typed a discount: reactions stop suggesting one for this trader
    this.saleBonus = 0;
  }

  #clearDeal() {
    this.basket = [];      // [{ side, itemId, qty }]
    this.dealPrices = {};  // line key -> the GM's total
  }

  get title() {
    return resolveActorByUuid(this.merchantUuid)?.name ?? text('COG.Merchant.Window.Title');
  }

  /** The NPC merchants the GM listed on a storefront's market, resolved. */
  static #visitorsOf(profile) {
    return profile.cfg.visitorUuids.map((uuid) => resolveActorByUuid(uuid)).filter((npc) => npc?.type === 'npc' && merchantConfig(npc));
  }

  /**
   * The shop, its profile (a storefront) and who may trade. At a storefront the owner is left
   * out of the traders, and the GM's list adds the visitors the GM may play. `crawlers` is the whole trader list.
   */
  #parties() {
    const merchant = resolveActorByUuid(this.merchantUuid);
    const profile = storefrontProfile(merchant);
    const own = COGMerchantApp.userCrawlers().filter((a) => !profile || !isShopOwner(profile, a));
    const crawlers = profile && globalThis.game?.user?.isGM ? [...own, ...COGMerchantApp.#visitorsOf(profile)] : own;
    const trader = crawlers.find((a) => a.uuid === this.traderUuid) ?? crawlers[0] ?? null;
    return { merchant: profile || merchantConfig(merchant) ? merchant : null, profile, trader: trader?.type === 'crawler' || (profile && trader?.type === 'npc') ? trader : null, crawlers };
  }

  #adjust() {
    return { dealPrices: this.dealPrices, discount: this.discount, saleBonus: this.saleBonus };
  }

  /** The trader's own trade perks to show, or null when the trader has no discount or sale bonus. */
  #tradePerks(trader) {
    const perks = tradeRowsFor(trader);
    return perks.discount > 0 || perks.saleBonus > 0 ? perks : null;
  }

  /** What the merchant's price reactions suggest for this trader: the GM's view only. Null otherwise. */
  #suggestedDiscount(merchant, trader, isGM) {
    if (!isGM) return null;
    return reactionPriceDiscount(merchant, trader);
  }

  /**
   * A line of the list: the Buy tab lists the merchant's stock (a storefront's listed items), the Sell tab the trader's goods
   * and the junk row. A storefront buys only when its owner ticked Buys, and never junk.
   */
  #listRows(merchant, trader, cfg, isGM, profile) {
    if (this.tabGroups.primary === 'buy') {
      const stock = profile ? profileStock(profile) : [...merchant.items].filter(isStockItem).map(tradeEntry);
      return stock.map((e) => {
        const price = askingPrice(e, cfg);
        const asks = typeof e.ask === 'number' ? text('COG.Storefront.Trade.AsksListed', { price }) : text('COG.Merchant.Window.Asks', { price, value: e.value, rate: cfg.sellRate });
        const tips = [e.junk ? text('COG.Merchant.Window.JunkAsk', { price }) : asks];
        if (e.junk && cfg.bulkFrom > 0) tips.push(text('COG.Merchant.Window.BulkFrom', { from: cfg.bulkFrom }));
        if (isGM && e.minPrice > 0) tips.push(text('COG.Merchant.Window.Minimum', { min: e.minPrice }));
        return { id: e.id, side: 'buy', name: e.name, img: e.img, qty: cfg.endlessStock ? '∞' : e.quantity, price, priceTip: tips.join(' '), ...partialChip(e, isGM) };
      });
    }
    if (profile && !cfg.buys) return [];
    const rows = [...trader.items].filter(isSellableItem).map(tradeEntry).map((e) => {
      const price = offerPrice(e, cfg);
      return { id: e.id, side: 'sell', name: e.name, img: e.img, qty: e.quantity, price, priceTip: text('COG.Merchant.Window.Offers', { price, value: e.value, rate: cfg.buyRate }), ...partialChip(e, isGM) };
    });
    const junk = profile ? 0 : junkPoints([...trader.items]);
    if (junk > 0) rows.push({ id: '', side: 'junk', name: merchantText('COG.Merchant.Junk'), img: '', qty: junk, price: 1, priceTip: text('COG.Merchant.Window.JunkSale') });
    const equipped = [...trader.items].filter((i) => isWornGear(i) && Number(i.system?.quantity) > 0)
      .map((i) => ({ id: i.id, side: 'sell', name: i.name, img: i.img, qty: Number(i.system.quantity), price: 0, priceTip: '', disabled: true, rowTip: text('COG.Merchant.Window.Unequip') }));
    return [...rows, ...equipped];
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const { merchant, profile, trader, crawlers } = this.#parties();
    if (!merchant) return { ...context, tabs: {}, closed: text('COG.Merchant.Window.Closed') };
    if (!trader) return { ...context, tabs: {}, closed: text('COG.Merchant.Window.NoCrawler') };
    const cfg = profile ? profile.cfg : merchantConfig(merchant);
    const suggested = this.#suggestedDiscount(profile ? profile.opponent : merchant, trader, context.isGM);
    if (suggested && !this.discountTyped) this.discount = suggested.percent;
    const quote = quoteFor(merchant, trader, this.basket, this.#adjust());
    const gold = Number(trader.system?.currency?.gold) || 0;
    const rows = this.#listRows(merchant, trader, cfg, context.isGM, profile);
    const lines = quote.lines.map((l) => {
      const sign = l.side === 'buy' ? '' : '+';
      const tips = [];
      if (l.floorHit) tips.push(text('COG.Merchant.Window.MinimumHit'));
      if (l.side === 'junk') tips.push(text('COG.Merchant.Window.JunkSale'));
      for (const code of l.problems) if (code !== 'invalid') tips.push(merchantText(`COG.Merchant.Problem.${code}`, { held: gold, cost: quote.net, name: problemName(code, merchant), purse: quote.merchantGold, owed: -quote.net }));
      return {
        key: l.key, name: l.name, qty: l.qty, haggled: l.haggled, problem: l.problems.length > 0, tip: tips.join(' '),
        baseLabel: `${sign}${l.base}`, totalLabel: `${sign}${l.total}`, totalRaw: l.total, deal: this.dealPrices[l.key] ?? ''
      };
    });
    const net = quote.net;
    const haggle = haggleFor(cfg.haggles, trader, resolveActorByUuid);
    const haggler = cfg.haggles.find((h) => h.actorUuid === haggle.byUuid);
    const hagglerName = resolveActorByUuid(haggle.byUuid)?.name ?? '';
    const perks = this.#tradePerks(trader);
    const perksOn = perks !== null;
    const sideWord = haggle.side ? text(`COG.Merchant.Window.HaggleSide${haggle.side === 'buy' ? 'Buy' : 'Sell'}`) : '';
    const chipTip = haggler ? [text('COG.Merchant.Window.HaggleChipTip', { name: hagglerName, rank: haggler.rank, percent: haggle.percent }), haggle.viaParty ? text('COG.Merchant.Window.HaggleParty') : ''] : [];
    return {
      ...context,
      markupChip: quote.markup > 0,
      markupLabel: quote.markup > 0 ? text('COG.Merchant.Window.OwnerBonusChip', { percent: quote.markup }) : '',
      markupTip: quote.markup > 0 ? text('COG.Merchant.Window.OwnerBonusChipTip', { discount: quote.discount }) : '',
      perksChip: perksOn,
      perksLabel: perksOn ? text('COG.Merchant.Window.PerksChip', perks) : '',
      perksTip: perksOn ? text('COG.Merchant.Window.PerksChipTip', { sources: perks.breakdown.join('; ') }) : '',
      haggleChip: haggle.percent > 0,
      haggleLabel: sideWord ? text('COG.Merchant.Window.HaggleChipSide', { percent: haggle.percent, side: sideWord }) : text('COG.Merchant.Window.HaggleChip', { percent: haggle.percent }),
      purseLabel: context.isGM && quote.merchantGold !== null ? text('COG.Merchant.Window.PurseLine', { gold: quote.merchantGold }) : '',
      purseTip: profile ? text('COG.Storefront.Trade.PurseTip', { name: profile.purseActor.name }) : text('COG.Merchant.Window.PurseLineTip', { restock: cfg.restock }),
      canHaggle: trader.type === 'crawler',
      visitors: profile ? COGMerchantApp.#visitorsOf(profile).map((npc) => ({ uuid: npc.uuid, name: npc.name })) : [],
      alsoHere: text('COG.Storefront.Trade.AlsoHere'),
      visitorTip: text('COG.Storefront.Trade.OpenVisitor'),
      haggleChipTip: chipTip.filter(Boolean).join(' '),
      haggleTip: text('COG.Merchant.Window.HaggleTip', { minutes: HAGGLE_MINUTES }),
      canEndVisit: context.isGM && cfg.haggles.length > 0,
      traders: crawlers.length < 2 ? [] : crawlers.map((a) => ({ uuid: a.uuid, name: a.name, selected: a.uuid === trader.uuid })),
      gold,
      goldTip: text('COG.Merchant.Window.Gold', { name: trader.name, gold }),
      discount: this.discount,
      saleBonus: this.saleBonus,
      discountTip: [text('COG.Merchant.Window.DiscountTip'), suggested?.labels.length ? text('COG.Reactions.DiscountFrom', { labels: suggested.labels.join(', ') }) : ''].filter(Boolean).join(' '),
      saleBonusTip: text('COG.Merchant.Window.SaleBonusTip'),
      activeTab: this.tabGroups.primary,
      rows,
      emptyText: this.tabGroups.primary === 'buy' ? text('COG.Merchant.Window.NoStock') : text(profile && !cfg.buys ? 'COG.Storefront.Trade.NoBuying' : 'COG.Merchant.Window.NoWares'),
      lines,
      netLabel: net > 0 ? text('COG.Merchant.Window.NetPay', { gold: net }) : (net < 0 ? text('COG.Merchant.Window.NetGain', { gold: -net }) : text('COG.Merchant.Window.NetEven')),
      netTip: text('COG.Merchant.Window.NetTip'),
      canConfirm: lines.length > 0 && !quote.problems.includes('invalid')
    };
  }

  static async #onPickTrader(event, target) {
    this.traderUuid = String(target.value);
    this.discountTyped = false;
    this.#clearDeal();
    await this.render();
  }

  static async #onSetDiscount(event, target) {
    this.discount = int(target.value) ?? 0;
    this.discountTyped = true;
    await this.render();
  }

  static async #onSetSaleBonus(event, target) {
    this.saleBonus = int(target.value) ?? 0;
    await this.render();
  }

  static async #onSetQty(event, target) {
    const line = this.basket.find((l) => asLineKey(l) === target.dataset.key);
    const qty = int(target.value);
    if (line && qty) line.qty = qty;
    await this.render();
  }

  static async #onSetDealPrice(event, target) {
    const price = int(target.value);
    if (price === null) delete this.dealPrices[target.dataset.key];
    else this.dealPrices[target.dataset.key] = price;
    await this.render();
  }

  static async #onAddLine(event, target) {
    const side = target.dataset.side;
    const itemId = side === 'junk' ? undefined : target.dataset.itemId;
    const line = this.basket.find((l) => l.side === side && l.itemId === itemId);
    if (line) line.qty += 1;
    else this.basket.push({ side, itemId, qty: 1 });
    await this.render();
  }

  static async #onRemoveLine(event, target) {
    this.basket = this.basket.filter((l) => asLineKey(l) !== target.dataset.key);
    delete this.dealPrices[target.dataset.key];
    await this.render();
  }

  static async #onHaggle() {
    const { merchant, trader } = this.#parties();
    if (!merchant || !trader) return;
    await rollHaggle(trader, merchant);
  }

  /** Open a listed visitor's own merchant window (their stock, their gold). */
  static async #onOpenVisitor(event, target) {
    const npc = resolveActorByUuid(target.dataset.merchantUuid);
    if (npc?.type === 'npc' && merchantConfig(npc)) await COGMerchantApp.open({ merchant: npc });
  }

  static async #onEndVisit() {
    const { merchant } = this.#parties();
    if (merchant) await endVisit(merchant);
  }

  static async #onConfirm() {
    const { merchant, trader } = this.#parties();
    if (!merchant || !trader || !this.basket.length) return;
    const res = await requestTrade(merchant, trader, this.basket, { adjust: this.#adjust() });
    if (res?.ok) {
      this.#clearDeal();
      notify('info', text('COG.Merchant.Window.Done'));
    } else if (res?.reason === 'changed') notify('warn', text('COG.Merchant.Window.Changed'));
    else if (res && res.reason !== 'cancelled' && !isNoGmReason(res.reason)) notify('warn', text('COG.Merchant.Window.Refused', { reason: res.reason }));
    await this.render();
  }

  /**
   * Re-render the open windows when a document they show changed: a merchant NPC, a crawler, or one of their items.
   * @param {Document} document an Actor or an Item
   */
  static refreshFor(document) {
    const actor = document?.documentName === 'Item' ? document.parent : document;
    if (actor?.type === 'crawler' || actor?.type === 'personal_space' || (actor?.type === 'npc' && merchantConfig(actor))) this.refreshOpen();
  }
}
