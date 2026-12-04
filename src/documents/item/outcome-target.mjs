import { isGmActor } from '../../utils/document-types.mjs';
import { measureTokenFeet } from '../../utils/combat/interrupts.mjs';

/**
 * Target detection helper for item outcomes: closest mob, self, or targeted token. `recipient` is who a `self` outcome
 * reaches when the item is poured into someone else (9.8). With `fallbackToUser: false` nobody found means no target,
 * not the user (a hostile row lands on no one).
 */
export function resolveOutcomeTarget(actor, targetType = 'self', recipient = null, { fallbackToUser = true } = {}) {
  let targetToken = null;
  let targetActor = null;
  let targetDistFt = null;

  const tType = String(targetType || 'self').toLowerCase().trim();

  if (tType === 'closest_mob' || tType === 'closest' || tType === 'closest_enemy') {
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

  if (!targetActor && typeof game !== 'undefined' && game.user?.targets?.size) {
    targetToken = Array.from(game.user.targets)[0];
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
