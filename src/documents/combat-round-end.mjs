/**
 * Sprinter RPG — end-of-round effects, one stage per effect kind.
 *
 * `triggerRoundEndEffects(combat, round)` runs the re-entrancy guard and then, per combatant, these stages in order:
 * damaging debuffs, healing buffs, equipped gear. Each stage returns its result rows. Plain functions taking the actor
 * first; `ctx = { combat, round, floor, evaluate }` where `evaluate(expr, actor)` is `evaluateEffectFormula` with the
 * round's floor bound. The triggered rows post as one chat card (`postRoundEndEffectsChatCard`).
 */

import { readFlag, writeFlag } from '../utils/flags.mjs';
import { publicDebuffName } from '../utils/effects/debuff-mask.mjs';
import { combatantActor } from './combat/combatants.mjs';
import { COGCombatMetrics } from './combat-metrics.mjs';
import { getCurrentFloor } from './actor/actor-environment.mjs';
import { zeroHealthOutcome, ZERO_HEALTH } from './actor/dying.mjs';
import { confirmHealing, settleHealed } from './actor/healing.mjs';
import { buildRollContext, serializeRollContext, actionTagsOf } from '../utils/roll/roll-context.mjs';
import { isBuffSuppressed } from '../utils/effects/dispel.mjs';
import { debuffInForce } from '../utils/effects/debuff-force.mjs';
import { isEffectPaused, workingGear } from '../utils/effects/gear-suppression.mjs';
import { restoredValue, BARS_EXPRESSION } from '../utils/damage/resource-restore.mjs';
import { escapeAttr } from '../utils/escape-attr.mjs';
import { firstScalar } from '../utils/first-scalar.mjs';
import { pausedByLight } from '../utils/effects/light-gate-state.mjs';
import { syncLightGates } from './actor/light-gate-sync.mjs';
import { langText } from '../utils/lang-text.mjs';
import { healCadenceOf, healsFast, healsOnRound, manaCadenceOf, strongestHealSources } from '../utils/effects/heal-cadence.mjs';
import { scaledMana } from '../utils/effects/mana-scale.mjs';
import { heldSkillBuffs } from './actor/held-buffs.mjs';
import { takePendingRoundDamage } from './actor/pending-round-damage.mjs';
import { resolveActorByUuid } from '../utils/actor-uuid.mjs';
import { castOptionText } from '../utils/skill/cast-option-label.mjs';

const roundEndText = langText(Object.freeze({
  'COG.Debuff.LightGate.Skipped': '{name}: not in {need}',
  'COG.Debuff.LightGate.Needs.bright': 'bright light',
  'COG.Debuff.LightGate.Needs.lit': 'bright or dim light',
  'COG.Debuff.LightGate.Needs.dark': 'darkness',
  'COG.Buff.HealCadence.Rank': 'Rank {rank}',
  'COG.Buff.HealCadence.KeptBy': 'kept by {skill}',
  'COG.Buff.HealCadence.Fast': 'every round',
  'COG.Buff.HealCadence.Slow': 'every {every} rounds',
  'COG.Buff.HealCadence.FastAt': 'every round while Rank is at least {stat}',
  'COG.Buff.ManaPerRound.Row': '{name}: +{n} Mana ({after}/{max})'
}));

/**
 * Preview a debuff tick: the damage after reduction, and whether it would take a whole bar off a crawler at 0 HP.
 * @param {object} actor
 * @param {string} damageType
 * @param {number} damageVal rolled damage
 * @param {object} rollContext serialized damage-phase roll context of the debuff
 * @returns {{ damageToHp: number, wouldDropToZero: boolean }}
 */
export function fatalDebuffPreview(actor, damageType, damageVal, rollContext) {
  const hpBefore = Number(actor.system?.attributes?.hp?.value ?? 0);
  const tempHp = Number(actor.system?.attributes?.hp?.temp ?? 0);

  let adjustedDamage = damageVal;
  const defenseContext = buildRollContext({
    actor, phase: 'defense', tags: actionTagsOf(rollContext), other: null, otherRole: 'attacker'
  });
  const red = actor.getDamageReduction(damageType, defenseContext);
  if (red.isImmune) {
    adjustedDamage = 0;
  } else {
    if (red.percent > 0) {
      const reduction = red.rounding === 'up'
        ? Math.ceil(adjustedDamage * red.percent)
        : Math.floor(adjustedDamage * red.percent);
      adjustedDamage = Math.max(0, adjustedDamage - reduction);
    }
    if (red.flat > 0) {
      adjustedDamage = Math.max(0, adjustedDamage - red.flat);
    }
    // Health Bars ×N (p. 165): the same division the damage pipeline makes before the slot arithmetic
    adjustedDamage = Math.floor(adjustedDamage / (Number(red.hbFactor) || 1));
  }

  const damageAfterTemp = Math.max(0, adjustedDamage - tempHp);
  const hpPerBar = COGCombatMetrics.getHpPerBar(actor);

  const barsRemoved = Math.floor(damageAfterTemp / hpPerBar);
  const damageToHp = barsRemoved * hpPerBar;
  const wouldDropToZero = (hpBefore - damageToHp) <= 0;
  return { damageToHp, wouldDropToZero };
}

/** Whether a round-damage formula is empty. */
const isBlankFormula = (expr) => !expr || (typeof expr === 'string' && !expr.trim());

/** What a landed debuff adds to its round damage (a coated weapon's poison): a whole number, 0 or more. */
const debuffRoundBonus = (debuff) => Math.max(0, Math.floor(Number(firstScalar(debuff.system?.roundDamageBonus, 0)) || 0));

/** Bring a light-gated debuff's Paused state up to the band its bearer stands in at this tick. */
async function syncRoundEndLight(actor, combatant) {
  await syncLightGates(actor, combatant?.token ?? actor.token ?? null);
}

/** The skipped rows of debuffs with round damage that the light paused: the card keeps its "not in bright light" line. */
function lightSkipRows(actor, combatant, ctx) {
  return (actor.items || []).filter(i => i.type === 'debuff' && pausedByLight(i) && !isBlankFormula(i.system?.damagePerRound)).map(debuff => ({
    type: 'debuff', skipped: 'light', combatantId: combatant.id, combatantName: combatant.name, actorId: actor.id,
    actorName: actor.name, itemName: publicDebuffName(debuff), itemId: debuff.id, lightGate: debuff.system.lightGate, round: ctx.round
  }));
}

/**
 * Tick every debuff with `damagePerRound` on one actor.
 * @returns {Promise<Array<object>>} result rows
 */
export async function roundEndDebuffEffects(actor, combatant, ctx) {
  const rows = [];
  // A light-gated debuff follows its bearer's light: bring its Paused state up to the band the bearer stands in at this tick
  await syncRoundEndLight(actor, combatant);
  // Every Debuff is paused while the actor is in a zero zone (its clock still runs; it just does nothing)
  const zonePaused = isEffectPaused(actor);
  const debuffs = (actor.items || []).filter(i => i.type === 'debuff' && debuffInForce(i, { paused: zonePaused }));
  for (const debuff of debuffs) {
    const dmgExpr = debuff.system?.damagePerRound;
    if (isBlankFormula(dmgExpr)) continue;

    const bonus = debuffRoundBonus(debuff);
    const damageVal = (await ctx.evaluate(dmgExpr, actor)) + bonus;
    const formula = bonus ? `${dmgExpr}+${bonus}` : dmgExpr;
    if (damageVal > 0) {
      const damageType = debuff.system?.damageType || 'Physical';
      const hpBefore = Number(actor.system?.attributes?.hp?.value ?? 0);

      // The debuff is the action; nothing acts on it from outside, so the damage has no owner and no other party
      const rollContext = serializeRollContext(buildRollContext({ actor: null, phase: 'damage', item: debuff, other: null }));
      const { damageToHp, wouldDropToZero } = fatalDebuffPreview(actor, damageType, damageVal, rollContext);

      let conCheckRes;
      if (zeroHealthOutcome(actor) === ZERO_HEALTH.DYING && hpBefore > 0 && wouldDropToZero && damageToHp > 0) {
        conCheckRes = await actor.checkFatalDebuffProtection(debuff, damageVal, { floor: ctx.floor });
        if (conCheckRes?.avoided) {
          rows.push({
            type: 'debuff',
            combatantId: combatant.id,
            combatantName: combatant.name,
            actorId: actor.id,
            actorName: actor.name,
            itemName: publicDebuffName(debuff),
            itemId: debuff.id,
            damageType,
            formula,
            rolledValue: damageVal,
            actualDamage: 0,
            avoidedDamage: damageVal,
            hpBefore,
            hpAfter: hpBefore,
            conCheck: {
              total: conCheckRes.roll?.total,
              dc: conCheckRes.dc,
              success: true
            },
            debuffEnded: true,
            round: ctx.round
          });
          continue;
        }
      }

      const applyRes = await actor.applyDamage(damageVal, {
        damageType,
        attackName: publicDebuffName(debuff) || 'Debuff Damage',
        attackType: 'Condition',
        ignoreDR: true,
        rollContext,
        combat: ctx.combat
      });

      const hpAfter = Number(actor.system?.attributes?.hp?.value ?? 0);
      const actualDamage = applyRes?.actualDamage ?? Math.max(0, hpBefore - hpAfter);

      rows.push({
        type: 'debuff',
        combatantId: combatant.id,
        combatantName: combatant.name,
        actorId: actor.id,
        actorName: actor.name,
        itemName: publicDebuffName(debuff),
        itemId: debuff.id,
        damageType,
        formula,
        rolledValue: damageVal,
        actualDamage,
        hpBefore,
        hpAfter,
        round: ctx.round
      });
    }
  }
  // A debuff the light paused with round damage still leaves its line on the card: it did nothing because of the light
  rows.push(...lightSkipRows(actor, combatant, ctx));
  return rows;
}

/**
 * The pending round-end damage stamped on the actor (12.19, a spell's Rank die that lands at the round's end): each due
 * entry of this combat is applied like any round-end damage, then cleared. A target already down takes it through the
 * damage pipeline too (Question 3792 a).
 * @returns {Promise<Array<object>>} one `pendingDamage` row per entry
 */
async function roundEndPendingDamage(actor, combatant, ctx) {
  const rows = [];
  const due = await takePendingRoundDamage(actor, { combatId: ctx.combat.id, round: ctx.round });
  for (const entry of due) {
    const hpBefore = Number(actor.system?.attributes?.hp?.value ?? 0);
    const rollContext = serializeRollContext(buildRollContext({ actor: null, phase: 'damage', other: null }));
    const res = await actor.applyDamage(entry.amount, {
      damageType: entry.damageType,
      attackName: entry.source || 'Round-end damage',
      attackType: 'Spell',
      ignoreDR: entry.ignoreDR,
      attackerActor: entry.attackerUuid ? resolveActorByUuid(entry.attackerUuid) : null,
      rollContext,
      combat: ctx.combat
    });
    const hpAfter = Number(actor.system?.attributes?.hp?.value ?? 0);
    rows.push({
      kind: 'pendingDamage',
      combatantId: combatant.id,
      combatantName: combatant.name,
      actorId: actor.id,
      actorName: actor.name,
      itemName: entry.source,
      damageType: entry.damageType,
      rolledValue: entry.amount,
      actualDamage: res?.actualDamage ?? Math.max(0, hpBefore - hpAfter),
      hpBefore,
      hpAfter,
      round: ctx.round
    });
  }
  return rows;
}

/**
 * The buffs that tick at round end: the actor's own non-suppressed buffs, then active external ones, deduped by id.
 * @returns {Array<object>}
 */
function roundEndBuffs(actor) {
  const allBuffs = [];
  const seenBuffIds = new Set();
  for (const item of (actor.items || [])) {
    if (item.type === 'buff' && !isBuffSuppressed(actor, item)) {
      allBuffs.push(item);
      seenBuffIds.add(item.id);
    }
  }
  if (typeof actor.getActiveBuffs === 'function') {
    const activeExternal = actor.getActiveBuffs() || [];
    for (const ext of activeExternal) {
      if (ext && !seenBuffIds.has(ext.id)) {
        allBuffs.push(ext);
        seenBuffIds.add(ext.id);
      }
    }
  }
  return allBuffs;
}

/**
 * Mana from every buff with `manaPerRound`, every round it is in force (every `manaCadence.every`-th round for a slower buff,
 * and times its `manaScaleBy`). A row is made when the buff restored nothing at the cap too, so the card says so. An actor
 * with no Mana is skipped.
 * @returns {Promise<Array<object>>} result rows
 */
async function roundEndBuffMana(actor, combatant, ctx) {
  const rows = [];
  const mana = actor.system?.attributes?.mana;
  if (!mana) return rows;
  for (const buff of roundEndBuffs(actor)) {
    const expr = buff.system?.manaPerRound;
    if (!expr || (typeof expr === 'string' && !expr.trim())) continue;
    const cadence = manaCadenceOf(buff);
    if (!healsOnRound(cadence, cadence.every <= 1, ctx.round)) continue;
    const base = await ctx.evaluate(expr, actor);
    const { amount: rolled, note: scaleNote } = scaledMana(buff, base, actor);
    const before = Number(actor.system.attributes.mana.value) || 0;
    const max = Number(mana.max) || 0;
    const after = restoredValue(before, rolled, max);
    if (after > before) await actor.update({ 'system.attributes.mana.value': after });
    rows.push({
      type: 'buff',
      kind: 'mana',
      combatantId: combatant.id,
      combatantName: combatant.name,
      actorId: actor.id,
      actorName: actor.name,
      itemName: buff.name,
      itemId: buff.id,
      formula: expr,
      rolledValue: rolled,
      ...(scaleNote ? { scaleNote } : {}),
      actualRestored: Math.max(0, after - before),
      manaBefore: before,
      manaAfter: Math.max(before, after),
      maxMana: max,
      round: ctx.round
    });
  }
  return rows;
}

/**
 * One buff's heal this round, for the cadenced stage: the same body as `roundEndBuffHealing` plus what the card says of its
 * Rank and cadence.
 * @returns {Promise<object|null>} the result row, or null when the buff heals nothing
 */
async function healFromBuff(actor, combatant, ctx, buff, { fast, cadence, rank }) {
  const healExpr = buff.system?.healingPerRound;
  const healVal = await ctx.evaluate(healExpr, actor);
  if (!(healVal > 0)) return null;
  const hpPerBar = COGCombatMetrics.getHpPerBar(actor);
  const hpBefore = Number(actor.system?.attributes?.hp?.value ?? actor.system?.attributes?.hp?.max ?? 0);
  const maxHp = Number(actor.system?.attributes?.hp?.max) || (10 * hpPerBar);
  const newHp = restoredValue(hpBefore, healVal, maxHp);
  // Nobody is there to confirm a heal at Clean Up: a bearer of `no-healing` is skipped and the row says so
  const gate = await confirmHealing(actor, { interactive: false });
  const actualHealed = gate.proceed ? Math.max(0, newHp - hpBefore) : 0;
  if (actualHealed > 0) {
    await actor.update({ 'system.attributes.hp.value': newHp });
    await settleHealed(actor, { before: hpBefore, after: newHp });
  }
  return {
    type: 'buff',
    combatantId: combatant.id,
    combatantName: combatant.name,
    actorId: actor.id,
    actorName: actor.name,
    itemName: buff.name,
    itemId: buff.id,
    formula: healExpr,
    rolledValue: healVal,
    actualHealed,
    hpBefore,
    hpAfter: gate.proceed ? newHp : hpBefore,
    maxHp,
    round: ctx.round,
    rank,
    cadenceEvery: cadence.every,
    fastAtStat: cadence.fastAtStat,
    fast,
    ...(buff.sourceSkillName ? { keptBy: buff.sourceSkillName } : {}),
    ...(gate.proceed ? {} : { blocked: true })
  };
}

/**
 * The cadenced buff-heal stage: every buff with `healingPerRound`, the ones the actor's held Skills
 * keep included, heals on the rounds its cadence names (a Rank at or above the Stat it names heals every round). Two sources
 * of one non-stacking buff heal once, from the highest Rank.
 * @returns {Promise<Array<object>>} result rows
 */
async function roundEndCadencedBuffHealing(actor, combatant, ctx) {
  const rows = [];
  const sources = strongestHealSources([...roundEndBuffs(actor), ...heldSkillBuffs(actor)]);
  for (const buff of sources) {
    const healExpr = buff.system?.healingPerRound;
    if (!healExpr || (typeof healExpr === 'string' && !healExpr.trim())) continue;
    const cadence = healCadenceOf(buff);
    const rank = Number(buff.system?.rank) || 0;
    const fast = healsFast(cadence, { rank, abilities: actor.system?.abilities });
    if (!healsOnRound(cadence, fast, ctx.round)) continue;
    const row = await healFromBuff(actor, combatant, ctx, buff, { fast, cadence, rank });
    if (row) rows.push(row);
  }
  return rows;
}

/** The card line under a cadenced buff's row: its Rank, who keeps it and how often it heals; empty for a plain every-round buff nothing keeps. */
function cadenceDetail(res) {
  if (!(res.cadenceEvery > 1) && !res.keptBy) return '';
  const parts = [roundEndText('COG.Buff.HealCadence.Rank', { rank: res.rank })];
  if (res.keptBy) parts.push(roundEndText('COG.Buff.HealCadence.KeptBy', { skill: res.keptBy }));
  parts.push(res.cadenceEvery > 1 ? roundEndText('COG.Buff.HealCadence.Slow', { every: res.cadenceEvery }) : roundEndText('COG.Buff.HealCadence.Fast'));
  if (res.cadenceEvery > 1 && res.fastAtStat) parts.push(roundEndText('COG.Buff.HealCadence.FastAt', { stat: String(res.fastAtStat).toUpperCase() }));
  return parts.join(', ');
}

/**
 * Equipped gear: persistent healing in bars, then the debuffs it cleanses.
 * @returns {Promise<Array<object>>} result rows
 */
export async function roundEndGearEffects(actor, combatant, ctx) {
  const rows = [];
  const equippedGear = workingGear(actor, actor.items, 'roundHealing');
  for (const gear of equippedGear) {
    const healingCfg = gear.system?.healing;
    if (!healingCfg) continue;
    const barsPerRound = Number(healingCfg.barsPerRound) || (healingCfg.hasHealing ? 1 : 0);
    if (barsPerRound > 0) {
      const healRes = await actor.applyHealingBars(barsPerRound, { interactive: false });

      rows.push({
        type: 'gearHealing',
        combatantId: combatant.id,
        combatantName: combatant.name,
        actorId: actor.id,
        actorName: actor.name,
        itemName: gear.name,
        itemId: gear.id,
        formula: `${barsPerRound} bars`,
        actualHealed: healRes?.actualHealed ?? 0,
        hpAfter: actor.system?.attributes?.hp?.value,
        ...(healRes?.blocked ? { blocked: true } : {}),
        round: ctx.round
      });
    }

    // Cleanse debuffs configured on gear
    if (Array.isArray(healingCfg.cleanseDebuffs) && healingCfg.cleanseDebuffs.length > 0) {
      for (const deb of healingCfg.cleanseDebuffs) {
        if (!deb) continue;
        await actor.cleanseDebuff(deb, { interactive: false });
      }
    }
  }
  return rows;
}

/**
 * Helper to parse and evaluate damage or healing effect expressions.
 * Supports:
 * - Flat numbers: 5, "4"
 * - Bars: "1 bar", "2 bars" (1 bar = hpPerBar)
 * - Floor variable: "1d10+F", "1d8+F" (F replaced with current floor)
 * - Dice expressions: "1d6", "2d4+2" (evaluated via Foundry Roll or fallback math)
 * @param {string|number} expr
 * @param {object} [options={}]
 * @param {Actor} [options.actor=null]
 * @param {number} [options.floor=1]
 * @returns {Promise<number>}
 */
export async function evaluateEffectFormula(expr, { actor = null, floor = 1 } = {}) {
  if (!expr && expr !== 0) return 0;
  if (typeof expr === 'number') return Math.max(0, Math.floor(expr));

  const str = String(expr).trim();
  if (!str) return 0;

  // Check for "X bar" or "X bars"
  const barMatch = str.match(BARS_EXPRESSION);
  if (barMatch) {
    const bars = parseInt(barMatch[1], 10) || 0;
    let hpPerBar = 4;
    if (actor) {
      hpPerBar = COGCombatMetrics.getHpPerBar(actor);
    } else if (actor?.system?.attributes?.hp?.hpPerBar) {
      hpPerBar = Number(actor.system.attributes.hp.hpPerBar) || 4;
    } else if (actor?.getCOGStatModifier && actor?.system?.abilities?.con?.value !== undefined) {
      hpPerBar = Math.max(1, actor.getCOGStatModifier(actor.system.abilities.con.value));
    }
    return bars * hpPerBar;
  }

  // Replace F (Floor) variable: e.g. 1d10+F or 1d8+F
  const fVal = Number(floor) || 1;
  const sanitized = str.replace(/\bF\b/gi, String(fVal));

  // If pure number:
  if (!isNaN(Number(sanitized))) {
    return Math.max(0, Math.floor(Number(sanitized)));
  }

  // Dice expression (e.g. 1d6, 1d8+1, 2d4):
  try {
    if (typeof Roll !== 'undefined') {
      const r = new Roll(sanitized);
      // v14: `evaluate()` is async and takes no `async` option (that option is deprecated); this function is async anyway.
      if (typeof r.evaluate === 'function') {
        const resolved = await r.evaluate();
        return Math.max(0, Math.floor(resolved.total || 0));
      }
    }
  } catch (err) {
    console.warn('Sprinter RPG | Could not evaluate effect roll formula:', sanitized, err);
  }

  // Fallback simple dice parsing (e.g. in test harness if Roll is minimal)
  const diceMatch = sanitized.match(/^(\d*)d(\d+)(?:\s*([+-])\s*(\d+))?$/i);
  if (diceMatch) {
    const count = parseInt(diceMatch[1], 10) || 1;
    const sides = parseInt(diceMatch[2], 10);
    const sign = diceMatch[3] === '-' ? -1 : 1;
    const mod = parseInt(diceMatch[4], 10) || 0;
    let total = 0;
    for (let i = 0; i < count; i++) {
      total += Math.floor(Math.random() * sides) + 1;
    }
    total += (sign * mod);
    return Math.max(0, total);
  }

  return 0;
}

/**
 * Post an end-of-round chat card summarizing all debuff damage and buff healing.
 * @param {Array<object>} results
 * @param {number} round
 */
export async function postRoundEndEffectsChatCard(results, round) {
  if (!globalThis.ChatMessage?.create || !results?.length) return;

  const rows = results.map(res => {
    if (res.skipped === 'light') {
      const line = roundEndText('COG.Debuff.LightGate.Skipped', { name: res.itemName, need: roundEndText(`COG.Debuff.LightGate.Needs.${res.lightGate}`) });
      return `
        <div class="cog-text-muted" style="padding: 4px 6px; border-left: 3px solid var(--cog-divider); margin-bottom: 3px; font-size: 11px;">${escapeAttr(line)} (${escapeAttr(res.actorName)})</div>
      `;
    }
    if (res.kind === 'pendingDamage') {
      return `
        <div class="cog-bg-danger-tint" style="display: flex; align-items: center; justify-content: space-between; padding: 4px 6px; border-left: 3px solid var(--cog-accent); margin-bottom: 3px; font-size: 11px;">
          <div>
            <span class="cog-text-accent" style="font-weight: bold;"><i class="fa-solid fa-bolt"></i> ${escapeAttr(castOptionText('COG.CastOption.RoundEndCard', { source: res.itemName, n: res.rolledValue, type: res.damageType }))}</span>
            <span class="cog-text"> &rarr; <strong>${escapeAttr(res.actorName)}</strong></span>
          </div>
          <div style="text-align: right;">
            <span class="cog-text-accent" style="font-weight: bold; font-size: 12px;">${res.actualDamage > 0 ? escapeAttr(`-${res.actualDamage} HP`) : 'No Health Bar lost'}</span>
            <span class="cog-text-muted" style="font-size: 10px;"> (${escapeAttr(res.hpAfter)} HP)</span>
          </div>
        </div>
      `;
    }
    if (res.type === 'debuff') {
      if (res.conCheck?.success) {
        return `
          <div class="cog-bg-success-tint" style="display: flex; align-items: center; justify-content: space-between; padding: 4px 6px; border-left: 3px solid var(--cog-success); margin-bottom: 3px; font-size: 11px;">
            <div>
              <span class="cog-text-success" style="font-weight: bold;"><i class="fa-solid fa-shield-heart"></i> ${escapeAttr(res.itemName)}</span>
              <span class="cog-text"> &rarr; <strong>${escapeAttr(res.actorName)}</strong></span>
              <span class="cog-text-success" style="font-size: 10px;"> (CON Check ${escapeAttr(res.conCheck.total)} vs DC ${escapeAttr(res.conCheck.dc)}: SUCCESS)</span>
            </div>
            <div style="text-align: right;">
              <span class="cog-text-success" style="font-weight: bold; font-size: 11px;">DAMAGE AVOIDED (${escapeAttr(res.itemName)} Ended!)</span>
              <span class="cog-text-muted" style="font-size: 10px;"> (${escapeAttr(res.hpAfter)} HP)</span>
            </div>
          </div>
        `;
      }
      return `
        <div class="cog-bg-danger-tint" style="display: flex; align-items: center; justify-content: space-between; padding: 4px 6px; border-left: 3px solid var(--cog-accent); margin-bottom: 3px; font-size: 11px;">
          <div>
            <span class="cog-text-accent" style="font-weight: bold;"><i class="fa-solid fa-skull"></i> ${escapeAttr(res.itemName)}</span>
            <span class="cog-text-muted" style="font-size: 10px;"> (${escapeAttr(res.damageType || 'Physical')})</span>
            <span class="cog-text"> &rarr; <strong>${escapeAttr(res.actorName)}</strong></span>
            ${res.conCheck && !res.conCheck.success ? `<span class="cog-text-accent" style="font-size: 10px;"> (CON Check ${escapeAttr(res.conCheck.total)} vs DC ${escapeAttr(res.conCheck.dc)}: FAILED)</span>` : ''}
          </div>
          <div style="text-align: right;">
            <span class="cog-text-accent" style="font-weight: bold; font-size: 12px;">${res.actualDamage > 0 ? escapeAttr(`-${res.actualDamage} HP`) : 'No Health Bar lost'}</span>
            <span class="cog-text-muted" style="font-size: 10px;"> (${escapeAttr(res.hpAfter)} HP)</span>
          </div>
        </div>
      `;
    } else if (res.kind === 'mana') {
      const line = roundEndText('COG.Buff.ManaPerRound.Row', { name: res.itemName, n: res.actualRestored, after: res.manaAfter, max: res.maxMana });
      return `
        <div class="cog-bg-info-tint" style="padding: 4px 6px; border-left: 3px solid var(--cog-info); margin-bottom: 3px; font-size: 11px;">
          <span class="cog-text-info" style="font-weight: bold;"><i class="fa-solid fa-bolt"></i> ${escapeAttr(line)}</span>
          <span class="cog-text"> &rarr; <strong>${escapeAttr(res.actorName)}</strong></span>
        </div>
      `;
    } else {
      return `
        <div class="cog-bg-success-tint" style="display: flex; align-items: center; justify-content: space-between; padding: 4px 6px; border-left: 3px solid var(--cog-success); margin-bottom: 3px; font-size: 11px;">
          <div>
            <span class="cog-text-success" style="font-weight: bold;"><i class="fa-solid fa-sparkles"></i> ${escapeAttr(res.itemName)}</span>
            <span class="cog-text"> &rarr; <strong>${escapeAttr(res.actorName)}</strong></span>
            ${cadenceDetail(res) ? `<div class="cog-text-muted" style="font-size: 10px;">${escapeAttr(cadenceDetail(res))}</div>` : ''}
          </div>
          <div style="text-align: right;">
            <span class="cog-text-success" style="font-weight: bold; font-size: 12px;">${res.blocked ? 'Cannot be healed' : escapeAttr(`+${res.actualHealed} HP`)}</span>
            <span class="cog-text-muted" style="font-size: 10px;"> (${escapeAttr(res.hpAfter)}/${escapeAttr(res.maxHp)} HP)</span>
          </div>
        </div>
      `;
    }
  }).join('');

  const content = `
    <div class="cog-chat-card cog-round-end-card" style="border: 2px solid var(--cog-panel-border); border-radius: 4px; overflow: hidden; font-family: 'Oswald', sans-serif;">
      <div class="cog-dark cog-bg-header-fill cog-text-on-fill" style="padding: 6px 10px; font-weight: bold; font-size: 12px; text-transform: uppercase; display: flex; justify-content: space-between; align-items: center;">
        <span><i class="fa-solid fa-hourglass-end"></i> End of Round ${escapeAttr(round)} Effects</span>
        <span style="font-size: 10px; opacity: 0.85;">${results.filter(r => !r.skipped).length} Triggered</span>
      </div>
      <div class="cog-bg-surface" style="padding: 6px 8px;">
        ${rows}
      </div>
    </div>
  `;

  return globalThis.ChatMessage.create({
    content,
    speaker: { alias: 'Combat Tracker' }
  });
}

/** The last round whose end effects ran, kept on the combat so a reload does not run them twice. */
const ROUND_END_EFFECTS_ROUND_FLAG = 'roundEndEffectsRound';

/**
 * Automatically trigger all debuffs that cause damage and all buffs that cause healing
 * across all combatants at the end of a combat round. Guarded per round: a second call for the same round (even
 * after the in-memory set is lost) returns nothing.
 * @param {object} combat
 * @param {number} [round=combat.round]
 * @returns {Promise<Array<object>>} List of applied effects
 */
export async function triggerRoundEndEffects(combat, round = combat.round) {
  const r = Number(round) || 1;
  combat._triggeredRoundEndEffects = combat._triggeredRoundEndEffects || new Set();
  const roundKey = `${combat.id || 'active'}-round-${r}`;
  const doneRound = Number(readFlag(combat, ROUND_END_EFFECTS_ROUND_FLAG)) || 0;
  if (combat._triggeredRoundEndEffects.has(roundKey) || doneRound >= r) {
    return [];
  }
  combat._triggeredRoundEndEffects.add(roundKey);
  await writeFlag(combat, ROUND_END_EFFECTS_ROUND_FLAG, r);

  const currentFloor = getCurrentFloor();

  const results = [];
  const combatantsList = Array.from(combat.combatants || []);
  const ctx = {
    combat,
    round: r,
    floor: currentFloor,
    evaluate: (expr, actor) => evaluateEffectFormula(expr, { actor, floor: currentFloor })
  };

  for (const c of combatantsList) {
    const actor = combatantActor(c);
    if (!actor) continue;
    // Per combatant: pending spell damage (12.19), then debuffs, then buffs, then equipped gear
    results.push(...await roundEndPendingDamage(actor, c, ctx));
    results.push(...await roundEndDebuffEffects(actor, c, ctx));
    results.push(...await roundEndCadencedBuffHealing(actor, c, ctx));
    results.push(...await roundEndBuffMana(actor, c, ctx));
    results.push(...await roundEndGearEffects(actor, c, ctx));
  }

  // Post Chat Card if any effects triggered
  if (results.length > 0) {
    await postRoundEndEffectsChatCard(results, r);
  }

  return results;
}
