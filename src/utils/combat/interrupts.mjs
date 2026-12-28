/**
 * Pure interrupt offer selection, token geometry and interception resolution.
 * Imports only utils/data modules (never documents) so it cannot create an import cycle.
 *
 * Who is offered which interrupt is decided only by the interrupt's trigger tags
 * (see INTERRUPT_TRIGGERS in tag-mechanics.mjs); no ids, names or notes are read.
 */
import { isMobSide } from './combat-sides.mjs';
import { isCombatantOfActor, combatantActor } from '../../documents/combat/combatants.mjs';
import { hasRuleFlag, RULE_FLAGS } from '../tag/tag-behaviour.mjs';
import {
  getTagsOf, isOfferedOnAttack, isOfferedOnCheck, isOfferedOnMove, MOVE_EVENTS, OFFER_ROLES, isAreaTagSet
} from '../tag/tag-mechanics.mjs';
import { resolveActorByUuid } from '../actor-uuid.mjs';
import { bodyReachFeet } from '../attack/creature-reach.mjs';
import { attackHits, evaluateRollOutcome, isCriticalFailFace, isCriticalHitFace, COG_ROLL_OUTCOMES } from '../../documents/session/roll-outcomes.mjs';
import { effectiveCheck, getAssistSpec, assistOfferMatches } from '../roll/check-assists.mjs';
import { mobAttackText } from './declared-attacks.mjs';
import { readFlags } from '../flags.mjs';
import { MAX_EVADE_SCAN } from '../attack/evade-link.mjs';
import { escapeAttr } from '../escape-attr.mjs';
import { foldFloorAttr } from '../floor/mob-floor.mjs';
import { centreAtPosition } from './movement-position.mjs';

/** Largest "+N DR" an interrupt record can carry (a sanity cap on hand-entered numbers). */
const MAX_DR_BONUS = 1000;

/** Attack-card words for the degrees that have their own label, keyed by outcome id so the card and the id cannot drift apart. */
const ATTACK_OUTCOME_LABELS = Object.freeze({
  [COG_ROLL_OUTCOMES.AMAZING_SUCCESS]: 'Amazing Success'
});

/**
 * Outcome label rules for an attack total against a DC. The degree comes from `evaluateRollOutcome` (the one classifier,
 * so the card's words and the `outcome.*` tags agree); `outcomeId` is its result.
 * @returns {{ isHit: boolean, diff: number, outcome: string, outcomeId: string }}
 */
export function classifyAttackOutcome(total, dc, d20Face = null, naturals = null) {
  // A Natural 1 misses at any total and a Natural 20 hits at any total (the book's combat example).
  const isHit = attackHits(total, dc, d20Face, naturals);
  const diff = total - dc;
  const outcomeId = evaluateRollOutcome({ total, d20Result: d20Face, targetDC: dc, naturals });
  let outcome = isHit ? 'Hit' : 'Miss';
  if (isCriticalHitFace(d20Face, naturals)) {
    outcome = 'Critical Hit';
  } else if (isCriticalFailFace(d20Face, naturals)) {
    outcome = 'Critical Miss';
  } else if (diff >= 10) {
    outcome = ATTACK_OUTCOME_LABELS[COG_ROLL_OUTCOMES.AMAZING_SUCCESS];
  } else if (outcomeId === COG_ROLL_OUTCOMES.NEAR_MISS && !isHit) {
    outcome = 'Near Miss';
  } else if (diff <= -10) {
    outcome = 'Major Miss';
  }
  return { isHit, diff, outcome, outcomeId };
}

function toArray(collection) {
  if (!collection) return [];
  if (Array.isArray(collection)) return collection;
  if (Array.isArray(collection.contents)) return collection.contents;
  if (typeof collection.values === 'function') return Array.from(collection.values());
  return Array.from(collection);
}

function getPlaceables() {
  return toArray(globalThis.canvas?.tokens?.placeables);
}

function lookupActor(id) {
  if (!id) return null;
  return resolveActorByUuid(id) || (typeof globalThis.game?.actors?.get === 'function' ? globalThis.game.actors.get(id) : null);
}

/**
 * The actor of a combatant row in an interrupt scan: `combatantActor`, so an unlinked token's own actor wins and a
 * combatant whose token is gone does not resolve to the token's world actor.
 */
function combatantSide(c) {
  return combatantActor(c);
}

/**
 * Token placeable for an actor: by tokenId first, then combatant.token?.object,
 * then a canvas placeable whose actor id matches. Null if none.
 */
export function findActorToken(actor, { tokenId = null, combatant = null } = {}) {
  const placeables = getPlaceables();
  if (tokenId) {
    const byId = placeables.find(t => t?.id === tokenId || t?.document?.id === tokenId);
    if (byId) return byId;
  }
  const fromCombatant = combatant?.token?.object;
  if (fromCombatant) return fromCombatant;
  if (!actor) return null;
  return placeables.find(t => t?.actor?.uuid === actor.uuid) || null;
}

/** Feet between two token placeables (centres), or null when either is missing. */
export function measureTokenFeet(a, b) {
  const ca = a?.center;
  const cb = b?.center;
  if (!ca || !cb) return null;
  const grid = globalThis.canvas?.grid;
  if (typeof grid?.measurePath === 'function') {
    const d = grid.measurePath([ca, cb])?.distance;
    if (Number.isFinite(d)) return d;
  }
  if (typeof grid?.measureDistance === 'function') {
    const d = grid.measureDistance(ca, cb);
    if (Number.isFinite(d)) return d;
  }
  const size = Number(grid?.size) || 0;
  if (!size) return null;
  return Math.hypot(ca.x - cb.x, ca.y - cb.y) / size * sceneUnitFeet();
}

/** Scene feet per grid square (5 when the scene does not say). */
function sceneUnitFeet() {
  return Number(globalThis.canvas?.scene?.grid?.distance ?? globalThis.canvas?.dimensions?.distance) || 5;
}

/**
 * A token's footprint for the edge-to-edge measure: its centre in pixels and its width and height in grid squares.
 * Reads a placeable (`center`, `document.width/height`) or an object `footprintAt` made.
 */
function footprintOf(tok) {
  const center = tok?.center;
  if (!center) return null;
  const w = tok.footprint?.w ?? tok.document?.width ?? tok.width;
  const h = tok.footprint?.h ?? tok.document?.height ?? tok.height;
  return { center, w: Math.max(Number(w) || 1, 1), h: Math.max(Number(h) || 1, 1) };
}

/** A token document's footprint at a top-left pixel position (one centre helper: `centreAtPosition`). */
function footprintAt(tokenDoc, pos) {
  const size = Number(globalThis.canvas?.grid?.size) || 50;
  return {
    center: centreAtPosition(tokenDoc, pos, size),
    footprint: { w: Number(tokenDoc?.width) || 1, h: Number(tokenDoc?.height) || 1 }
  };
}

/** The nearest cell columns (or rows) of two spans `[lo, lo + len)` in squares: the facing cells, or a shared one when they overlap. */
function facingCells(loA, lenA, loB, lenB) {
  if (loB >= loA + lenA) return [loA + lenA - 1, loB];
  if (loA >= loB + lenB) return [loA, loB + lenB - 1];
  const shared = Math.max(loA, loB);
  return [shared, shared];
}

/**
 * Feet between two tokens edge to edge: the grid measure between the two nearest cells of their footprints, so
 * touching tokens of any size are one square (5 ft) apart and overlapping ones 0. Null when `measureTokenFeet` cannot tell.
 * @param {object} a a token placeable or a `footprintAt` result
 * @param {object} b
 */
export function tokenEdgeFeet(a, b) {
  const fa = footprintOf(a);
  const fb = footprintOf(b);
  if (!fa || !fb) return null;
  const size = Number(globalThis.canvas?.grid?.size) || 50;
  const lo = (f, axis, len) => (f.center[axis] - (len * size) / 2) / size;
  const [ax, bx] = facingCells(lo(fa, 'x', fa.w), fa.w, lo(fb, 'x', fb.w), fb.w);
  const [ay, by] = facingCells(lo(fa, 'y', fa.h), fa.h, lo(fb, 'y', fb.h), fb.h);
  const point = (col, row) => ({ center: { x: (col + 0.5) * size, y: (row + 0.5) * size } });
  return measureTokenFeet(point(ax, ay), point(bx, by));
}

function findCombatantFor(combatants, { tokenId = null, actor = null }) {
  if (tokenId) {
    const byToken = combatants.find(c => c?.tokenId === tokenId);
    if (byToken) return byToken;
  }
  // The shared rule: an unlinked token actor never takes a sibling token's combatant.
  return actor ? combatants.find(c => isCombatantOfActor(c, actor)) ?? null : null;
}

/**
 * The other combatants on `actor`'s side of `combat` that are not defeated, with their actors and tokens. The side
 * comes from `actor`'s own combatant (found by token id, else actor id) or, when it has none, from its token.
 * @param {object} actor
 * @param {object|null} combat
 * @param {object} [opts]
 * @param {string|null} [opts.tokenId] `actor`'s token id (unlinked tokens share an actor id)
 * @param {object|null} [opts.combatant] `actor`'s combatant when the caller already has it
 * @param {object[]} [opts.excludeCombatants] combatants never returned (an attacker)
 * @param {string[]} [opts.excludeActorIds] actor ids never returned (an attacker with no combatant)
 * @returns {Array<{ combatant: object, actor: object, token: object|null }>}
 */
export function sameSideCombatants(actor, combat, { tokenId = null, combatant = null, excludeCombatants = [], excludeActorIds = [] } = {}) {
  const combatants = toArray(combat?.combatants);
  if (!actor || !combatants.length) return [];
  const own = combatant ?? findCombatantFor(combatants, { tokenId, actor });
  const ownTok = own ? null : findActorToken(actor, { tokenId });
  const side = own
    ? isMobSide({ actor: own.actor || actor, token: own.token })
    : isMobSide({ actor, token: ownTok?.document });
  const out = [];
  for (const c of combatants) {
    if (!c || c.defeated || c === own || excludeCombatants.includes(c)) continue;
    if (!own && c.actorId === actor.id) continue;
    if (excludeActorIds.includes(c.actorId)) continue;
    const ally = combatantSide(c);
    if (!ally) continue;
    if (isMobSide({ actor: ally, token: c.token }) !== side) continue;
    out.push({ combatant: c, actor: ally, token: findActorToken(ally, { combatant: c }) });
  }
  return out;
}

/**
 * The assist offers on a check card (E7.9 D4): every after-roll assist (a `moment: 'check'` trigger, a valid
 * `assist.formula`, an `assist.when` that matches the effective check) owned by the roller's allies in the combat
 * and in range of the roller's token. Only while the card belongs to the combat's current round, and only when the
 * roller is one of its combatants. An ally with no Action left is still offered (`noActions`; CONTRIBUTING rule 2).
 * Who may click is the caller's concern (the render keeps the offers this user owns).
 * @param {{ record: object|null, eff?: object|null, combat: object|null }} p
 * @returns {Array<{ actor: object, actorUuid: string, actorName: string, combatantId: string, itemId: string, skillName: string, formula: string, isFree: boolean, highlight: boolean, noActions: boolean, actionsSpent: number|null, actionsMax: number|null }>}
 */
export function collectCheckAssistOffers({ record, eff = null, combat = null } = {}) {
  if (!record || !combat?.id || record.combatId !== combat.id || record.round !== Number(combat.round)) return [];
  // Other crawlers cannot aid a Stat Check (core p. 59).
  if (record.statOnly === true) return [];
  const roller = resolveActorByUuid(record.rollerUuid);
  const combatants = toArray(combat.combatants);
  const rollerCbt = roller ? findCombatantFor(combatants, { tokenId: record.rollerTokenId, actor: roller }) : null;
  if (!rollerCbt) return [];
  const effective = eff ?? effectiveCheck(record);
  if (!effective) return [];
  const rollerTok = findActorToken(roller, { tokenId: record.rollerTokenId, combatant: rollerCbt });
  const offers = [];
  for (const { combatant: c, actor: ally, token: allyTok } of sameSideCombatants(roller, combat, { combatant: rollerCbt })) {
    const interrupts = typeof ally.getAvailableInterrupts === 'function' ? ally.getAvailableInterrupts() : [];
    for (const int of interrupts) {
      if (!int?.item || !isOfferedOnCheck(int.triggers ?? [])) continue;
      const spec = getAssistSpec(int.item);
      if (!spec.valid || spec.moment !== 'check') continue;
      const match = assistOfferMatches(spec.when, effective);
      if (!match.show) continue;
      if (int.range && !int.range.unlimited) {
        const d = tokenEdgeFeet(allyTok, rollerTok);
        if (d !== null && d > int.range.reach) continue;
      }
      const actions = typeof combat.getCombatantActions === 'function' ? combat.getCombatantActions(c) : null;
      const spent = Number.isFinite(actions?.spent) ? actions.spent : null;
      const max = Number.isFinite(actions?.max) ? actions.max : null;
      const isFree = Boolean(int.isFree);
      offers.push({
        actor: ally,
        actorUuid: ally.uuid,
        actorName: ally.name,
        combatantId: c.id || '',
        itemId: int.itemId || int.item.id || '',
        skillName: int.name || int.item.name || '',
        formula: spec.formula,
        isFree,
        highlight: match.highlight,
        noActions: !isFree && spent !== null && max !== null && spent >= max,
        actionsSpent: spent,
        actionsMax: max
      });
    }
  }
  return offers;
}

/**
 * The offers a foe's move earns: every opposite-side combatant in the combat holding an interrupt with a
 * `move` trigger, offered `leave` when the mover was within its reach before and is not now (Attack of Opportunity)
 * and `enter` when it was not and is now (Zone of Control). Reach is the interrupt's own range (touch = one square;
 * an unlimited range counts as touch (the holder's body reach), since "leaving reach" needs a reach). Only the before and after positions
 * count, not the path. An interrupter with no Action left is still offered (`canUse: false`; the click asks for a Rule Break).
 * @param {{ moverToken: object, origin: {x:number,y:number}, destination?: {x:number,y:number}, combat: object|null }} p
 *   moverToken is a token document; `destination` is its top-left after the move (the placeable still holds the origin
 *   when an animated move starts), falling back to the placeable's centre
 * @returns {Array<{ actor: object, actorUuid: string, combatantId: string, interrupt: object, event: string, moverName: string, moverTokenId: string, moverUuid: string }>}
 */
export function collectMoveInterruptOffers({ moverToken, origin, destination = null, combat = null } = {}) {
  const combatants = toArray(combat?.combatants);
  const moverActor = moverToken?.actor;
  if (!moverToken || !moverActor || !origin || !combatants.length) return [];
  const moverCbt = findCombatantFor(combatants, { tokenId: moverToken.id, actor: moverActor });
  if (!moverCbt || moverCbt.defeated) return [];
  const after = destination
    ? footprintAt(moverToken, destination)
    : (moverToken.object ?? findActorToken(moverActor, { tokenId: moverToken.id }));
  if (!after?.center) return [];
  const before = footprintAt(moverToken, origin);
  const moverSide = isMobSide({ actor: moverActor, token: moverToken });
  const offers = [];
  for (const c of combatants) {
    if (!c || c.defeated || c === moverCbt) continue;
    const holder = combatantSide(c);
    if (!holder || isMobSide({ actor: holder, token: c.token }) === moverSide) continue;
    const holderTok = findActorToken(holder, { combatant: c });
    if (!holderTok) continue;
    const holderTouch = bodyReachFeet(holder);
    const interrupts = typeof holder.getAvailableInterrupts === 'function' ? holder.getAvailableInterrupts() : [];
    const dBefore = tokenEdgeFeet(holderTok, before);
    const dAfter = tokenEdgeFeet(holderTok, after);
    if (dBefore === null || dAfter === null) continue;
    for (const int of interrupts) {
      if (!int?.item) continue;
      const reach = int.range?.reach ?? holderTouch;
      const wasIn = dBefore <= reach + 1e-6;
      const isIn = dAfter <= reach + 1e-6;
      const event = wasIn && !isIn ? MOVE_EVENTS.leave : (!wasIn && isIn ? MOVE_EVENTS.enter : null);
      if (!event || !isOfferedOnMove(int.triggers ?? [], { event })) continue;
      offers.push({
        actor: holder, actorUuid: holder.uuid, actorName: holder.name, combatantId: c.id || '', interrupt: int, event,
        moverName: moverActor.name, moverTokenId: moverToken.id, moverUuid: moverToken.uuid || ''
      });
    }
  }
  return offers;
}

/**
 * All interrupt offers for an attack.
 * @param {object} p
 * @param {Actor} p.attacker
 * @param {Array} p.targetResults rows from _resolveAttackTargets (actor, actorId, actorName, tokenId?, isHit)
 * @param {Combat|null} p.combat
 * @param {Item|null} p.sourceItem
 * @returns {Array<object>}
 */
export function collectInterruptOffers({ attacker, targetResults, combat = null, sourceItem = null }) {
  const offers = [];
  const srcTags = sourceItem ? getTagsOf(sourceItem) : new Set();
  const isArea = isAreaTagSet(srcTags);
  const noRedirect = hasRuleFlag(srcTags, RULE_FLAGS.noRedirect);
  const attackFilter = (int) => !(int.notVsArea && isArea) && !(int.interceptMode && noRedirect);

  const combatants = toArray(combat?.combatants);
  const attackerCbt = combatants.length
    ? findCombatantFor(combatants, { tokenId: attacker?.token?.id ?? null, actor: attacker })
    : null;

  for (const tr of targetResults || []) {
    const defender = tr.actor || lookupActor(tr.actorId);
    if (!defender) continue;
    const defCbt = combatants.length
      ? findCombatantFor(combatants, { tokenId: tr.tokenId ?? null, actor: defender })
      : null;

    const base = {
      defender,
      defenderId: defender.id,
      defenderName: defender.name,
      defenderTokenId: tr.tokenId ?? null
    };
    const makeOffer = (role, actor, combatantId, int) => ({
      ...base,
      actor,
      actorId: actor.id,
      actorUuid: actor.uuid,
      actorName: actor.name,
      combatantId: combatantId || '',
      interrupt: int,
      role,
      interceptMode: int.interceptMode || null
    });

    // Target role: the attacked actor's own interrupts
    const defInterrupts = typeof defender.getAvailableInterrupts === 'function' ? defender.getAvailableInterrupts() : [];
    for (const int of defInterrupts) {
      if (!isOfferedOnAttack(int.triggers, { role: OFFER_ROLES.TARGET, isHit: tr.isHit })) continue;
      if (!attackFilter(int)) continue;
      offers.push(makeOffer(OFFER_ROLES.TARGET, defender, defCbt?.id, int));
    }

    if (!combatants.length) continue;

    const defTok = findActorToken(defender, { tokenId: tr.tokenId, combatant: defCbt });
    const atkTok = attacker ? findActorToken(attacker, { combatant: attackerCbt }) : null;
    const allies = sameSideCombatants(defender, combat, {
      tokenId: tr.tokenId ?? null,
      combatant: defCbt,
      excludeCombatants: attackerCbt ? [attackerCbt] : [],
      excludeActorIds: !attackerCbt && attacker ? [attacker.id] : []
    });

    for (const { combatant: c, actor: ally, token: allyTok } of allies) {
      const allyInterrupts = typeof ally.getAvailableInterrupts === 'function' ? ally.getAvailableInterrupts() : [];
      for (const int of allyInterrupts) {
        if (!isOfferedOnAttack(int.triggers, { role: OFFER_ROLES.ALLY, isHit: tr.isHit })) continue;
        if (!attackFilter(int)) continue;
        if (int.range && !int.range.unlimited) {
          const origin = int.range.from === 'attacker' ? atkTok : defTok;
          const d = tokenEdgeFeet(allyTok, origin);
          if (d !== null && d > int.range.reach) continue;
        }
        offers.push(makeOffer(OFFER_ROLES.ALLY, ally, c.id, int));
      }
    }
  }
  return offers;
}

/**
 * Resolve what a used interrupt does to the attack that triggered it.
 * @param {{ interrupter: Actor, interrupt: object, attackContext?: object|null }} p
 * @returns {null | { mode: string, fromActorId: string, fromName: string, toActorId: string, toName: string, attackTotal: number, targetDC: number|null, isHit: boolean, outcome: string }}
 */
export function resolveInterception({ interrupter, interrupt, attackContext = null }) {
  if (!attackContext || !interrupt?.interceptMode || !interrupter) return null;
  const mode = interrupt.interceptMode;
  const attackTotal = Number(attackContext.attackTotal);
  // What the interrupt does to this one attack (Catcher): looked up again, by attack message and interrupter, when the damage
  // card is applied to the interrupter (`findInterceptionFor`).
  const drBonus = Math.min(MAX_DR_BONUS, Math.max(0, Math.floor(Number(interrupt.drBonus) || 0)));
  const base = {
    mode,
    name: typeof interrupt.name === 'string' ? interrupt.name : '',
    attackMessageId: typeof attackContext.attackMessageId === 'string' && attackContext.attackMessageId ? attackContext.attackMessageId : null,
    ...(drBonus > 0 ? { drBonus } : {}),
    ...(interrupt.ignoreDebuffs === true ? { ignoreDebuffs: true } : {}),
    fromActorId: attackContext.defenderId,
    fromName: attackContext.defenderName,
    toActorId: interrupter.id,
    toActorUuid: interrupter.uuid,
    toName: interrupter.name,
    attackTotal
  };
  // A mob's attack hits automatically (3.18): the interrupter becomes its target against the mob's fixed Evade DC and may
  // Evade it like the defender could have; nothing is re-rolled.
  if (attackContext.isAutoHit === true) {
    const dc = Number(attackContext.targetDC ?? attackContext.attackTotal);
    return {
      ...base,
      targetDC: mode === 'redirect' && Number.isFinite(dc) ? dc : null,
      isHit: true,
      outcome: 'Auto-Hit',
      isAutoHit: true,
      isArea: attackContext.isArea === true,
      floor: Number(attackContext.floor) || null,
      ...(attackContext.foldFloor === true ? { foldFloor: true } : {}),
      attackerName: typeof attackContext.attackerName === 'string' ? attackContext.attackerName : '',
      ...(attackContext.ruleBreak === true ? { ruleBreak: true } : {})
    };
  }
  if (mode === 'redirect') {
    const floor = Number(attackContext.floor) || 0;
    const targetDC = typeof interrupter.getEvadeTargetDC === 'function'
      ? interrupter.getEvadeTargetDC(floor)
      : 10 + (interrupter.system?.abilities?.dex?.mod ?? 0) + floor;
    const { isHit, outcome } = classifyAttackOutcome(attackTotal, targetDC, attackContext.d20Face ?? null, attackContext.naturals ?? null);
    return { ...base, targetDC, isHit, outcome, ...(attackContext.isArea === true ? { isArea: true } : {}) };
  }
  return { ...base, targetDC: null, isHit: true, outcome: 'Hit' };
}

/**
 * The plain-text effect of an interrupt on the one attack that triggered it ("+5 DR vs. this attack, ignores attached
 * debuffs"), from an interrupt entry (`getAvailableInterrupts`) or an interception record. '' when it has none.
 * @param {{ drBonus?: number, ignoreDebuffs?: boolean }|null} source
 * @returns {string}
 */
export function interruptEffectsText(source) {
  const dr = Math.max(0, Math.floor(Number(source?.drBonus) || 0));
  const parts = [];
  if (dr > 0) parts.push(`+${dr} DR vs. this attack`);
  if (source?.ignoreDebuffs === true) parts.push('ignores attached debuffs');
  return parts.join(', ');
}

/** The interception record an interrupt card carries; null for a message that is no interrupt card or holds none. */
export function interceptionOf(message) {
  const flags = message ? readFlags(message, ['isInterrupt', 'interception']) : null;
  return flags?.isInterrupt === true ? flags.interception ?? null : null;
}

/**
 * The latest trusted interception of an attack by one interrupter, read from the interrupt cards in the chat log. The
 * interrupter's damage application uses its `drBonus` / `ignoreDebuffs` for that attack only: a different attack message
 * has a different id, so nothing carries over to the next hit.
 * @param {Array<object>|{ contents: object[] }} messages oldest first
 * @param {{ attackMessageId: string, interrupterUuid: string, isTrusted?: (message: object, record: object) => boolean }} query
 * @returns {{ messageId: string|null, name: string, mode: string, interrupterUuid: string, attackMessageId: string, drBonus: number, ignoreDebuffs: boolean }|null}
 */
export function findInterceptionFor(messages, { attackMessageId, interrupterUuid, isTrusted = () => true } = {}) {
  if (typeof attackMessageId !== 'string' || !attackMessageId || typeof interrupterUuid !== 'string' || !interrupterUuid) return null;
  const list = toArray(messages);
  for (let i = list.length - 1, scanned = 0; i >= 0 && scanned < MAX_EVADE_SCAN; i--, scanned++) {
    const message = list[i];
    if (message?.id === attackMessageId) break;
    const rec = interceptionOf(message);
    if (!rec || rec.attackMessageId !== attackMessageId || rec.toActorUuid !== interrupterUuid) continue;
    const record = {
      messageId: message.id ?? null,
      name: typeof rec.name === 'string' ? rec.name : '',
      mode: typeof rec.mode === 'string' ? rec.mode : '',
      interrupterUuid,
      attackMessageId,
      drBonus: Math.min(MAX_DR_BONUS, Math.max(0, Math.floor(Number(rec.drBonus) || 0))),
      ignoreDebuffs: rec.ignoreDebuffs === true
    };
    if (!isTrusted(message, record)) continue;
    return record;
  }
  return null;
}

/** HTML block for the interrupt card: what happened to the attack plus a retarget button. */
export function renderInterceptionHtml(interception, { interrupterUuid = '', interrupterTokenId = '' } = {}) {
  if (!interception) return '';
  const from = escapeAttr(interception.fromName);
  const to = escapeAttr(interception.toName);
  let summary;
  let evadeButton = '';
  if (interception.isAutoHit) {
    const key = interception.mode === 'redirect' ? 'COG.MobAttack.Redirected' : 'COG.MobAttack.Intercepted';
    summary = escapeAttr(mobAttackText(key, { from: interception.fromName, to: interception.toName, dc: interception.targetDC }));
    // The taunter answers the auto-hit with their own Evade, linked to the original attack message (evade-link.mjs).
    if (interception.mode === 'redirect' && interception.attackMessageId && Number.isFinite(interception.targetDC)) {
      evadeButton = `<button type="button" class="cog-evade-roll-btn cog-bg-info-fill cog-text-on-fill" data-action="crawlerRollEvade"`
        + ` data-evader-uuid="${escapeAttr(interrupterUuid || interception.toActorUuid)}" data-attack-message-id="${escapeAttr(interception.attackMessageId)}"`
        + ` data-attacker-name="${escapeAttr(interception.attackerName ?? '')}" data-target-dc="${escapeAttr(interception.targetDC)}"`
        + ` data-attack-total="${escapeAttr(interception.targetDC)}" data-floor="${escapeAttr(interception.floor ?? '')}"${foldFloorAttr(interception.foldFloor === true)}${interception.isArea ? ' data-is-area="true"' : ''}`
        + ` style="margin-top: 4px; margin-left: 4px; cursor: pointer;">${escapeAttr(mobAttackText('COG.MobAttack.RollEvadeFor', { name: interception.toName, dc: interception.targetDC }))}</button>`;
    }
  } else if (interception.mode === 'redirect') {
    const verdict = interception.isHit ? 'HIT' : 'MISS';
    summary = `<strong>REDIRECTED:</strong> ${from} &rarr; ${to}. ${verdict} (${escapeAttr(interception.attackTotal)} vs DC ${escapeAttr(interception.targetDC)}, ${escapeAttr(interception.outcome)})`;
  } else {
    summary = `<strong>INTERCEPTED:</strong> ${to} takes the hit meant for ${from}.`;
  }
  const effects = interruptEffectsText(interception);
  if (effects) summary += ` <em>${escapeAttr(effects)}</em>`;
  return `
    <div class="cog-interception-result cog-text cog-bg-surface" style="font-size: 11px; border: 1px solid var(--cog-warning); border-radius: 3px; padding: 5px 7px; margin-top: 6px;">
      <div>${summary}</div>
      <button type="button" class="cog-retarget-interrupt-btn" data-action="crawlerRetargetInterrupter" data-actor-uuid="${escapeAttr(interrupterUuid || interception.toActorUuid)}" data-token-id="${escapeAttr(interrupterTokenId)}" style="margin-top: 4px; cursor: pointer;">Target ${to}</button>${evadeButton}
    </div>
  `;
}

const BADGE_STYLE = 'padding: 2px 6px; border-radius: 3px; font-size: 10px; font-weight: bold;';

/**
 * The chat card an interrupt posts, in or out of combat. An item's `notes` is typed text, so the description is escaped here.
 * Every text parameter is plain text, escaped here; `interceptionHtml` is the block `renderInterceptionHtml` built.
 * @param {object} interrupt
 * @param {string} actorName
 * @param {string} [targetName]
 * @param {boolean} isFree
 * @param {string} spentLabel the badge text of a paid interrupt (e.g. `SPENT 1 ACTION`)
 * @param {string} [interceptionHtml]
 * @returns {string}
 */
export function interruptCardHtml(interrupt, actorName, targetName = '', isFree = false, spentLabel = '', interceptionHtml = '') {
  const targetText = targetName ? ` vs <strong>${escapeAttr(targetName)}</strong>` : '';
  const costBadge = isFree
    ? `<span class="cog-bg-success-fill cog-text-on-fill" style="${BADGE_STYLE}">FREE INTERRUPT (0 ACTIONS)</span>`
    : `<span class="cog-bg-warning-fill cog-text-on-fill" style="${BADGE_STYLE}">${escapeAttr(spentLabel)}</span>`;
  return `
      <div class="cog-chat-card cog-interrupt-card cog-bg-surface-alt" style="font-family: var(--font-primary, sans-serif); border: 2px solid var(--cog-warning); border-radius: 4px; padding: 8px 10px;">
        <div style="display: flex; align-items: center; justify-content: space-between; border-bottom: 1.5px solid var(--cog-warning); padding-bottom: 4px; margin-bottom: 6px;">
          <div class="cog-text-gold" style="font-weight: bold; font-size: 13px; display: flex; align-items: center; gap: 6px;">
            <i class="fa-solid fa-bolt cog-text-warning"></i> INTERRUPT: ${escapeAttr(interrupt.name.toUpperCase())}
          </div>
          ${costBadge}
        </div>
        <div class="cog-text" style="font-size: 11px; margin-bottom: 4px;">
          <strong>${escapeAttr(actorName)}</strong> triggered an out-of-turn Interrupt${targetText}!
        </div>
        <div class="cog-text-secondary cog-bg-surface" style="font-size: 11px; border: 1px solid var(--cog-warning-border); border-radius: 3px; padding: 5px 7px; margin-top: 4px;">
          <div class="cog-text-muted" style="font-size: 10px; text-transform: uppercase; margin-bottom: 2px;">
            <i class="fa-solid fa-crosshairs"></i> Trigger: <strong>${escapeAttr(interrupt.triggerLabel || 'Reactive Trigger')}</strong>
          </div>
          ${escapeAttr(interrupt.description)}
        </div>
        ${interceptionHtml}
      </div>
    `;
}

/** Every `data-*` value of an offer button (camel-cased names); a value the offer does not carry is the empty string, which the click handlers read as absent. */
const NO_OFFER_ATTRS = Object.freeze({
  actorUuid: '', combatantId: '', interruptId: '', targetName: '', defenderId: '', defenderUuid: '', defenderTokenId: '',
  attackerUuid: '', attackTotal: '', floor: '', d20: '', canUse: '', reason: '', role: '', interceptMode: ''
});

/**
 * The chat block of interrupt offers, one button per offer (the attack card's prompts and the movement offers share it).
 * Every value reaches the markup through `escapeAttr`; the layout lives in `.cog-interrupt-offers` (styles/chat.css), so
 * the name wraps and the cost and effect detail sits under it.
 * @param {{ offers: Array<{ attrs: Record<string, unknown>, label: string, detail?: string, icon?: string, isFree?: boolean }>, headRight?: string, lead?: string, note?: string, takeHits?: Array<{ defenderUuid: string, defenderId: string, defenderTokenId: string, targetName: string, label: string }> }} spec
 *   `takeHits` are 10.72's "Take the hit" buttons, one per ally, above the offers.
 *   `attrs` maps a key of `NO_OFFER_ATTRS` to the button's `data-*` value; `lead` (bold) and `note` make the plain line under the title.
 * @returns {string}
 */
export function interruptOffersHtml({ offers, headRight = '', lead = '', note = '', takeHits = [] }) {
  const buttons = offers.map(o => {
    const a = { ...NO_OFFER_ATTRS, ...o.attrs };
    const freeBadge = o.isFree ? '<span class="cog-interrupt-offer-free cog-bg-success-fill cog-text-on-fill">FREE</span>' : '';
    const detail = o.detail ? `<span class="cog-interrupt-offer-detail cog-text-warning">${escapeAttr(o.detail)}</span>` : '';
    return `
      <button type="button" class="cog-trigger-interrupt-btn cog-interrupt-offer cog-dark cog-bg-header-fill cog-text-on-fill" data-action="crawlerTriggerInterrupt"
        data-actor-uuid="${escapeAttr(a.actorUuid)}"
        data-combatant-id="${escapeAttr(a.combatantId)}"
        data-interrupt-id="${escapeAttr(a.interruptId)}"
        data-target-name="${escapeAttr(a.targetName)}"
        data-defender-id="${escapeAttr(a.defenderId)}"
        data-defender-uuid="${escapeAttr(a.defenderUuid)}"
        data-defender-token-id="${escapeAttr(a.defenderTokenId)}"
        data-attacker-uuid="${escapeAttr(a.attackerUuid)}"
        data-attack-total="${escapeAttr(a.attackTotal)}"
        data-floor="${escapeAttr(a.floor)}"
        data-d20="${escapeAttr(a.d20)}"
        data-can-use="${escapeAttr(a.canUse)}"
        data-reason="${escapeAttr(a.reason)}"
        data-role="${escapeAttr(a.role)}"${a.interceptMode ? ` data-intercept-mode="${escapeAttr(a.interceptMode)}"` : ''}>
        <span class="cog-interrupt-offer-name">
          <i class="${escapeAttr(o.icon || 'fa-solid fa-bolt')} cog-text-warning"></i>
          <span class="cog-interrupt-offer-label">${escapeAttr(o.label)}</span>
          ${freeBadge}
        </span>
        ${detail}
      </button>`;
  }).join('');
  const takeHitHtml = takeHits.map(t => `
      <button type="button" class="cog-take-hit-btn cog-interrupt-offer cog-dark cog-bg-header-fill cog-text-on-fill" data-action="crawlerTakeHit"
        data-defender-uuid="${escapeAttr(t.defenderUuid)}" data-defender-id="${escapeAttr(t.defenderId)}"
        data-defender-token-id="${escapeAttr(t.defenderTokenId)}" data-target-name="${escapeAttr(t.targetName)}">
        <span class="cog-interrupt-offer-name"><i class="fa-solid fa-hand cog-text-warning"></i>
        <span class="cog-interrupt-offer-label">${escapeAttr(t.label)}</span></span>
      </button>`).join('');
  const right = headRight ? `<span class="cog-interrupt-offers-hint cog-text-secondary">${escapeAttr(headRight)}</span>` : '';
  const noteHtml = lead || note ? `<div class="cog-interrupt-offers-note cog-text"><strong>${escapeAttr(lead)}</strong> ${escapeAttr(note)}</div>` : '';
  return `
    <div class="cog-interrupt-prompts-container cog-interrupt-offers cog-bg-warning-tint">
      <div class="cog-interrupt-offers-head cog-text-warning">
        <span><i class="fa-solid fa-bolt"></i> Interrupt Opportunities</span>
        ${right}
      </div>
      ${noteHtml}
      ${takeHitHtml}${buttons}
    </div>`;
}
