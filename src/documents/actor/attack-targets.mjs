/**
 * Attack targets: evade DCs, the Difficulty an attack meets, target resolution and the interrupt prompts for them.
 * A leaf below the roll and cast stages (imports no `vehicle-drive`).
 */

import { getCurrentFloor } from './actor-environment.mjs';
import { getCOGStatModifier } from './actor-constants.mjs';
import { STAT_KEYS } from '../../models/actors/actor-derivation.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { OFFER_ROLES, CHARMED_TAG } from '../../utils/tag/tag-mechanics.mjs';
import { collectRollAdvantage, collectCheckModifiers, collectToHitModifiers, collectIncomingAdvantage } from '../../utils/roll/damage-modifiers.mjs';
import { buildRollContext, resolveRowAdvantage, rollContextDataAttr, actionTagsOf, userTargets } from '../../utils/roll/roll-context.mjs';
import { classifyAttackOutcome, collectInterruptOffers, interruptEffectsText, interruptOffersHtml } from '../../utils/combat/interrupts.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { firstScalar } from '../../utils/first-scalar.mjs';
import { toHitForTarget, toHitLineText } from '../../utils/attack/per-target-to-hit.mjs';
import { attackAsTriggers } from '../../utils/roll/buff-as-triggers.mjs';
import { asTriggerLines, amazingNames, isAmazingOutcome, amazingCardText } from '../../utils/roll/amazing-success.mjs';
import { clickTargetsOf } from '../../utils/roll/scalars.mjs';
import { findOutOfRange, rangeText } from '../../utils/attack/attack-range.mjs';
import { isHeadOn, occupantEvadeLine, vehicleEvadeDifficulty, vehicleTargetOf } from '../../utils/vehicle/vehicle-combat.mjs';
import { mobAttackText, TARGET_VIA } from '../../utils/combat/declared-attacks.mjs';
import { isPlayerControlled, isPlayerCrawler } from '../../utils/combat/combat-sides.mjs';
import { npcComparison, targetRowText } from '../../utils/combat/npc-vs-npc.mjs';
import { collectActorTags } from '../active-tags.mjs';
import { driverOf } from './vehicle-crew.mjs';
import { COG_ROLL_OUTCOMES, isCriticalFailFace, isDefaultNaturals, sanitizeNaturals } from '../session/roll-outcomes.mjs';
import { judgesAreaByFoe, areaFoeIndex, areaNeighbourRow, areaText } from '../../utils/area/area-targeting.mjs';
import { opposedDifficulty } from '../../data/rules/difficulty-rules.mjs';
import { countedFloorOf, foldsFloorIntoBase, foldFloorAttr } from '../../utils/floor/mob-floor.mjs';

/** The outcome id of an Opposed Attack row: the target's Evade is still to be rolled. */
const PVP_EVADE_OUTCOME = 'pvp_evade';

const vehicleText = (key, fallback) => {
  const text = globalThis.game?.i18n?.localize?.(key);
  return text && text !== key ? text : fallback;
};

/** The mob qualities whose Difficulty a net Advantage shifts (book p. 60). */
export const MOB_QUALITIES = Object.freeze({ action: 'action', evade: 'evade', surprise: 'surprise', check: 'check' });
/** Points per net step. */
export const MOB_ADVANTAGE_SHIFT = 5;

/**
 * A mob's net Advantage for one quality, as a Difficulty shift (E6.10 D-M1). Each quality is judged in its own roll
 * context, so a row means on a mob what it means on a crawler: Action in the attack's `toHit` context, Evade in the
 * context of an Evade roll (`check.evade`, `stat.dex`, the attacker as `attacker.*`), Surprise in `check.surprise` +
 * `stat.int`. Manual `options.advantage` / `options.disadvantage` count as one reason each. Mobs never roll, so the
 * net becomes +5 / 0 / -5 on the Difficulty. The flat total of the mob's matching `bonus` rows joins it as `flat` (9.16b): a
 * penalty lowers the number the crawler meets, a bonus raises it, and dice on a row are ignored. Non-mobs: no shift, unless the caller says `fixed: true` (3.45: a racing
 * or chasing contest gives NPCs a fixed result too, and the book's Debuff rule says "Mobs or NPCs").
 * The `check` quality (3.45) is judged in the caller's `context` (the leg's check context); without one, no shift.
 * @param {object} actor
 * @param {'action'|'evade'|'surprise'|'check'} quality
 * @param {{ item?: object|null, context?: object|null, attacker?: object|null, options?: object|null, fixed?: boolean }} [opts]
 * @returns {{ quality: string, mode: string, net: number, shift: number, flat: number, reasons: string[], label: string|null }}
 */
export function mobDifficultyShift(actor, quality, { item = null, context = null, attacker = null, options = null, fixed = false } = {}) {
  const none = { quality, mode: 'normal', net: 0, shift: 0, flat: 0, reasons: [], label: null };
  if ((actor?.type !== 'mob' && fixed !== true) || !Object.values(MOB_QUALITIES).includes(quality)) return none;
  let ctx;
  let isAttack = false;
  if (quality === MOB_QUALITIES.action) {
    isAttack = true;
    ctx = context && typeof context === 'object' ? context : buildRollContext({
      actor, phase: 'toHit', item, check: item?.type === 'spell' ? ['attack', 'spell'] : 'attack', other: null
    });
  } else if (quality === MOB_QUALITIES.check) {
    if (!context || typeof context !== 'object') return none;
    ctx = context;
  } else if (quality === MOB_QUALITIES.evade) {
    ctx = buildRollContext({ actor, phase: 'check', check: 'evade', stat: 'dex', other: attacker ?? null, otherRole: 'attacker' });
  } else {
    ctx = buildRollContext({ actor, phase: 'check', check: 'surprise', stat: 'int', other: null });
  }
  const found = collectRollAdvantage(actor, ctx, { isAttack });
  const advantages = [...found.advantages];
  const disadvantages = [...found.disadvantages];
  if (options?.advantage === true) advantages.push('Advantage (Manual Selection)');
  if (options?.disadvantage === true) disadvantages.push('Disadvantage (Manual Selection)');
  const net = resolveRowAdvantage({ advantages, disadvantages });
  const rows = isAttack ? collectToHitModifiers(actor, ctx) : collectCheckModifiers(actor, ctx);
  const flat = Number(rows.flatBonus) || 0;
  return { quality, mode: net.mode, net: net.net, shift: Math.sign(net.net) * MOB_ADVANTAGE_SHIFT, flat, reasons: net.reasons, label: net.label };
}

/**
 * The Advantage and Disadvantage reasons a target's `attackerAdvantage` rows (Held, Take Down) give whoever attacks it.
 * The one place the defense context of an incoming attack is built: the crawler's roll and the mob's Difficulty read it.
 * @param {object|null} attacker
 * @param {object|null} target
 * @param {object|Iterable<string>} [attack] the attack's RollContext, or its action tags
 * @returns {{ advantages: string[], disadvantages: string[] }}
 */
export function incomingAdvantageOf(attacker, target, attack = []) {
  if (!target) return { advantages: [], disadvantages: [] };
  const context = buildRollContext({ actor: target, phase: 'defense', tags: [...actionTagsOf(attack)], other: attacker ?? null, otherRole: 'attacker' });
  return collectIncomingAdvantage(target, context);
}

/**
 * The Difficulty one target's Evade must meet for a mob's attack: the card's own net Advantage plus the Advantage the
 * target's rows give attackers, each net step moving it by 5 (book p. 60). Mobs do not roll, so the net moves the number.
 * @param {{ net?: number, base?: number, floor?: number, flat?: number }|null} card the `mobAdvantage` flag of the attack card
 * @param {object} target
 * @param {object|null} attacker
 * @param {object|Iterable<string>} [attack] the attack's RollContext, or its action tags
 * @returns {{ dc: number, net: number, disadvantaged: boolean }|null} null for a card posted without the fields
 */
export function mobTargetDifficulty(card, target, attacker, attack = []) {
  if (!card || !Number.isFinite(card.net)) return null;
  const found = incomingAdvantageOf(attacker, target, attack);
  const net = card.net + found.advantages.length - found.disadvantages.length;
  return { dc: (Number(card.base) || 0) + (Number(card.floor) || 0) + Math.sign(net) * MOB_ADVANTAGE_SHIFT + (Number(card.flat) || 0), net, disadvantaged: net < 0 };
}

/** `hitDifficulty` as a whole number, or null when it is unset or not numeric (CONTRIBUTING §4). */
function hitDifficultyOf(attackItem) {
  let base = firstScalar(attackItem?.system?.hitDifficulty, null);
  if (typeof base === 'string') base = base.trim();
  const n = base === null || base === '' || typeof base === 'boolean' ? NaN : Number(base);
  return Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : null;
}

/** The built-in Evade stance interrupt (src/data/core-interrupts.mjs). */
const CORE_EVADE_ID = 'evade';

/**
 * Calculate Target Evade DC for an attacker aiming at this actor
 * For mobs: base evade difficulty + floor (e.g. 14 + F), shifted +/-5 by the mob's own net Advantage on Evade
 * For crawlers/others: 10 + dexMod + floor
 * @param {number|null} [floor=null]
 * A vehicle has no Evade stat: its Difficulty is 10 + speed / 5, or 10 head-on (3.44e, no Floor). Someone aboard a moving
 * vehicle adds its Evade Buff to the shifted number.
 * @param {{ attacker?: object|null, shift?: boolean, headOn?: boolean, floorCounted?: boolean }} [opts] `attacker`: the actor attacking (its tags join the
 *   Evade context); `shift: false` returns the stat-block number; `headOn`: the attack is head-on or from behind; `floorCounted`: the
 *   explicit `floor` is already the Floor this mob counts (its own attack Difficulty), so it is not counted again
 * @returns {number}
 */
export function getEvadeTargetDC(actor, floor = null, { attacker = null, shift = true, headOn = false, floorCounted = false } = {}) {
  if (actor.type === 'mount_vehicle') return vehicleEvadeDifficulty(actor, { headOn });
  const aboard = shift ? (occupantEvadeLine(actor, { headOn })?.amount ?? 0) : 0;
  if (actor.type === 'mob') {
    let dc;
    if (floor === null && typeof actor.system.attributes?.effectiveEvadeDC === 'number') {
      dc = actor.system.attributes.effectiveEvadeDC;
    } else {
      const givenFloor = floor !== null ? (parseInt(floor, 10) || 1) : getCurrentFloor();
      // An explicit Floor is the world's: the defending mob counts its own (the dial's bonus included) unless the caller already did.
      const currentFloor = floor !== null && !floorCounted ? countedFloorOf(actor, givenFloor) : givenFloor;
      const dexMod = actor.system.abilities?.dex?.mod ?? (typeof getCOGStatModifier === 'function' ? getCOGStatModifier(actor.system?.abilities?.dex?.value ?? 10) : 0);
      const base = (actor.system.attributes?.evadeBase !== null && actor.system.attributes?.evadeBase !== undefined)
        ? Number(actor.system.attributes.evadeBase)
        : (10 + dexMod);
      dc = base + currentFloor;
    }
    if (!shift) return dc;
    const s = mobDifficultyShift(actor, MOB_QUALITIES.evade, { attacker });
    return dc + s.shift + s.flat + aboard;
  }
  const currentFloor = floor !== null ? (parseInt(floor, 10) || 1) : getCurrentFloor();
  const dexMod = actor.system.abilities?.dex?.mod ?? 0;
  return 10 + dexMod + currentFloor + aboard;
}

/**
 * The Difficulty a target's Evade must meet for an attack this actor makes with `attackItem` (the mob auto-hit
 * path), with how it was reached. A numeric `hitDifficulty` is the base; null keeps this actor's own stat-block Evade
 * (unshifted, so the Action shift is added exactly once). The Action shift is this actor's net Advantage on its attack.
 * @param {object} attackItem
 * @param {number|null} [floor=null] defaults to the current Floor
 * @param {{ context?: object|null, options?: object|null }} [opts] the attack's own roll context and manual options
 * @returns {{ dc: number, base: number, floor: number, net: number, shift: number, flat: number, mode: string, reasons: string[], label: string|null }}
 */
export function getAttackDifficultyState(actor, attackItem, floor = null, { context = null, options = null } = {}) {
  const currentFloor = floor !== null && floor !== undefined ? (parseInt(floor, 10) || 1) : getCurrentFloor();
  const hit = hitDifficultyOf(attackItem);
  const base = hit ?? getEvadeTargetDC(actor, currentFloor, { shift: false, floorCounted: true }) - currentFloor;
  const s = mobDifficultyShift(actor, MOB_QUALITIES.action, { item: attackItem, context, options });
  return { dc: base + currentFloor + s.shift + s.flat, base, floor: currentFloor, net: s.net, shift: s.shift, flat: s.flat, mode: s.mode, reasons: s.reasons, label: s.label };
}

/**
 * The Difficulty a target's Evade must meet for an attack this actor makes with `attackItem`.
 * @param {object} attackItem
 * @param {number|null} [floor=null] defaults to the current Floor
 * @returns {number}
 */
export function getAttackDifficulty(actor, attackItem, floor = null) {
  return getAttackDifficultyState(actor, attackItem, floor).dc;
}

/**
 * The attack's targets as `{ actor, token }` entries: `options.targets`, `options.target`, else the user's Foundry targets.
 * @param {object} [options={}]
 * @returns {Array<{ actor: object, token: object|null }>}
 */
export function attackTargetEntries(actor, options = {}) {
  const toEntry = (t) => (t?.actor ? { actor: t.actor, token: t } : { actor: t, token: null });
  const list = !Array.isArray(options.targets) && options.target ? [options.target] : userTargets(options);
  return list.filter(Boolean).map(toEntry).filter(e => e.actor);
}

/**
 * Whether the Opposed Attack rule applies (core p. 87): a crawler or mercenary attacking a player's crawler.
 * @param {object} attacker
 * @param {object} target
 * @returns {boolean}
 */
function isPvpTarget(attacker, target) {
  return (attacker?.type === 'crawler' || attacker?.type === 'mercenary') && isPlayerCrawler(target);
}

/**
 * A Mob forced this attack when its attacker is charmed (core p. 87): the target's Evade then costs no Action. No structured
 * data says "a Mob forced it", so the tag is the approximation; any other forced attack is the GM's to clear from the tracker.
 * @param {object|null} attacker
 * @returns {boolean}
 */
export function isForcedAttacker(attacker) {
  return collectActorTags(attacker).has(CHARMED_TAG);
}

/**
 * Determine and evaluate attack hits against active targets
 * @param {Roll} roll
 * @param {object} [options={}]
 * @param {Array<object>} [options.toHitRows] per-target to-hit rows with their dice rolled (per-target-to-hit.mjs)
 * @param {object} [options.toHitContext] the attack's RollContext those rows are judged against per target
 * @param {object} [options.mobDifficulty] a mob attack's `getAttackDifficultyState` result: each target's Difficulty is
 *   then its own (`mobTargetDifficulty`), and `options.attackContext` is the attack's context for the target's rows
 * @returns {{ targetResults: Array<object>, targetResultsHtml: string, currentFloor: number }}
 */
export function resolveAttackTargets(actor, roll, options = {}) {
  const currentFloor = getCurrentFloor();
  // A mob's own numbers (its attack Difficulty, the Floor its Evade Major Fail adds) count the Floor the mob counts; a target's stay the world Floor.
  const attackFloor = countedFloorOf(actor, currentFloor);
  const entries = attackTargetEntries(actor, options);
  // Core p. 83: an Area Attack's one roll is made against a chosen foe (listed first); the others are judged on its verdict below.
  const byFoe = entries.length >= 2 && judgesAreaByFoe(options.sourceItem ?? null, { isArea: options.isArea === true });
  if (byFoe) entries.unshift(...entries.splice(areaFoeIndex(actor, entries, options.areaFoe), 1));
  const toHitRows = Array.isArray(options.toHitRows) && options.toHitContext ? options.toHitRows : [];

  // Rows scaled by the target count the whole click's targets (E3.5c): build that batch once.
  const batch = toHitRows.some(r => r.applyScale) ? clickTargetsOf(entries.map(e => e.actor)) : undefined;

  const d20Face = roll?.dice?.[0]?.total ?? roll?.terms?.[0]?.results?.[0]?.result ?? null;

  const isMobAttacker = actor.type === 'mob' || options.isAutoHit === true;
  const mobEvadeDC = isMobAttacker
    ? (options.targetDC !== undefined && options.targetDC !== null
        ? Number(options.targetDC)
        : getAttackDifficulty(actor, options.sourceItem ?? null, attackFloor))
    : null;

  const attackTags = isMobAttacker && options.mobDifficulty ? actionTagsOf(options.attackContext ?? buildRollContext({ actor, phase: 'toHit', item: options.sourceItem ?? null, check: 'attack', other: null })) : [];
  const outOfRangeRows = Array.isArray(options.outOfRange) ? options.outOfRange : [];
  const headOn = isHeadOn(options.toHitContext);
  const rowResults = entries.map(({ actor: target, token }) => {
    // Beyond the attack's range (3.48-8): a failure for this target, shown as a miss and never hit, damaged or saved.
    const farAway = outOfRangeRows.length ? findOutOfRange(outOfRangeRows, { uuid: target.uuid ?? null, actorId: target.id ?? null, tokenId: token?.id ?? token?.document?.id ?? null }) : null;
    if (farAway) {
      return {
        actor: target,
        actorId: target.id,
        actorName: target.name,
        tokenId: token?.id ?? token?.document?.id ?? null,
        targetDC: isMobAttacker ? mobEvadeDC : (typeof target.getEvadeTargetDC === 'function' ? target.getEvadeTargetDC(currentFloor, { attacker: actor }) : null),
        isHit: false,
        diff: 0,
        outcome: 'Out of Range',
        outcomeId: 'out_of_range',
        outOfRange: true,
        rangeFeet: farAway.feet,
        rangeLimit: farAway.range
      };
    }
    if (isMobAttacker) {
      // 545: a mob's attack on a vehicle hits unless the driver chooses to evade with a Driving check.
      const driver = target.type === 'mount_vehicle' ? driverOf(target) : null;
      const own = options.mobDifficulty ? mobTargetDifficulty(options.mobDifficulty, target, actor, attackTags) : null;
      // Core p. 83: an NPC on both sides compares the Attack with the Evade instead of hitting automatically.
      // An attack marked "hits automatically" (10.85b) is never compared: the book gives it no Evade to compare.
      if (!options.sureHit && !driver && target.type !== 'mount_vehicle' && !isPlayerControlled(target)) {
        const attack = own?.dc ?? mobEvadeDC;
        const evade = typeof target.getEvadeTargetDC === 'function'
          ? target.getEvadeTargetDC(currentFloor, { attacker: actor, headOn })
          : opposedDifficulty({ mod: target.system?.abilities?.dex?.mod, floor: currentFloor });
        const { isHit } = npcComparison({ attack, evade });
        return {
          actor: target,
          actorId: target.id,
          actorName: target.name,
          tokenId: token?.id ?? token?.document?.id ?? null,
          targetDC: attack,
          isHit,
          diff: attack - evade,
          outcome: targetRowText(isHit ? 'COG.TargetRows.NpcVsNpc.Hits' : 'COG.TargetRows.NpcVsNpc.Misses'),
          npcVsNpc: { attack, evade }
        };
      }
      return {
        actor: target,
        actorId: target.id,
        actorName: target.name,
        tokenId: token?.id ?? token?.document?.id ?? null,
        targetDC: own?.dc ?? mobEvadeDC,
        isHit: true,
        diff: 0,
        outcome: 'Auto-Hit',
        ...(options.sureHit ? { sure: true } : {}),
        ...(driver && !options.sureHit ? { vehicleEvade: { vehicleUuid: target.uuid, driverUuid: driver.uuid } } : {})
      };
    }

    const targetDC = typeof target.getEvadeTargetDC === 'function'
      ? target.getEvadeTargetDC(currentFloor, { attacker: actor, headOn })
      : opposedDifficulty({ mod: target.system?.abilities?.dex?.mod, floor: currentFloor });
    // Rows that depend on this target add to its comparison only; the d20 was rolled once.
    const rowHit = toHitRows.length > 0 ? toHitForTarget(toHitRows, options.toHitContext, target, { targets: batch }) : { bonus: 0, lines: [] };
    // Core p. 87: a player's crawler's Evade is rolled against the attack total (this row's bonus included). A Natural 1 stays
    // a Critical Miss (p. 80) and an area Attack keeps the half-damage Evade (pp. 83-84): neither is Opposed.
    if (options.isArea !== true && !isCriticalFailFace(d20Face, options.naturals) && isPvpTarget(actor, target)) {
      const opposedDC = (roll?.total ?? 0) + rowHit.bonus;
      return {
        toHitBonus: rowHit.bonus,
        toHitLines: rowHit.lines,
        actor: target,
        actorId: target.id,
        actorName: target.name,
        tokenId: token?.id ?? token?.document?.id ?? null,
        targetDC: opposedDC,
        isHit: true,
        diff: 0,
        outcome: targetRowText('COG.TargetRows.Pvp.Evade', { dc: opposedDC }),
        outcomeId: PVP_EVADE_OUTCOME,
        pvp: true
      };
    }
    const { isHit, diff, outcome, outcomeId } = classifyAttackOutcome((roll?.total ?? 0) + rowHit.bonus, targetDC, d20Face, options.naturals ?? null);
    // A Near Miss on someone aboard a vehicle hits the vehicle (3.44e): the card offers a button that targets it.
    const aboard = target.type === 'mount_vehicle' ? null : vehicleTargetOf(target);
    const hitsVehicle = aboard && !isHit && outcomeId === COG_ROLL_OUTCOMES.NEAR_MISS ? aboard.vehicle.uuid : null;
    return {
      ...(hitsVehicle ? { hitsVehicle } : {}),
      toHitBonus: rowHit.bonus,
      toHitLines: rowHit.lines,
      actor: target,
      actorId: target.id,
      actorName: target.name,
      tokenId: token?.id ?? token?.document?.id ?? null,
      targetDC,
      isHit,
      diff,
      outcome,
      outcomeId
    };
  });

  const targetResults = byFoe
    ? [{ ...rowResults[0], areaFoe: true }, ...rowResults.slice(1).map(own => areaNeighbourRow(own, rowResults[0]))]
    : rowResults;

  // An Amazing Success row names the weapon's AS triggers (E6.9 3.5) and the Floor it adds.
  const asTriggers = attackAsTriggers(actor, options.sourceItem, options.toHitContext);
  const asLines = asTriggerLines(asTriggers, { found: amazingNames(asTriggers) }).map(l => l.text);
  let targetResultsHtml = '';
  if (targetResults.length > 0) {
    const rows = targetResults.map(tr => {
      const img = tr.actor?.img || tr.actor?.prototypeToken?.texture?.src || 'icons/svg/mystery-man.svg';
      const hit = tr.isHit;
      const badgeBg = hit ? 'var(--cog-success-fill)' : 'var(--cog-accent-fill)';
      const diffStr = tr.diff >= 0 ? `+${tr.diff}` : `${tr.diff}`;
      const lines = (tr.toHitLines ?? []).map(toHitLineText);
      // The face rolled: a widened Critical Fail range (12.17) misses on more than a 1; the card's roll shows the range
      if (tr.outcome === 'Critical Miss') lines.push(targetRowText('COG.TargetRows.CriticalMiss', { face: d20Face ?? 1 }));
      if (tr.npcVsNpc) lines.push(targetRowText('COG.TargetRows.NpcVsNpc.Line', { attack: tr.npcVsNpc.attack, evade: tr.npcVsNpc.evade, result: tr.outcome.toLowerCase() }));
      if (tr.areaFoe) lines.push(areaText('COG.AreaTargeting.FoeLine'));
      if (tr.areaJudged) lines.push(areaText('COG.AreaTargeting.RowLine', { foe: targetResults[0].actorName }));
      if (tr.outOfRange) lines.push(rangeText('COG.AttackRange.RowLine', { feet: tr.rangeFeet, range: tr.rangeLimit }));
      const isAmazing = isAmazingOutcome(tr.outcomeId);
      if (isAmazing) lines.push(...asLines);
      const linesHtml = lines.length > 0
        ? `<div class="cog-target-tohit-lines cog-text-secondary" style="flex-basis: 100%; font-size: 9px;">${escapeAttr(lines.join(', '))}</div>`
        : '';
      const plainBadge = tr.outcome === 'Auto-Hit' || tr.pvp || tr.npcVsNpc || (tr.areaJudged && isMobAttacker);
      let outcomeBadge = tr.outOfRange ? rangeText('COG.AttackRange.Badge') : (tr.outcome === 'Auto-Hit' ? 'AUTO-HIT' : (plainBadge ? tr.outcome.toUpperCase() : `${tr.outcome.toUpperCase()} (${diffStr})`));
      if (isAmazing) outcomeBadge += ` ${amazingCardText('COG.AmazingSuccess.Card.FloorBadge', { floor: currentFloor })}`;
      const vehicleButtons = `${tr.hitsVehicle ? `<button type="button" class="cog-vehicle-near-miss-btn" data-action="crawlerHitVehicle" data-vehicle-uuid="${escapeAttr(tr.hitsVehicle)}" style="flex-basis: 100%; cursor: pointer;"><i class="fa-solid fa-car-burst"></i> ${escapeAttr(vehicleText('COG.Vehicle.NearMiss.Button', 'Hits the vehicle'))}</button>` : ''}`
        + `${tr.npcVsNpc ? `<button type="button" class="cog-npc-table-btn" data-action="crawlerNpcTable" style="flex-basis: 100%; cursor: pointer;"><i class="fa-solid fa-dice-d20"></i> ${escapeAttr(targetRowText('COG.TargetRows.NpcVsNpc.Button'))}</button>` : ''}`
        + `${tr.vehicleEvade ? `<button type="button" class="cog-vehicle-evade-btn" data-action="crawlerVehicleEvade" data-vehicle-uuid="${escapeAttr(tr.vehicleEvade.vehicleUuid)}" data-driver-uuid="${escapeAttr(tr.vehicleEvade.driverUuid)}" data-target-dc="${escapeAttr(tr.targetDC)}" data-attacker-name="${escapeAttr(actor.name)}" style="flex-basis: 100%; cursor: pointer;"><i class="fa-solid fa-car-side"></i> ${escapeAttr(vehicleText('COG.Vehicle.Evade.Button', 'Driver: evade with a Driving check'))} (${escapeAttr(tr.targetDC)})</button>` : ''}`;
      return `
        <div class="cog-target-eval-row ${hit ? 'hit' : 'miss'} cog-bg-dyn" data-target-id="${escapeAttr(tr.actorId)}" style="--cog-bg-dyn: ${hit ? 'var(--cog-success-tint)' : 'var(--cog-danger-tint)'}; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; padding: 4px 6px; border: 1px solid ${hit ? 'var(--cog-success)' : 'var(--cog-accent)'}; border-radius: 3px; margin-top: 3px;">
          <div style="display: flex; align-items: center; gap: 6px; min-width: 0;">
            <img class="cog-bg-icon-box" src="${escapeAttr(img)}" style="width: 20px; height: 20px; border-radius: 2px; border: 1px solid var(--cog-border-muted); object-fit: cover;" />
            <span class="cog-text" style="font-size: 11px; font-weight: bold; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeAttr(tr.actorName)}</span>
            ${tr.outOfRange || tr.sure ? '' : `<span class="cog-text-secondary" style="font-size: 10px;">(DC ${escapeAttr(tr.targetDC)})</span>`}
          </div>
          <div class="cog-bg-dyn cog-text-on-fill" style="--cog-bg-dyn: ${badgeBg}; font-size: 10px; font-weight: bold; padding: 2px 6px; border-radius: 2px; text-transform: uppercase; white-space: nowrap;">
            ${escapeAttr(outcomeBadge)}
          </div>
          ${linesHtml}
          ${vehicleButtons}
        </div>
      `;
    }).join('');

    targetResultsHtml = `
      <div class="cog-attack-targets-container" style="margin-top: 6px; font-family: var(--font-primary, 'Oswald', sans-serif);">
        <div class="cog-text-gold" style="font-size: 10px; font-weight: bold; text-transform: uppercase; letter-spacing: 0.5px;">
          <span><i class="fa-solid fa-crosshairs"></i> Target Evaluation</span>
        </div>
        ${rows}
      </div>
    `;
  }

  const promptsHtml = interruptPromptsHtml(actor, targetResults, {
    ...options,
    attackTotal: isMobAttacker ? mobEvadeDC : roll?.total,
    targetDC: isMobAttacker ? mobEvadeDC : undefined,
    floor: attackFloor,
    d20Face
  });
  return { targetResults, targetResultsHtml, currentFloor: attackFloor, interruptPromptsHtml: promptsHtml };
}

/**
 * Helper to build interactive interrupt prompts HTML for targets and allies
 * @param {Array<object>} targetResults
 * @param {object} [options={}]
 * @returns {string}
 */
export function interruptPromptsHtml(actor, targetResults, options = {}) {
  if (!Array.isArray(targetResults) || targetResults.length === 0) return '';

  const offers = collectInterruptOffers({
    attacker: actor,
    targetResults,
    combat: globalThis.game?.combat,
    sourceItem: options.sourceItem || null
  });

  // On a mob's declared attack the Roll Evade button is the Evade interrupt (rolled and paid in one click), so the
  // core Evade stance offer would charge the Action twice (3.18).
  const isAutoHit = options.isAutoHit === true;
  // A vehicle does not Evade (V9): the core Evade stance is never offered to a mount_vehicle.
  const isCoreEvade = (o) => !o.interrupt?.item && o.interrupt?.id === CORE_EVADE_ID;
  const prompts = offers.filter(o => !(isAutoHit && isCoreEvade(o)) && !(isCoreEvade(o) && o.actor?.type === 'mount_vehicle')).map(o => {
    const int = o.interrupt;
    // Who a Taunt or Catcher takes the attack from is in the card's target lines: the button names the interrupt instead.
    let detail = int.costDesc ? `(${int.costDesc})` : '';
    const effects = interruptEffectsText(int);
    if (effects) detail = detail ? `${detail} ${effects}` : `(${effects})`;
    return {
      ...o,
      interruptId: int.id,
      label: `${o.actorName}: ${int.name}`,
      detail,
      icon: int.icon || (o.role === OFFER_ROLES.ALLY ? 'fa-solid fa-shield-halved' : 'fa-solid fa-bolt'),
      isFree: Boolean(int.isFree),
      targetName: o.defenderName
    };
  });

  if (prompts.length === 0) return '';

  // An attack that can be caught lets the ally take the hit, and each Catcher
  // offer says it is a catch so the card can gate it. Area attacks have no Catcher offer, so no button.
  const gated = isAutoHit;
  const isCatch = (p) => gated && p.interrupt?.interceptMode === TARGET_VIA.INTERCEPT;
  const takeHits = gated ? takeHitsOf(prompts.filter(isCatch)) : [];

  return interruptOffersHtml({
    headRight: '1 Action Out-of-Turn',
    takeHits,
    offers: prompts.map(p => ({
      label: p.label,
      detail: p.detail,
      icon: p.icon,
      isFree: p.isFree,
      attrs: {
        actorUuid: p.actorUuid,
        combatantId: p.combatantId || '',
        interruptId: p.interruptId,
        targetName: p.targetName,
        defenderId: p.defenderId,
        defenderUuid: p.defender?.uuid || '',
        defenderTokenId: p.defenderTokenId || '',
        canUse: p.interrupt?.canUse === false ? 'false' : 'true',
        reason: p.interrupt?.reasonCannotUse || '',
        attackerUuid: actor.uuid,
        attackTotal: options.attackTotal ?? '',
        floor: options.floor ?? '',
        d20: options.d20Face ?? '',
        ...(isDefaultNaturals(options.naturals) ? {} : { critFailMax: sanitizeNaturals(options.naturals).failMax, critHitMin: sanitizeNaturals(options.naturals).hitMin }),
        role: p.role,
        ...(isCatch(p) ? { interceptMode: TARGET_VIA.INTERCEPT } : {})
      }
    }))
  });
}

/** One "Take the hit" button spec per defender the given Catcher offers are for (10.72). */
function takeHitsOf(catchOffers) {
  const byDefender = new Map();
  for (const p of catchOffers) {
    const key = p.defender?.uuid || p.defenderId;
    if (!key || byDefender.has(key)) continue;
    byDefender.set(key, {
      defenderUuid: p.defender?.uuid || '', defenderId: p.defenderId, defenderTokenId: p.defenderTokenId || '',
      targetName: p.defenderName, label: mobAttackText('COG.MobAttack.TakeHitButton', { name: p.defenderName })
    });
  }
  return [...byDefender.values()];
}

/**
 * Helper to build Evade button HTML for non-crawler attacks
 * @param {Roll} roll
 * @param {number} currentFloor
 * @param {object} [options={}]
 * @returns {string}
 */
export function evadeButtonHtml(actor, roll, currentFloor, options = {}) {
  // A crawler's single-target attack has no Evade (the target's DC is its own); an Area Attack lets the crawlers
  // caught in it Evade for half damage (book p. 85), against the attack total.
  const pvpDC = typeof options.pvpDC === 'number' ? options.pvpDC : null;
  if ((actor.type === 'crawler' || actor.type === 'mercenary') && options.isArea !== true && !Number.isFinite(pvpDC)) return '';
  const isMob = actor.type === 'mob';
  const targetDC = Number.isFinite(pvpDC)
    ? pvpDC
    : options.targetDC !== undefined && options.targetDC !== null
    ? Number(options.targetDC)
    : (isMob
        ? getAttackDifficulty(actor, options.item ?? null, currentFloor)
        : (roll?.total ?? 10));
  const isArea = Boolean(options.isArea);
  // The attack's context rides on the button: Evade rows judge `attacker.*` and the attack's own tags (`shape.aoe`).
  const attackContext = options.rollContext
    ?? (options.item ? buildRollContext({ actor, phase: 'toHit', item: options.item, check: options.item.type === 'spell' ? 'spell' : ['skill', 'attack'], other: null }) : null);
  const areaAttr = `${isArea ? ' data-is-area="true"' : ''}${attackContext ? rollContextDataAttr(attackContext) : ''}`;
  // A disadvantaged mob attack gives each target one free Evade (the handler reads the card, never this label).
  const displayLabel = isMob
    ? mobAttackText(options.freeEvade === true ? 'COG.MobAttack.EvadeButtonFree' : 'COG.MobAttack.EvadeButton', { dc: targetDC })
    : (Number.isFinite(pvpDC) ? targetRowText(isForcedAttacker(actor) ? 'COG.TargetRows.Pvp.ButtonFree' : 'COG.TargetRows.Pvp.Button', { dc: targetDC }) : `Roll Evade vs Attack (${targetDC})`);
  return `
    <div class="cog-evade-btn-container" style="margin-top: 6px;">
      <button type="button" class="cog-evade-roll-btn cog-bg-info-fill cog-text-on-fill" data-action="crawlerRollEvade" data-attacker-id="${escapeAttr(actor.id)}" data-attacker-name="${escapeAttr(actor.name)}" data-target-dc="${escapeAttr(targetDC)}" data-attack-total="${escapeAttr(targetDC)}" data-floor="${escapeAttr(currentFloor)}"${foldFloorAttr(foldsFloorIntoBase(actor))}${areaAttr} style="width: 100%; padding: 4px 8px; font-size: 11px; cursor: pointer; border: 1px solid var(--cog-info-fill); border-radius: 3px; display: flex; align-items: center; justify-content: center; gap: 6px; font-weight: bold; font-family: var(--font-primary, 'Oswald', sans-serif); text-transform: uppercase;">
        <i class="fa-solid fa-person-running"></i> ${escapeAttr(displayLabel)}
      </button>
    </div>
  `;
}

/**
 * What a foe brings to an Opposed Difficulty set against `roller`, as it is now: a mob's check quality in the context of a
 * check of `statKey`, its Advantage `shift` and its `flat` check modifier (a penalty lowers the Difficulty, core p. 96);
 * both 0 for any other foe, or none.
 * @param {object|null} foe
 * @param {string} statKey a Stat key; anything else is judged with no Stat
 * @param {object|null} [roller]
 * @returns {{ shift: number, flat: number }}
 */
export function foeCheckEffectFor(foe, statKey, roller = null) {
  if (foe?.type !== 'mob') return { shift: 0, flat: 0 };
  const stat = STAT_KEYS.includes(statKey) ? statKey : undefined;
  const context = buildRollContext({ actor: foe, phase: 'check', check: 'stat', stat, other: roller ?? undefined });
  const { shift, flat } = mobDifficultyShift(foe, MOB_QUALITIES.check, { context });
  return { shift, flat };
}

/** For `standingStampFor`: reads the shift and flat modifier of the foe a standing Opposed Difficulty names, as it is when `roller` rolls (both 0 when the foe cannot be found). */
export function standingFoeEffectFor(roller) {
  return (standing) => foeCheckEffectFor(resolveActorByUuid(standing?.foeUuid), standing?.stat, roller);
}
