/**
 * The forced-movement box of a damage card (an attack's or a spell's): the `forcedMove` rows the attacker carries, judged
 * once for each targeted creature (a size condition reads that creature), as lines with a Move button that moves the token.
 */
import { collectForcedMoves, collectForcedMoveResist, hasForcedMoveRows } from '../../utils/roll/damage-modifiers.mjs';
import { parseRollContext, retargetContext, serializeRollContext } from '../../utils/roll/roll-context.mjs';
import { amazingSourceMessage, amazingSuccessFor } from '../../utils/roll/amazing-success.mjs';
import { hasRuleFlag, RULE_FLAGS } from '../../utils/tag/tag-behaviour.mjs';
import { forcedMoveBoxHtmlWithButtons } from '../../utils/damage/forced-move-lines.mjs';
import { FORCED_MOVE_DEGREES, mergeByDegree } from '../../utils/damage/forced-move-judge.mjs';
import { targetResultsOf } from '../../utils/combat/card-flags.mjs';
import { resolveRecordedActor } from '../../utils/actor-uuid.mjs';
import { targetDamageContexts } from './damage-math.mjs';

/** The uuid of a token document, '' -> null. */
const uuidOf = (doc) => (typeof doc?.uuid === 'string' && doc.uuid ? doc.uuid : null);

/** The token of an actor on the viewed scene: a synthetic actor's own token, else its first active one. */
function tokenOnViewedScene(actor) {
  if (actor?.token) return actor.token;
  const viewed = globalThis.canvas?.scene?.id ?? null;
  const tokens = typeof actor?.getActiveTokens === 'function' ? actor.getActiveTokens() : [];
  return tokens.map((t) => t?.document ?? t).find((doc) => doc && (!viewed || doc.parent?.id === viewed)) ?? null;
}

/** The attack card's own targets: `{ actor, token (document|null), name }`, or null when the card names none. */
function cardTargets(sourceMessage) {
  const rows = targetResultsOf(sourceMessage);
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const scene = globalThis.game?.scenes?.get?.(sourceMessage.speaker?.scene) ?? globalThis.canvas?.scene ?? null;
  const out = [];
  for (const row of rows) {
    const actor = resolveRecordedActor({ actorUuid: row?.actorUuid, actorId: row?.actorId });
    if (!actor) continue;
    const token = (row?.tokenId && scene?.tokens?.get?.(row.tokenId)) || tokenOnViewedScene(actor);
    out.push({ actor, token, name: row?.actorName || token?.name || actor.name });
  }
  return out.length > 0 ? out : null;
}

/** The targets a card box names: the attack card's own, else the user's current targets. */
function boxTargets(sourceMessage) {
  const fromCard = sourceMessage ? cardTargets(sourceMessage) : null;
  if (fromCard) return fromCard;
  return [...(globalThis.game?.user?.targets ?? [])]
    .map((token) => ({ actor: token?.actor ?? token?.document?.actor ?? null, token: token?.document ?? null, name: token?.name ?? token?.document?.name ?? null }))
    .filter((t) => t.actor)
    .map((t) => ({ ...t, name: t.name ?? t.actor.name }));
}

/** The attacker's token on the target's scene: the card speaker's when it is there, else the attacker's own. */
function sourceTokenFor(actor, sourceMessage, scene) {
  const speaker = sourceMessage?.speaker;
  if (speaker?.token && (!scene || speaker.scene === scene.id)) return uuidOf(scene?.tokens?.get?.(speaker.token));
  const own = tokenOnViewedScene(actor);
  return uuidOf(own);
}

/**
 * The entries of the box with their tokens and per-degree moves: one per target of the attack card (the user's targets when
 * the damage card answers none), each judged for a Fail, a Major Fail and a Critical Fail, with the target's reduction.
 */
function forcedMoveEntriesWithTokens(actor, rollContext, sourceMessageId) {
  const sourceMessage = amazingSourceMessage(sourceMessageId);
  const targets = boxTargets(sourceMessage);
  const card = serializeRollContext(rollContext);
  const isCrit = Boolean(rollContext.isCrit);
  if (targets.length === 0) {
    const perDegree = Object.fromEntries(FORCED_MOVE_DEGREES.map((degree) => {
      const aimed = { ...retargetContext(card, { attacker: actor, isCrit, evadeDegree: degree }), item: rollContext.item, skill: rollContext.skill, actor, extraSources: rollContext.extraSources };
      return [degree, collectForcedMoves(actor, aimed)];
    }));
    return [{ target: null, targetTokenUuid: null, source: actor.name, sourceTokenUuid: null, immovable: false, resist: { feet: 0, labels: [] }, moves: mergeByDegree(perDegree) }];
  }
  return targets.map(({ actor: targetActor, token, name }) => {
    const amazingOn = !isCrit && amazingSuccessFor(sourceMessage, targetActor).amazing;
    const perDegree = {};
    for (const degree of FORCED_MOVE_DEGREES) {
      const aimed = { ...retargetContext(card, { other: targetActor, attacker: actor, isCrit, isAmazing: amazingOn, evadeDegree: degree }), item: rollContext.item, skill: rollContext.skill, actor, extraSources: rollContext.extraSources };
      perDegree[degree] = collectForcedMoves(actor, aimed);
    }
    const { defenseContext } = targetDamageContexts({ targetActor, attackerActor: actor, rollContext: card, isCrit, amazingOn, targetRows: [], clickTargets: null, parts: [] });
    return {
      target: name,
      targetTokenUuid: uuidOf(token),
      source: actor.name,
      sourceTokenUuid: sourceTokenFor(actor, sourceMessage, token?.parent ?? null),
      immovable: hasRuleFlag(targetActor, RULE_FLAGS.immovable),
      resist: collectForcedMoveResist(targetActor, defenseContext),
      moves: mergeByDegree(perDegree)
    };
  });
}

/**
 * The card box for a damage roll, '' when the attacker carries no forced movement (the card is then unchanged).
 * @param {Actor} actor the attacker
 * @param {object} rollContext the damage roll's context
 * @param {{ sourceMessageId?: string|null }} [opts] the attack card this damage answers
 * @returns {string} HTML
 */
export function forcedMoveCardHtml(actor, rollContext, { sourceMessageId = null } = {}) {
  // No forced-movement row on the attacker: the card is unchanged and no target is read.
  if (!hasForcedMoveRows(actor, rollContext)) return '';
  return forcedMoveBoxHtmlWithButtons(forcedMoveEntriesWithTokens(actor, rollContext, sourceMessageId));
}

/**
 * The farthest the attacker's own rows could move a target one way (`push`, `pull` or `slide`), at any Evade degree: the GM's
 * bound on a card button's feet, read from the attacker's documents (each of its items tried as the roll's item) and not from
 * the card. 0 when the attacker carries no such row.
 * @param {Actor} attacker
 * @param {object|string|null} rawContext the card's `data-roll-context`
 * @param {string} kind
 * @returns {number}
 */
export function forcedMoveCapFeet(attacker, rawContext, kind) {
  const card = parseRollContext(rawContext);
  if (!attacker || !card) return 0;
  const carriers = [null, ...(attacker.items ?? [])];
  let cap = 0;
  for (const item of carriers) {
    for (const degree of FORCED_MOVE_DEGREES) {
      const aimed = { ...retargetContext(card, { attacker, isCrit: card.isCrit, evadeDegree: degree }), item, skill: null, actor: attacker };
      for (const move of collectForcedMoves(attacker, aimed)) if (move.kind === kind) cap = Math.max(cap, Number(move.feet) || 0);
    }
  }
  return cap;
}
