import { isGmActor } from '../../utils/document-types.mjs';
import { measureTokenFeet } from '../../utils/combat/interrupts.mjs';
import { confirmRuleBreak } from '../../utils/rule-break.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { matchesTagQuery } from '../../utils/tag/tag-query.mjs';
import { identityTags, userTargets } from '../../utils/roll/roll-context.mjs';
import { queryText } from '../../utils/item-describer/blocks-crafting.mjs';

const TEXT = Object.freeze({
  'COG.OutcomeTarget.GateTitle': 'Not Meant For This Target',
  'COG.OutcomeTarget.GateMessage': '{item} is meant for {query}. Use it anyway as a Rule Break?'
});
const targetText = langText(TEXT);

/** Whether an outcome row names a tag query of its own (a blank query names nothing). */
function hasTargetQuery(row) {
  const q = row?.targetQuery;
  if (!q || typeof q !== 'object') return false;
  return ['all', 'any', 'none'].some((k) => Array.isArray(q[k]) && q[k].length > 0);
}

/**
 * Which outcome rows a Use runs against a target (Question 4451 a): the queried rows whose query matches the target's
 * tags; with none matching, the rows with no query ("the item's other use"). When neither exists the use is off-target:
 * the rows come back as authored and `offTarget` is true, for the caller to ask a Rule Break.
 * @param {object[]} rows
 * @param {Set<string>|string[]} targetTags the target's identity tags
 * @returns {{ rows: object[], offTarget: boolean }}
 */
function rowsForTarget(rows, targetTags) {
  const list = Array.isArray(rows) ? rows : [];
  if (!list.some(hasTargetQuery)) return { rows: list, offTarget: false };
  const matched = list.filter((r) => hasTargetQuery(r) && matchesTagQuery(targetTags, r.targetQuery));
  if (matched.length) return { rows: matched, offTarget: false };
  const open = list.filter((r) => !hasTargetQuery(r));
  if (open.length) return { rows: open, offTarget: false };
  return { rows: list, offTarget: true };
}

/**
 * The gate of a Use whose rows are aimed at a kind of target.
 * The target is the crawler a potion is poured into, else the user's first targeted token, else the user. Off-target asks a
 * Rule Break (cancel: nothing spent); confirmed, every row runs as authored and the card carries `ruleBreak`.
 * @returns {Promise<{ proceed: boolean, rows: object[], flags: object }>}
 */
export async function gateOutcomeTarget(actor, item, rows, { recipient = null, options = {} } = {}) {
  const all = Array.isArray(rows) ? rows : [];
  if (!all.some(hasTargetQuery)) return { proceed: true, rows: all, flags: {} };
  const aimed = recipient && recipient.uuid !== actor?.uuid
    ? recipient
    : resolveOutcomeTarget(actor, 'target', recipient, { options }).targetActor;
  const picked = rowsForTarget(all, identityTags(aimed));
  if (!picked.offTarget) return { proceed: true, rows: picked.rows, flags: {} };
  const query = queryText(all.find(hasTargetQuery).targetQuery);
  const verdict = await confirmRuleBreak({
    title: targetText('COG.OutcomeTarget.GateTitle'),
    message: targetText('COG.OutcomeTarget.GateMessage', { item: item?.name || '', query }),
    options
  });
  if (!verdict.confirmed) return { proceed: false, rows: all, flags: {} };
  return { proceed: true, rows: all, flags: { ruleBreak: true } };
}

/**
 * Target detection helper for item outcomes: closest mob, self, or targeted token. `recipient` is who a `self` outcome
 * reaches when the item is poured into someone else (9.8). With `fallbackToUser: false` nobody found means no target,
 * not the user (a hostile row lands on no one).
 */
export function resolveOutcomeTarget(actor, targetType = 'self', recipient = null, { fallbackToUser = true, options = {} } = {}) {
  let targetToken = null;
  let targetActor = null;
  let targetDistFt = null;

  const tType = String(targetType || 'self').toLowerCase().trim();
  // 10.99m (Question 6331 a): a use aimed by its caller (`options.targets`, a Contingency's triggered use) takes that aim first
  const aimed = tType !== 'self' && Array.isArray(options?.targets) ? options.targets.find(Boolean) ?? null : null;

  if (aimed) {
    targetToken = aimed.actor ? aimed : null;
    targetActor = aimed.actor ?? aimed;
  } else if (tType === 'closest_mob' || tType === 'closest' || tType === 'closest_enemy') {
    if (typeof canvas !== 'undefined' && canvas?.tokens?.placeables) {
      const casterToken = actor?.token?.object ||
        canvas.tokens.placeables.find(t => t.actor?.id === actor?.id);

      const candidateTokens = canvas.tokens.placeables.filter(t =>
        t.actor &&
        t.actor.id !== actor?.id &&
        isGmActor(t.actor) &&
        Number(t.actor.system?.attributes?.hp?.value ?? 1) > 0
      );

      const nearest = closestByFeet(casterToken, candidateTokens);
      targetToken = nearest.targetToken;
      targetActor = nearest.targetActor;
      targetDistFt = nearest.targetDistFt === null ? null : Math.round(nearest.targetDistFt);
    }
  } else if (tType === 'self') {
    // A potion poured into another crawler: the recipient takes what is meant for the user.
    targetActor = recipient ?? actor;
  }

  const targeted = targetActor ? [] : userTargets(options);
  if (targeted.length) {
    targetToken = targeted[0];
    targetActor = targetToken?.actor || null;
  }

  if (!targetActor && fallbackToUser) {
    targetActor = actor;
  }

  const targetName = targetActor ? targetActor.name : (tType === 'closest_mob' ? 'Closest Mob (None in range)' : 'Target');
  const distLabel = targetDistFt !== null ? ` (${targetDistFt} ft away)` : '';

  return { targetToken, targetActor, targetDistFt, targetName, distLabel };
}

/**
 * The candidate nearest the caster, in scene feet by the grid's own measure (`measureTokenFeet`: v14 `measurePath`,
 * scaled by the scene's grid units). A candidate the grid cannot measure ranks after every measured one and reports no distance.
 */
function closestByFeet(casterToken, candidates) {
  let best = null;
  let bestFeet = Infinity;
  let bestMeasured = null;
  for (const cand of candidates) {
    const feet = casterToken ? measureTokenFeet(casterToken, cand) : null;
    const rank = feet ?? (casterToken ? Number.MAX_VALUE : 0);
    if (best === null || rank < bestFeet) {
      best = cand;
      bestFeet = rank;
      bestMeasured = feet;
    }
  }
  return {
    targetToken: best,
    targetActor: best?.actor ?? null,
    targetDistFt: best && bestMeasured !== null ? Math.round(bestMeasured) : null
  };
}
