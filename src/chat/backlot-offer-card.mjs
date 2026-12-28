/**
 * src/chat/backlot-offer-card.mjs
 * The GM's one-time offer to import the example Backlot scene. Pure: whether the world is fresh in, HTML out. Whispered to the
 * GMs by its poster (documents/world/backlot-offer.mjs).
 */
import { escapeAttr } from '../utils/escape-attr.mjs';
import { localiseKey } from '../utils/lang-text.mjs';
import { damageCardButtonHtml } from '../utils/damage/plain-damage-card.mjs';

/** The chat actions of the card's two buttons (handlers in chat/actions/backlot-offer.mjs, table in chat/actions/index.mjs). */
const BACKLOT_IMPORT_ACTION = 'crawlerBacklotImport';
const BACKLOT_IMPORT_HERE_ACTION = 'crawlerBacklotImportHere';

/**
 * @param {{ fresh: boolean }} model `fresh`: the world is still the empty one the system made, so the "start here" button shows
 * @returns {string} chat HTML
 */
export function backlotOfferHtml({ fresh }) {
  const buttons = [damageCardButtonHtml(localiseKey('COG.BacklotOffer.Import'), BACKLOT_IMPORT_ACTION)];
  if (fresh) buttons.push(damageCardButtonHtml(localiseKey('COG.BacklotOffer.ImportHere'), BACKLOT_IMPORT_HERE_ACTION));
  return `<div class="cog-chat-card cog-backlot-offer-card"><strong>${escapeAttr(localiseKey('COG.BacklotOffer.Title'))}</strong>`
    + `<div>${escapeAttr(localiseKey('COG.BacklotOffer.Body'))}</div>`
    + (fresh ? `<div>${escapeAttr(localiseKey('COG.BacklotOffer.ImportHereTip'))}</div>` : '')
    + `<div class="cog-backlot-offer-buttons">${buttons.join(' ')}</div></div>`;
}
