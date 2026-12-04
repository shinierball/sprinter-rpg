/**
 * Merchant panel actions on an NPC's inventory page. Every handler runs with `this` bound to the sheet.
 */
import { COGMerchantApp } from '../../apps/merchant-app.mjs';
import { postShopCard } from '../../documents/actor/merchant-trade.mjs';
import { endVisit } from '../../documents/actor/merchant-haggle.mjs';

export const merchantActions = {
  /** The GM's own view of the merchant's window. */
  openMerchantWindow() {
    return COGMerchantApp.open({ merchant: this.actor });
  },

  /** Post the "Open for business" card, whose Trade button opens the window for any player. */
  openMerchantShop() {
    return postShopCard(this.actor);
  },

  /** End every haggle with this merchant. */
  endMerchantVisit() {
    return endVisit(this.actor);
  }
};
