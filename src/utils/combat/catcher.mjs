/**
 * The Catcher gate: a Catcher takes only a hit that got through, that is after the
 * ally's chance to Evade is over. Pure rules over the sanitised declaration and the chat log:
 * which gate one (declared attack, ally) pair is at, what a Catcher click must ask, and which card records a catch.
 */
import { DECLARATION_STATUS, TARGET_VIA, findDeclarationTarget } from './declared-attacks.mjs';
import { MAX_EVADE_SCAN } from '../attack/evade-link.mjs';
import { messageList } from '../card/recent-cards.mjs';
import { interceptionOf } from './interrupts.mjs';
import { isRuleBreak } from '../rule-break.mjs';

/** Did this Evade keep the hit from landing in full (avoided it, or took it down to half)? */
const evadeAvoids = (evade) => evade.outcome === 'avoided' || evade.multiplier < 1;

/**
 * The gate of one (declared attack, ally) pair.
 * - `open`: the hit got through (the ally's Evade failed, or the ally took the hit).
 * - `early`: the ally has neither Evaded nor taken the hit yet.
 * - `evaded`: the ally's latest Evade avoided it.
 * - `closed`: resolved, or the ally is no longer that attack's target (taunted away, or caught already).
 */
export const CATCH_GATE = Object.freeze({ OPEN: 'open', EARLY: 'early', EVADED: 'evaded', CLOSED: 'closed' });

/**
 * @param {object|null} declaration a sanitised declaration
 * @param {{ uuid?: string|null, actorId?: string|null, tokenId?: string|null }} ally who the attack was aimed at
 * @returns {string} a `CATCH_GATE` value
 */
export function catchGate(declaration, { uuid = null, actorId = null, tokenId = null } = {}) {
  if (!declaration || declaration.status === DECLARATION_STATUS.RESOLVED) return CATCH_GATE.CLOSED;
  const entry = findDeclarationTarget(declaration, { uuid, actorId, tokenId });
  if (!entry || entry.via) return CATCH_GATE.CLOSED;
  // An Area Attack is never a direct hit (the Catcher's `not_vs_area`), so a catch of one is always the Rule Break ask.
  if (declaration.isArea === true) return CATCH_GATE.EVADED;
  // An Evade recorded after "Take the hit" decides (the ally changed their mind). Anything short of a full hit
  // (avoided, or a half-damage area Evade) did not get through.
  if (entry.evade) return evadeAvoids(entry.evade) ? CATCH_GATE.EVADED : CATCH_GATE.OPEN;
  return entry.tookHit === true ? CATCH_GATE.OPEN : CATCH_GATE.EARLY;
}

/** What a Catcher click asks before it catches. */
export const CATCH_ASK = Object.freeze({ EARLY: 'early', EVADED: 'evaded', NO_EVADE: 'no-evade' });

/**
 * What a Catcher click on an attack card must ask (the click table).
 * @param {{ declared: boolean, gate?: string|null, evade?: { multiplier: number }|null, pvp?: boolean, autoHit?: boolean }} p
 *   `declared`: the card is a declared mob attack; `gate`: its `catchGate` (declared only); `evade`: the ally's latest
 *   trusted Evade in the chat log (a card with no declaration); `pvp`: the ally's row is an Opposed (crawler against crawler) row;
 *   `autoHit`: the card is a mob's auto-hit card that was never declared (no started combat, no GM): gated as a declared one is
 *   (ruling 5135 c), reading the Evade from the chat log. No "Take the hit" can be recorded there, so an ally who Evaded nothing is `early`
 * @returns {{ ask: string|null, ruleBreak: boolean }} `ruleBreak`: confirming makes the catch a Rule Break
 */
export function catchRoute({ declared, gate = null, evade = null, pvp = false, autoHit = false } = {}) {
  if (declared) {
    if (gate === CATCH_GATE.EARLY) return { ask: CATCH_ASK.EARLY, ruleBreak: true };
    if (gate === CATCH_GATE.EVADED) return { ask: CATCH_ASK.EVADED, ruleBreak: true };
    return { ask: null, ruleBreak: false };
  }
  // An undeclared mob auto-hit card: gated like a declared one, by the ally's trusted Evade in the log.
  if (autoHit && !pvp) {
    if (!evade) return { ask: CATCH_ASK.EARLY, ruleBreak: true };
    return evade.multiplier < 1 ? { ask: CATCH_ASK.EVADED, ruleBreak: true } : { ask: null, ruleBreak: false };
  }
  // Any other card with no declaration: only a crawler's Opposed row can wait for an Evade; any other row is already a hit.
  if (!pvp) return { ask: null, ruleBreak: false };
  if (!evade) return { ask: CATCH_ASK.NO_EVADE, ruleBreak: false };
  if (evade.multiplier < 1) return { ask: CATCH_ASK.EVADED, ruleBreak: true };
  return { ask: null, ruleBreak: false };
}

/**
 * The latest trusted catch record of an attack, read from the interrupt cards in the chat log: an `intercept` card the
 * Catcher posted (`caught: true`), for the asked ally (`fromUuid`) and / or catcher (`toUuid`). A Taunt record is not a catch.
 * @param {Array<object>|{ contents: object[] }} messages oldest first
 * @param {{ attackMessageId: string, fromUuid?: string|null, toUuid?: string|null, isTrusted?: (message: object, record: object) => boolean, declaration?: object|null }} query
 *   `declaration`: the attack's sanitised declaration, when it has one. It is the authority over the card: a card counts only while
 *   an entry the catcher holds (`via: 'intercept'`, `originalUuid` the ally) agrees with it (a second, losing click leaves a card and no entry)
 * @returns {{ messageId: string|null, fromUuid: string, toUuid: string, toName: string, ruleBreak: boolean }|null}
 */
export function findCatchOf(messages, { attackMessageId, fromUuid = null, toUuid = null, isTrusted = () => true, declaration = null } = {}) {
  if (typeof attackMessageId !== 'string' || !attackMessageId || (!fromUuid && !toUuid)) return null;
  const list = messageList(messages);
  for (let i = list.length - 1, scanned = 0; i >= 0 && scanned < MAX_EVADE_SCAN; i--, scanned++) {
    const message = list[i];
    if (message?.id === attackMessageId) break;
    const rec = interceptionOf(message);
    if (!rec || rec.mode !== 'intercept' || rec.caught !== true || rec.attackMessageId !== attackMessageId) continue;
    if (toUuid && rec.toActorUuid !== toUuid) continue;
    if (fromUuid && rec.fromActorUuid !== fromUuid) continue;
    if (declaration && !declaration.targets.some(t => t.via === TARGET_VIA.INTERCEPT && t.uuid === rec.toActorUuid && t.originalUuid === rec.fromActorUuid)) continue;
    const record = {
      messageId: message.id ?? null,
      fromUuid: typeof rec.fromActorUuid === 'string' ? rec.fromActorUuid : '',
      toUuid: typeof rec.toActorUuid === 'string' ? rec.toActorUuid : '',
      toName: typeof rec.toName === 'string' ? rec.toName : '',
      ruleBreak: isRuleBreak(message)
    };
    if (!isTrusted(message, record)) continue;
    return record;
  }
  return null;
}
