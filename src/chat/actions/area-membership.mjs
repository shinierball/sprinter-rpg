/**
 * Template membership feeds targets (E2.2). A card's "Place Area of Effect" button stamps the card's message id on
 * every Region it creates (the area flag's `messageId`, set by `handlePlaceTemplate`). When "Apply to targets"
 * runs on that card, or on a damage card whose `sourceMessageId` names it, and the user has no targets of their own,
 * the targets are the tokens inside those Regions at that moment (Foundry's own `testInsideRegion`, so a token that
 * moved in after placement counts). The area is placed on the caster and dragged afterwards, hence apply time.
 */
import { resolveAreaGeometry } from '../../utils/area/area-geometry.mjs';
import { collectAreaBonus } from '../../utils/area/area-bonus.mjs';
import { areaFlagsOf, areaRegionsForMessages, tokensInRegion } from '../../utils/area/region-shapes.mjs';
import { auraRank } from '../../documents/actor/aura-effects.mjs';
import { auraSideOf, normalizeAuraFilter } from '../../documents/actor/aura-pulse.mjs';
import { resolveActorByUuid, findTokenByActorUuid } from '../../utils/actor-uuid.mjs';

/**
 * Whether a token inside an area stays a target. Only an `enemies` filter drops anyone: the caster's own side, judged
 * by the aura rule (`auraSideOf`). `allies` and `both` keep everyone inside (`allies` is the schema default, so an
 * area that never chose it must still hit enemies). This only picks the automatic targets; a token the user targets
 * by hand is never refused.
 * @param {string} filter `area.targetFilter`
 * @param {{ caster: Actor|null, casterToken: object|null, token: object }} who `token` is a TokenDocument
 * @returns {boolean}
 */
export function areaFilterAllows(filter, { caster, casterToken, token }) {
  if (normalizeAuraFilter(filter) !== 'enemies') return true;
  return auraSideOf(caster, casterToken, token.actor, token) === 'enemy';
}

/**
 * The tokens inside the Regions linked to a card, on the viewed scene. Empty without a linked or surviving Region.
 * A caster-anchored area leaves the caster out unless the item is meant for allies (the placement-time rule).
 * @param {{ messageIds: Array<string|null|undefined> }} link the card's own message id and its `sourceMessageId`
 * @returns {Token[]} token placeables
 */
export function tokensInLinkedArea({ messageIds = [] } = {}) {
  const scene = globalThis.canvas?.scene;
  const regions = areaRegionsForMessages(scene, messageIds);
  const inside = new Map();
  for (const region of regions) {
    const flags = areaFlagsOf(region);
    const item = flags.sourceItemUuid ? globalThis.fromUuidSync?.(flags.sourceItemUuid) : null;
    const geometry = item ? resolveAreaGeometry(item, { rank: auraRank(item.parent, item), extra: collectAreaBonus(item.parent, item) }) : null;
    const skipCaster = geometry?.anchor === 'caster' && geometry.targetFilter !== 'allies';
    const caster = geometry ? resolveActorByUuid(flags.casterUuid) : null;
    const casterToken = caster ? findTokenByActorUuid(scene?.tokens, flags.casterUuid) : null;
    for (const doc of tokensInRegion(region)) {
      if (skipCaster && flags.casterUuid && doc.actor?.uuid === flags.casterUuid) continue;
      if (geometry && caster && !areaFilterAllows(geometry.targetFilter, { caster, casterToken, token: doc })) continue;
      inside.set(doc.id, doc);
    }
  }
  return [...inside.values()].map(doc => doc.object).filter(Boolean);
}

/**
 * The linked-area tokens for a chat card button: the card's message and the message it answers.
 * @param {ChatMessage|null} message
 * @param {HTMLElement|null} card the damage or spell card element (`data-source-message-id`)
 */
export function tokensInCardArea(message, card) {
  return tokensInLinkedArea({ messageIds: [message?.id, card?.dataset?.sourceMessageId] });
}
