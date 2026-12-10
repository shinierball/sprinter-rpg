/**
 * The declared attacks aimed at one crawler: the action HUD's Incoming section and the tracker's rows share the
 * standing labels. Pure reads of the Combat's declarations; the Evade rolls live in chat/actions/evade-incoming.mjs.
 */
import { activeCombatFor, evadeCoveredFor } from '../combat-declarations.mjs';
import { DECLARATION_STATUS, TARGET_STATUS, TARGET_VIA, findDeclarationTarget, targetStatus } from '../../utils/combat/declared-attacks.mjs';
import { combatText } from '../../utils/combat/combat-round-text.mjs';
import { isMobSide } from '../../utils/combat/combat-sides.mjs';
import { isOutOfRangeOnMessage } from '../../utils/attack/attack-range.mjs';
import { actionHudText } from '../../utils/ui/action-hud-text.mjs';

/**
 * One target entry's standing as labels: the tracker's declaration rows and the incoming rows share it.
 * @param {object} target a sanitised declaration target
 * @param {object|null} declaration the declaration holding it
 * @returns {{ status: string, statusLabel: string, viaLabel: string }}
 */
export function targetStandingView(target, declaration = null) {
  const status = targetStatus(target, declaration);
  return {
    status,
    statusLabel: combatText(`COG.Combat.TargetStatus.${Object.values(TARGET_STATUS).includes(status) ? status : TARGET_STATUS.PENDING}`),
    viaLabel: target?.via === TARGET_VIA.REDIRECT ? combatText('COG.Combat.Redirected') : target?.via === TARGET_VIA.INTERCEPT ? combatText('COG.Combat.Intercepted') : ''
  };
}

/** The GM, or an owner of the actor. */
function mayEvadeFor(actor, user) {
  if (!user) return false;
  return user.isGM === true || actor?.testUserPermission?.(user, 'OWNER') === true;
}

/**
 * The open declared attacks of the current round aimed at `actor`.
 * @param {object} actor
 * @param {{ combat?: object|null, tokenId?: string|null, user?: object|null }} [opts] combat defaults to the active
 *   combat holding the actor; user to the current user
 * @returns {object|null} null when no started combat holds the actor or the actor is on the mob side
 */
export function incomingAttacksView(actor, { combat, tokenId = null, user } = {}) {
  const held = combat === undefined ? activeCombatFor(actor) : combat;
  if (!actor || !held || typeof held.getDeclaredAttacks !== 'function') return null;
  const token = tokenId ? globalThis.canvas?.scene?.tokens?.get?.(tokenId) ?? actor.token : actor.token;
  if (isMobSide({ actor, token })) return null;
  const who = user === undefined ? globalThis.game?.user : user;
  const mayEvade = mayEvadeFor(actor, who);
  const messages = globalThis.game?.messages;
  const rows = [];
  for (const decl of held.getDeclaredAttacks({ status: DECLARATION_STATUS.DECLARED })) {
    const target = findDeclarationTarget(decl, { uuid: actor.uuid, actorId: actor.id, tokenId });
    if (!target) continue;
    const standing = targetStandingView(target, decl);
    const card = messages?.get?.(decl.messageId) ?? null;
    const outOfRange = Boolean(card) && isOutOfRangeOnMessage(card, actor, tokenId);
    // A failed free Evade: a costed second one is not a Rule Break.
    const retry = target.evade?.free === true && standing.status === TARGET_STATUS.HIT;
    rows.push({
      declarationId: decl.messageId,
      attackerName: decl.attackerName,
      itemName: decl.itemName,
      isSpell: decl.isSpell,
      isArea: decl.isArea,
      evadeDC: decl.evadeDC,
      dcLabel: combatText('COG.Combat.EvadeDC', { dc: decl.evadeDC }),
      ...standing,
      outOfRange,
      retry,
      canEvade: mayEvade && (standing.status === TARGET_STATUS.PENDING || standing.status === TARGET_STATUS.TOOK_HIT || retry) && !outOfRange
    });
  }
  const eligibleIds = rows.filter(r => r.canEvade).map(r => r.declarationId);
  const count = eligibleIds.length;
  return {
    actorUuid: actor.uuid,
    combatId: held.id,
    round: Number(held.round) || 0,
    evadeCovered: evadeCoveredFor(actor, null),
    canEvade: mayEvade,
    rows,
    eligibleIds,
    evadeAll: { offered: mayEvade && count > 0, count, label: actionHudText('COG.ActionHud.EvadeAll', { count }) }
  };
}

/**
 * The current round's declarations whose attacker is `actor`, oldest first, each target with its standing. The attacker is
 * matched by uuid, so an unlinked token actor sees only its own.
 * @param {object} actor
 * @param {{ combat?: object|null }} [opts] combat defaults to the active combat holding the actor
 * @returns {{ round: number, rows: object[] }|null} null outside a started combat
 */
export function declaredByView(actor, { combat } = {}) {
  const held = combat === undefined ? activeCombatFor(actor) : combat;
  if (!actor || !held || typeof held.getDeclaredAttacks !== 'function') return null;
  const round = Number(held.round) || 0;
  if (round < 1) return null;
  const rows = held.getDeclaredAttacks({ round })
    .filter(decl => decl.attackerUuid === actor.uuid)
    .map(decl => ({
      declarationId: decl.messageId,
      itemName: decl.itemName,
      isSpell: decl.isSpell,
      resolved: decl.status === DECLARATION_STATUS.RESOLVED,
      targets: decl.targets.map(target => ({ name: target.name, ...targetStandingView(target, decl) }))
    }));
  return { round, rows };
}
