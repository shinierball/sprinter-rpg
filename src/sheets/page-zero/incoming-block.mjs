/**
 * Page 0's Incoming block: the declared attacks aimed at this actor, from the same view the action HUD reads, so the two
 * lists cannot disagree. Every word is the action HUD's own text.
 */
import { incomingAttacksView } from '../../documents/combat/incoming-attacks.mjs';
import { actionHudText } from '../../utils/ui/action-hud-text.mjs';

/**
 * The block's keys, or null when the actor has no list (a mob-side actor, no started combat) or nothing is aimed at it.
 * @param {object} context
 * @param {Actor} actor
 * @param {object} [sheet] the sheet, for its token's id
 */
export function incomingBlock(context, actor, sheet = {}) {
  const view = incomingAttacksView(actor, { tokenId: sheet.token?.id ?? null });
  if (!view?.rows.length) return null;
  return {
    incoming: {
      title: actionHudText('COG.ActionHud.Incoming', { count: view.rows.length }),
      covered: view.evadeCovered ? actionHudText('COG.ActionHud.Covered') : '',
      outOfRangeLabel: actionHudText('COG.ActionHud.OutOfRange'),
      evadeLabel: actionHudText('COG.ActionHud.Evade'),
      retryLabel: actionHudText('COG.ActionHud.Retry'),
      evadeAll: view.evadeAll,
      rows: view.rows
    }
  };
}
