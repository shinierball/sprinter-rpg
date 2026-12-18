/**
 * Declared mob attacks on the Combat.
 *
 * Step 1: a mob's auto-hit card is recorded as a declaration (`declareAttack`).
 * Step 2: a target's Evade (`recordDeclaredEvade`), a Taunt (redirect) or a Catcher (intercept)
 *         (`recordDeclaredInterception`) change it. Players reach these writes through the GM relay.
 * Step 3: `resolveDeclaredAttacks` rolls each open declaration's damage card and applies it to the targets the attack
 *         now lands on, through the damage card's own apply (the Evade link, riders, undo and the index all apply).
 *
 * The record never holds a number from a relay payload: the GM rebuilds the declaration from its copy of the attack
 * message and each Evade from its copy of the Evade message. 3.19 drives these from its five-step round.
 */
import { combatOfDeclaration } from '../utils/combat/combat-of-declaration.mjs';
import { registerRelayAction, requestRelay, isNoGmReason } from '../utils/gm-relay.mjs';
import { runKeyed } from '../utils/keyed-queue.mjs';
import { resolveActorByUuid } from '../utils/actor-uuid.mjs';
import { findInterceptionFor, interceptionOf } from '../utils/combat/interrupts.mjs';
import { readEvadeRecord, findEvadeFor, appliedBeforeEvade } from '../utils/attack/evade-link.mjs';
import { isMobSide } from '../utils/combat/combat-sides.mjs';
import { confirmRuleBreak, isRuleBreak } from '../utils/rule-break.mjs';
import { messageAuthorId, parseMessageContent, applyCardEffect, isAuthoredByGmOrOwnerOf } from '../chat/chat-relay.mjs';
import { getDamageApplications } from '../chat/damage-applications.mjs';
import { hasEvadeAction } from './combat/action-ledger.mjs';
import { isTrustedEvade } from './actor/evade-aftermath.mjs';
import { splashAdvantageFor } from './actor/splash-advantage.mjs';
import { combatantOfActor } from './combat/combatants.mjs';
import {
  declaredAttacksOf, declaredAttackPath, DECLARATION_STATUS, TARGET_VIA, SKIP_REASONS,
  declarationFromMessage, listDeclarations, sanitizeDeclaration, findDeclarationTarget, evadeSummaryOf,
  isDeclarationId, mobAttackText, declaredRunKey
} from '../utils/combat/declared-attacks.mjs';
import { attackCardOf, attackerUuidOf, targetResultsOf } from '../utils/combat/card-flags.mjs';

/** The share of an Area Attack's damage its Splash deals (core p. 83). */
const SPLASH_DAMAGE_FACTOR = 0.5;

/** Relay action for every declaration write; `payload.op` names the write. */
export const DECLARED_ATTACK_RELAY = 'declaredAttack';

function toArray(collection) {
  if (!collection) return [];
  if (Array.isArray(collection)) return collection;
  if (Array.isArray(collection.contents)) return collection.contents;
  return Array.from(collection.values?.() ?? collection);
}

function findCombatById(id) {
  const combats = globalThis.game?.combats;
  if (combats && id) {
    const found = typeof combats.get === 'function' ? combats.get(id) : toArray(combats).find(c => c?.id === id);
    if (found) return found;
  }
  const active = globalThis.game?.combat;
  return active && (!id || active.id === id) ? active : null;
}

export function messageById(id) {
  const messages = globalThis.game?.messages;
  if (!messages || !id) return null;
  if (typeof messages.get === 'function') return messages.get(id) ?? null;
  return toArray(messages).find(m => m?.id === id) ?? null;
}

const owns = (user, actor) => Boolean(user?.isGM || actor?.testUserPermission?.(user, 'OWNER'));

/**
 * Whether `message` is a mob's attack card the GM may declare and resolve (3.56c, A-S1): an auto-hit card naming an
 * attacker that is on the mob side, written by a GM or by an owner of that attacker.
 * @returns {{ ok: true, attacker: object, message: object }|{ ok: false, reason: string }}
 */
export function verifyMobAttackMessage(message) {
  const flags = attackCardOf(message);
  if (!message || flags?.isAutoHit !== true) return { ok: false, reason: 'not-attack' };
  const attacker = resolveActorByUuid(attackerUuidOf(message));
  if (!attacker) return { ok: false, reason: 'no-attacker' };
  if (!isMobSide({ actor: attacker, token: attacker.token })) return { ok: false, reason: 'not-mob' };
  if (!isAuthoredByGmOrOwnerOf(message, attacker)) return { ok: false, reason: 'bad-author' };
  return { ok: true, attacker, message };
}

// -- GM-side writes ---------------------------------------------------------------------------------------------

async function writeDeclaration(combat, message) {
  const record = declarationFromMessage(message, { round: Number(combat.round) || 0 });
  if (!record) return null;
  if (combat.getDeclaredAttack(record.messageId)) return combat.getDeclaredAttack(record.messageId);
  await combat.update({ [declaredAttackPath(record.messageId)]: record });
  return combat.getDeclaredAttack(record.messageId);
}

async function writeEvade(combat, { declarationId, evadeMessage, ruleBreak }) {
  const decl = combat.getDeclaredAttack(declarationId);
  const record = readEvadeRecord(evadeMessage);
  if (!decl || !record || record.attackMessageId !== declarationId) return null;
  const target = findDeclarationTarget(decl, { uuid: record.evaderUuid });
  if (!target) return null;
  const broke = ruleBreak === true || isRuleBreak(evadeMessage);
  const evade = evadeSummaryOf(record, { ruleBreak: broke });
  await combat.update({ [`${declaredAttackPath(declarationId)}.targets.${target.key}.evade`]: evade });
  return { declarationId, targetKey: target.key, evade };
}

async function writeInterception(combat, { declarationId, fromUuid, fromActorId, fromTokenId, toUuid, mode, ruleBreak }) {
  const decl = combat.getDeclaredAttack(declarationId);
  const interrupter = resolveActorByUuid(toUuid);
  if (!decl || !interrupter || !Object.values(TARGET_VIA).includes(mode)) return null;
  const target = findDeclarationTarget(decl, { uuid: fromUuid, actorId: fromActorId, tokenId: fromTokenId });
  if (!target || target.uuid === interrupter.uuid) return null;
  const entry = {
    uuid: interrupter.uuid,
    actorId: interrupter.id ?? null,
    tokenId: interrupter.token?.id ?? null,
    name: String(interrupter.name ?? ''),
    originalUuid: target.originalUuid,
    originalName: target.originalName,
    via: mode,
    interrupterUuid: interrupter.uuid,
    ruleBreak: ruleBreak === true || target.ruleBreak,
    // The new defender has not Evaded yet (a Taunt) or takes the un-evaded hit (a Catcher).
    evade: null
  };
  await combat.update({ [`${declaredAttackPath(declarationId)}.targets.${target.key}`]: entry });
  return { declarationId, targetKey: target.key, mode, toUuid: interrupter.uuid };
}

/**
 * 10.72: the ally takes the hit (declares no Evade), which opens the Catcher gate. Written only on an open declaration's
 * entry that is still the ally's, has no Evade and has not taken the hit yet; anything else writes nothing.
 */
async function writeTookHit(combat, { declarationId, uuid, actorId, tokenId }) {
  const decl = combat.getDeclaredAttack(declarationId);
  if (!decl || decl.status !== DECLARATION_STATUS.DECLARED) return null;
  const target = findDeclarationTarget(decl, { uuid, actorId, tokenId });
  if (!target || target.via || target.evade || target.tookHit) return null;
  await combat.update({ [`${declaredAttackPath(declarationId)}.targets.${target.key}.tookHit`]: true });
  return { declarationId, targetKey: target.key, tookHit: true };
}

/**
 * The interrupt card that justifies moving declaration `payload.declarationId` onto `payload.toUuid`: a Taunt or Catcher card
 * for that attack and interrupter, written by a GM or an owner of the interrupter (the `evade` op's rule).
 * @returns {{ message: object, record: object }|null}
 */
function trustedInterruptCard(payload) {
  const interrupterUuid = typeof payload?.toUuid === 'string' ? payload.toUuid : '';
  const record = findInterceptionFor(globalThis.game?.messages, {
    attackMessageId: payload?.declarationId,
    interrupterUuid,
    isTrusted: (message) => isAuthoredByGmOrOwnerOf(message, resolveActorByUuid(interrupterUuid))
  });
  const message = record ? messageById(record.messageId) : null;
  return message ? { message, record } : null;
}

/**
 * A trusted card that names whom it was caught from (a catch card, 10.72) justifies moving only that ally's entry. A card with no
 * such name (a Taunt, a card from before the flag) is not narrowed.
 */
function cardNamesAlly(card, payload) {
  if (!card) return false;
  const from = interceptionOf(card.message)?.fromActorUuid;
  if (typeof from !== 'string' || !from) return true;
  if (payload.fromUuid) return payload.fromUuid === from;
  const actor = resolveActorByUuid(from);
  return Boolean(actor && payload.fromActorId && payload.fromActorId === actor.id);
}

/** Each relayed op: `authorize(payload, user)` on the GM, then `apply(payload, user)`. */
const DECLARATION_OPS = {
  declare: {
    authorize(payload, user) {
      const message = messageById(payload?.messageId);
      const attacker = resolveActorByUuid(attackerUuidOf(message));
      return Boolean(message && attacker && owns(user, attacker) && verifyMobAttackMessage(message).ok);
    },
    apply: (combat, payload) => writeDeclaration(combat, messageById(payload.messageId))
  },
  evade: {
    authorize(payload, user) {
      const message = messageById(payload?.evadeMessageId);
      const record = readEvadeRecord(message);
      const evader = resolveActorByUuid(record?.evaderUuid);
      if (!record || !evader) return false;
      // The Evade must be the requester's own roll (or the GM's) for an actor they own.
      return Boolean(user?.isGM || (messageAuthorId(message) === user?.id && owns(user, evader)));
    },
    apply: (combat, payload) => writeEvade(combat, {
      declarationId: payload.declarationId, evadeMessage: messageById(payload.evadeMessageId), ruleBreak: payload.ruleBreak === true
    })
  },
  intercept: {
    // The interrupt card the interrupter's own client posted is the proof: its mode and Rule Break are read from it, not from the request.
    authorize: (payload, user) => owns(user, resolveActorByUuid(payload?.toUuid)) && cardNamesAlly(trustedInterruptCard(payload), payload),
    apply: (combat, payload) => {
      const card = trustedInterruptCard(payload);
      return card ? writeInterception(combat, { ...payload, mode: card.record.mode, ruleBreak: isRuleBreak(card.message) }) : null;
    }
  },
  'take-hit': {
    // The requester owns the actor of the entry the declaration holds for the ally (found by the GM, never by a name in the request), or is the GM.
    authorize(payload, user) {
      const decl = findCombatById(payload?.combatId)?.getDeclaredAttack(payload.declarationId);
      const entry = decl ? findDeclarationTarget(decl, { uuid: payload.uuid, actorId: payload.actorId, tokenId: payload.tokenId }) : null;
      return Boolean(entry && owns(user, resolveActorByUuid(entry.uuid)));
    },
    apply: (combat, payload) => writeTookHit(combat, payload)
  }
};

registerRelayAction(DECLARED_ATTACK_RELAY, {
  authorize(payload, user) {
    const op = DECLARATION_OPS[payload?.op];
    if (!op || !findCombatById(payload?.combatId)) return false;
    if (payload.op !== 'declare' && !isDeclarationId(payload.declarationId)) return false;
    return op.authorize(payload, user);
  },
  async apply(payload, user) {
    const combat = findCombatById(payload.combatId);
    if (!combat) throw new Error(`Combat ${payload.combatId} not found.`);
    return DECLARATION_OPS[payload.op].apply(combat, payload, user);
  }
});

/** Send one op through the relay (direct on the GM); null when no GM could record it. */
async function relayOp(combat, op, data) {
  const res = await requestRelay(DECLARED_ATTACK_RELAY, { op, combatId: combat.id, ...data });
  if (!res.ok) {
    if (!isNoGmReason(res.reason)) console.warn(`Sprinter RPG | The GM did not record the declared attack (${op}).`);
    return null;
  }
  return res.result ?? null;
}

// -- Step 3 resolution ------------------------------------------------------------------------------------------

/** The first element with `data-action === action` in parsed message content. */
function actionButton(doc, actions) {
  return [...doc.querySelectorAll('[data-action]')].find(b => actions.includes(b.dataset.action)) ?? null;
}

async function resolveOne(combat, decl, { ruleBreak }) {
  // Dynamic: the chat action modules import combat-metrics and the actor document graph.
  const { parseApplyDamage } = await import('../chat/actions/apply-damage.mjs');
  const { handleRollItemDamage, handleRollSpellDamage } = await import('../chat/actions/roll-damage.mjs');
  const messages = globalThis.game?.messages;
  const attackMessage = messageById(decl.messageId);

  // The GM checks the stored attack message, not the declaration: it must still be the mob's attack, the listed targets
  // must be the attack's targets (or a redirect of one), and the damage button must be the attacker's own.
  const trust = verifyMobAttackMessage(attackMessage);
  const cardRows = targetResultsOf(attackMessage) ?? [];
  const attackTargets = new Set(cardRows.map(tr => tr?.actorUuid));
  // An NPC target the card's comparison marked a miss (core p. 83) takes nothing; read from the stored card, never the declaration.
  const missedByCard = new Set(cardRows.filter(tr => (tr?.npcVsNpc || tr?.areaJudged) && tr.isHit === false).map(tr => tr.actorUuid));
  const rollButton = attackMessage?.content
    ? actionButton(parseMessageContent(attackMessage.content), ['crawlerRollItemDamage', 'crawlerRollSpellDamage'])
    : null;
  const trusted = trust.ok
    && trust.attacker.uuid === decl.attackerUuid
    && decl.targets.every(t => attackTargets.has(t.originalUuid))
    && rollButton?.dataset.actorUuid === trust.attacker.uuid;

  const results = [];
  const toApply = [];
  for (const t of decl.targets) {
    const actor = resolveActorByUuid(t.uuid);
    const row = { uuid: t.uuid, name: t.name, damage: 0, skipped: null };
    if (!trusted) {
      results.push({ ...row, skipped: SKIP_REASONS.UNTRUSTED });
      continue;
    }
    if (!actor) {
      results.push({ ...row, skipped: SKIP_REASONS.MISSING });
      continue;
    }
    if (t.uuid === t.originalUuid && missedByCard.has(t.uuid)) {
      results.push({ ...row, skipped: SKIP_REASONS.MISSED });
      continue;
    }
    const evade = findEvadeFor(messages, { attackMessageId: decl.messageId, targetUuid: t.uuid, isTrusted: isTrustedEvade });
    if (evade && evade.multiplier === 0) {
      results.push({ ...row, skipped: SKIP_REASONS.EVADED });
      continue;
    }
    // Damage from this attack already applied by hand (the card's own buttons) is never applied twice.
    if (appliedBeforeEvade(messages, { attackMessageId: decl.messageId, evaderUuid: t.uuid, getApplications: getDamageApplications })) {
      results.push({ ...row, skipped: SKIP_REASONS.APPLIED_BEFORE });
      continue;
    }
    // Where the attack found its victim: a Taunt or a Catcher takes the hit as it was coming, so the first target's place counts
    const { standing } = splashAdvantageFor({ attackCard: attackMessage, evader: resolveActorByUuid(t.originalUuid) ?? actor });
    toApply.push({ actor, row, inSplash: standing === 'splash' });
  }

  let damageMessageId = null;
  if (toApply.length && rollButton) {
    const roll = rollButton?.dataset.action === 'crawlerRollSpellDamage' ? handleRollSpellDamage : handleRollItemDamage;
    const damageMessage = await roll(null, rollButton, attackMessage);
    damageMessageId = typeof damageMessage?.id === 'string' ? damageMessage.id : null;
    const applyButton = damageMessage?.content ? actionButton(parseMessageContent(damageMessage.content), ['crawlerApplyDamage']) : null;
    const params = applyButton ? parseApplyDamage(applyButton) : null;
    if (params) {
      // Those in the Splash take half (core p. 83), before their own Evade halves it again
      const targetFactors = Object.fromEntries(toApply.filter(e => e.inSplash).map(e => [e.actor.uuid, SPLASH_DAMAGE_FACTOR]));
      const { results: applied } = await applyCardEffect('crawlerApplyDamage', {
        message: damageMessage, button: applyButton, params: { ...params, targetFactors }, targets: toApply.map(e => e.actor)
      });
      for (const e of toApply) {
        const hit = applied.find(r => r?.targetUuid === e.actor.uuid);
        e.row.damage = Number(hit?.actualDamage) || 0;
      }
    }
  }
  results.push(...toApply.map(e => e.row));

  const resolution = { at: Date.now(), damageMessageId, ruleBreak: ruleBreak === true, results };
  await combat.update({
    [`${declaredAttackPath(decl.messageId)}.status`]: DECLARATION_STATUS.RESOLVED,
    [`${declaredAttackPath(decl.messageId)}.resolution`]: resolution,
    ...(ruleBreak ? { [`${declaredAttackPath(decl.messageId)}.ruleBreak`]: true } : {})
  });
  return combat.getDeclaredAttack(decl.messageId);
}

/** The open declarations a resolve would take: `ids` when given, else the round's (default: the current one). */
export function openDeclarationsOf(combat, { ids = null, round } = {}) {
  const wanted = Array.isArray(ids) ? ids.filter(isDeclarationId) : null;
  return combat.getDeclaredAttacks({ round: wanted ? null : round, status: DECLARATION_STATUS.DECLARED })
    .filter(d => !wanted || wanted.includes(d.messageId));
}

/**
 * Step 3, once: the loop runs on the combat's declared-attack
 * queue and re-reads each declaration inside it, so a second overlapping call finds it resolved and does nothing.
 */
async function resolveDeclaredAttacksOnce(combat, { ids = null, round, ruleBreak = false, lastCallDone = false } = {}) {
  if (globalThis.game?.user && !globalThis.game.user.isGM) {
    globalThis.ui?.notifications?.warn?.(mobAttackText('COG.MobAttack.GmOnly'));
    return { resolved: [], ruleBreak: false, refused: 'gm-only' };
  }
  const open = openDeclarationsOf(combat, { ids, round });
  if (!open.length) return { resolved: [], ruleBreak: false };

  // The GM's last call comes before the hits land. The step advance made its own. With nothing to catch there is no
  // call and no await, so this resolve takes its turn on the queue before a Clean Up asked after it.
  if (!lastCallDone && combat.catcherLastCallNeeded?.({ ids, round }) !== false) {
    const call = await combat.catcherLastCall({ ids, round });
    if (!call.answered) return { resolved: [], ruleBreak: false, refused: 'last-call' };
  }

  let broke = ruleBreak === true;
  if (!broke && typeof combat._interruptWindowOpen === 'function' && combat._interruptWindowOpen()) {
    const verdict = await confirmRuleBreak({
      title: mobAttackText('COG.MobAttack.RuleBreakTitle'),
      message: mobAttackText('COG.MobAttack.ResolvePending', { step: combat.currentStep })
    });
    if (!verdict.confirmed) return { resolved: [], ruleBreak: false, refused: verdict.refusal };
    broke = true;
  }

  const resolved = await runKeyed(declaredRunKey(combat), async () => {
    const done = [];
    for (const listed of open) {
      const decl = combat.getDeclaredAttack(listed.messageId);
      if (decl?.status !== DECLARATION_STATUS.DECLARED) continue;
      done.push(await resolveOne(combat, decl, { ruleBreak: broke }));
    }
    return done;
  });
  if (resolved.length) globalThis.ui?.notifications?.info?.(mobAttackText('COG.MobAttack.ResolvedCount', { count: resolved.length }));
  return { resolved, ruleBreak: broke };
}

/**
 * COGCombat methods (assigned onto its prototype by combat.mjs).
 */
export const combatDeclarationsMixin = {
  /**
   * The declared mob attacks, oldest first.
   * @param {{ round?: number|null, status?: string|null }} [filter] round defaults to the current round; null = all
   * @returns {object[]}
   */
  getDeclaredAttacks({ round, status = null } = {}) {
    const flag = declaredAttacksOf(this);
    return listDeclarations(flag, { round: round === undefined ? Number(this.round) || 0 : round, status });
  },

  /** One declaration by its attack message id, or null. */
  getDeclaredAttack(declarationId) {
    if (!isDeclarationId(declarationId)) return null;
    const flag = declaredAttacksOf(this);
    return sanitizeDeclaration(flag?.[declarationId]);
  },

  /**
   * Step 1: record a mob's auto-hit card as a declaration. The GM rebuilds it from its copy of the message.
   * @param {object} message the attack ChatMessage
   * @returns {Promise<object|null>} the declaration
   */
  async declareAttack(message) {
    if (!isDeclarationId(message?.id)) return null;
    if (globalThis.game?.user?.isGM) return writeDeclaration(this, message);
    const res = await relayOp(this, 'declare', { messageId: message.id });
    return res ? sanitizeDeclaration(res) ?? this.getDeclaredAttack(message.id) : null;
  },

  /**
   * Step 2: record a target's Evade roll on its declaration. Read back from the Evade message by the GM.
   * @param {{ declarationId: string, evadeMessage: object, ruleBreak?: boolean }} p
   */
  async recordDeclaredEvade({ declarationId, evadeMessage, ruleBreak = false } = {}) {
    if (!this.getDeclaredAttack(declarationId) || !evadeMessage?.id) return null;
    if (globalThis.game?.user?.isGM) return writeEvade(this, { declarationId, evadeMessage, ruleBreak });
    return relayOp(this, 'evade', { declarationId, evadeMessageId: evadeMessage.id, ruleBreak: ruleBreak === true });
  },

  /**
   * Step 2: a Taunt (`redirect`) or a Catcher (`intercept`) moves a target entry to the interrupter.
   * @param {{ declarationId: string, fromUuid?: string, fromActorId?: string, fromTokenId?: string, toUuid: string, mode: string, ruleBreak?: boolean }} p
   */
  async recordDeclaredInterception(p = {}) {
    if (!this.getDeclaredAttack(p.declarationId)) return null;
    const payload = {
      declarationId: p.declarationId,
      fromUuid: p.fromUuid ?? null,
      fromActorId: p.fromActorId ?? null,
      fromTokenId: p.fromTokenId ?? null,
      toUuid: p.toUuid,
      mode: p.mode,
      ruleBreak: p.ruleBreak === true
    };
    if (globalThis.game?.user?.isGM) return writeInterception(this, payload);
    return relayOp(this, 'intercept', payload);
  },

  /**
   * Step 2 (10.72): the ally takes the hit and declares no Evade, which opens the Catcher's offer. Written by the GM.
   * @param {{ declarationId: string, uuid?: string|null, actorId?: string|null, tokenId?: string|null }} p
   */
  async recordTookHit({ declarationId, uuid = null, actorId = null, tokenId = null } = {}) {
    if (!this.getDeclaredAttack(declarationId)) return null;
    const payload = { declarationId, uuid, actorId, tokenId };
    if (globalThis.game?.user?.isGM) return writeTookHit(this, payload);
    return relayOp(this, 'take-hit', payload);
  },

  /**
   * Step 3: resolve the open declarations. Each one's damage card is rolled from its attack card and applied to the
   * targets the attack now lands on; a target whose Evade avoided it, or who already took this attack's damage, is
   * skipped. Resolving while the Interrupt window is still open (before Step 3) asks for a Rule Break.
   * GM only.
   * @param {{ ids?: string[]|null, round?: number|null, ruleBreak?: boolean }} [opts] ids default to every open
   *   declaration of `round` (default: the current round)
   * @returns {Promise<{ resolved: object[], ruleBreak: boolean, refused?: string }>}
   */
  async resolveDeclaredAttacks(opts = {}) {
    return resolveDeclaredAttacksOnce(this, opts);
  }
};

// -- Callers outside the Combat ---------------------------------------------------------------------------------

/** The active, started combat that has `actor` as a combatant, or null. */
export function activeCombatFor(actor) {
  const combat = globalThis.game?.combat;
  if (!combat || typeof combat.declareAttack !== 'function' || !(Number(combat.round) >= 1)) return null;
  return combatantOfActor(combat, actor) ? combat : null;
}

/**
 * Step 1 from a mob's auto-hit card: declare it when the mob is in the active combat. Never throws (the card stands).
 * @returns {Promise<object|null>}
 */
export async function declareMobAttack(attacker, message) {
  const combat = activeCombatFor(attacker);
  if (!combat || !message?.id) return null;
  try {
    return await combat.declareAttack(message);
  } catch (err) {
    console.error('Sprinter RPG | Could not declare the mob attack:', err);
    return null;
  }
}

/**
 * The combat an Evade spends its Action in: the active combat when it holds declaration `attackMessageId` or has started
 * (a rolled attack, or the sheet's Evade with no attack). Null outside combat.
 * @param {string|null} attackMessageId
 */
function evadeCombat(attackMessageId) {
  const combat = globalThis.game?.combat;
  if (!combat) return null;
  if (combat.getDeclaredAttack?.(attackMessageId)) return combat;
  return (combat.started ?? Number(combat.round) >= 1) ? combat : null;
}

/**
 * True when `evader` already spent the Evade Action this round in the active combat (see `evadeCombat`). False with no
 * combat or an evader who is not a combatant.
 * @param {object} evader
 * @param {string|null} attackMessageId
 */
export function evadeCoveredFor(evader, attackMessageId) {
  const combat = evadeCombat(attackMessageId);
  const c = combat ? combatantOfActor(combat, evader) : null;
  return Boolean(c) && hasEvadeAction(combat, c);
}

/**
 * Step 2 from an Evade roll: spend the evader's Evade Action in the active combat (9.17: the first Evade of the round
 * records the slot, on a declared attack, a rolled one or none) and, on a declared attack, record the Evade on the
 * declaration. Outside combat nothing is recorded.
 * @param {object} evader
 * @param {object} evadeMessage the posted Evade message
 * @param {string|null} attackMessageId
 * @param {{ ruleBreak?: boolean, interrupt?: object }} [opts] `interrupt` is the Evade action entry to record
 * @returns {Promise<object|null>} the declaration's record; null when declined, failed or not on a declared attack
 */
export async function recordEvade(evader, evadeMessage, attackMessageId, { ruleBreak = false, interrupt = null } = {}) {
  const combat = evadeCombat(attackMessageId);
  if (!combat) return null;
  try {
    const c = combatantOfActor(combat, evader);
    // One Evade Action covers the round (9.17): a covered crawler records no second slot.
    if (c && interrupt && typeof combat.recordInterruptAction === 'function' && !hasEvadeAction(combat, c)) {
      const recorded = await combat.recordInterruptAction(c, interrupt, { type: interrupt.id, ruleBreak });
      if (recorded?.declined) return null;
    }
    if (!combat.getDeclaredAttack?.(attackMessageId)) return null;
    return await combat.recordDeclaredEvade({ declarationId: attackMessageId, evadeMessage, ruleBreak });
  } catch (err) {
    console.error('Sprinter RPG | Could not record the Evade:', err);
    return null;
  }
}

/**
 * Step 2 from a Taunt or Catcher on a declared attack: move the target entry to the interrupter.
 * @param {object|null} interception `resolveInterception`'s result
 * @param {object|null} attackContext the interrupt button's attack context
 */
export async function recordInterceptionOnDeclaration(interception, attackContext) {
  const id = attackContext?.attackMessageId;
  const combat = combatOfDeclaration(id, attackContext?.combatId);
  if (!interception || !id || !combat) return null;
  try {
    const done = await combat.recordDeclaredInterception({
      declarationId: id,
      fromUuid: attackContext.defenderUuid ?? null,
      fromActorId: attackContext.defenderId ?? null,
      fromTokenId: attackContext.defenderTokenId ?? null,
      toUuid: interception.toActorUuid,
      mode: interception.mode,
      ruleBreak: attackContext.ruleBreak === true
    });
    // The card is already posted, so a refused or unrelayed write leaves a card saying one thing and a declaration saying another.
    if (!done) globalThis.ui?.notifications?.warn?.('Sprinter RPG | The declared attack was not moved: the GM did not record it, or the hit is no longer open. The hit stays with its original target.');
    return done;
  } catch (err) {
    console.error('Sprinter RPG | Could not record the interrupt on the declared attack:', err);
    return null;
  }
}

export { combatOfDeclaration };
