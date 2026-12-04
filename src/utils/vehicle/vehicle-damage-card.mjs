/**
 * src/utils/vehicle/vehicle-damage-card.mjs
 * The vehicle's own chat card that is not a damage card: the banner a mob driver's ram opens with (3.44f). The ram and
 * explosion damage cards are `plainDamageCardHtml` in `utils/damage/plain-damage-card.mjs`. Pure: strings in, strings out.
 */
import { escapeAttr } from '../escape-attr.mjs';

/** The card a ram opens with when the driver is a mob: it never rolls, the attack is an auto-hit against the target's Evade. */
export function mobRamBannerHtml({ driverName, vehicleName, targetName, dc }) {
  return `<div class="cog-chat-card cog-vehicle-ram-card"><div class="cog-damage-card-header"><strong>${escapeAttr(driverName)}</strong> rams ${escapeAttr(targetName)} with ${escapeAttr(vehicleName)}`
    + ` (Auto-Hit vs Evade ${escapeAttr(dc)})</div></div>`;
}
