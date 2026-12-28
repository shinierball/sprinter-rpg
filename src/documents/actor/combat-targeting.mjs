/**
 * Combat: the Evade roll.
 */

import { sanitizeObstacleCheckRef } from '../../utils/obstacle/obstacle-check-ref.mjs';
import { COGSessionEngine } from '../session/session-engine.mjs';
import { newRollId } from '../../utils/roll/check-difficulty.mjs';
import { getCurrentFloor } from './actor-environment.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { evadeExtrasWaived } from '../../utils/attack/evade-link.mjs';
import { CHECK_TAGS } from '../../utils/tag/tag-mechanics.mjs';
import { buildCheckRecord, classifyEvade, combatRefFor, rollerTokenIdOf, CHECK_RECORD_FLAG } from '../../utils/roll/check-assists.mjs';
import { checkRerollStamp } from './check-reroll-stamp.mjs';
import { collectCheckModifiers, collectRollAdvantage, collectEvadeOutcome } from '../../utils/roll/damage-modifiers.mjs';
import { cameraParts, consumeArmedCamera } from '../../utils/roll/cameras.mjs';
import { buildRollContext, extendContext, resolveRollToggles, resolveRowAdvantage, actionTagsOf, roleTagsOf } from '../../utils/roll/roll-context.mjs';
import { escapeAttr, trustedHtml } from '../../utils/escape-attr.mjs';
import { mobAttackText } from '../../utils/combat/declared-attacks.mjs';
import { aboardState, isEvadeNearMiss, isHeadOn, occupantEvadeLine } from '../../utils/vehicle/vehicle-combat.mjs';
import { markDodgeForEvade } from './actor-advancement.mjs';
import { withFlags } from '../../utils/flags.mjs';
import { gateActionBlock, actionBlockApplies } from './action-block.mjs';

const vehicleText = (key, fallback) => {
  const text = globalThis.game?.i18n?.localize?.(key);
  return text && text !== key ? text : fallback;
};

/**
 * What an Evade roll adds, from the settled roll context (toggles already resolved): the stat and gear numbers, the
 * context's rows, the advantage state and the area outcome. Pure and sync: `rollEvade` rolls it, the combat simulator
 * reads it.
 * @param {object} actor
 * @param {object} rollContext the Evade's RollContext after its ticked situations
 * @param {object} [opts]
 * @param {string[]} [opts.extraAdvantages] reasons the roller has Advantage ("Warned by Max")
 * @param {string[]} [opts.extraDisadvantages] reasons the roller has Disadvantage (Playing to the Cameras)
 * @returns {{ flat: number, diceParts: string[], advantage: { mode: string, formula: string, label: string },
 *   areaOutcome: string, dexMod: number, items: number, buffs: number, breakdown: string[],
 *   movingLine: { amount: number, label: string }|null }}
 *   `flat` is the whole flat number added to the d20 (Dex Mod + items + buffs + flat rows + a moving vehicle's Buff);
 *   `areaOutcome` is what an area attack's Evade gives (`'half'` unless an `evadeOutcome` row says otherwise)
 */
export function evadeRollPlan(actor, rollContext, { extraAdvantages = [], extraDisadvantages = [] } = {}) {
  const dexMod = actor.system.abilities?.dex?.mod ?? 0;
  const evadeAttr = actor.system.attributes?.evade;
  const items = Number(evadeAttr?.items ?? evadeAttr?.gear) || 0;
  // Manual bonus plus the derived total of the active buffs' evade modifiers (`fromBuffs`).
  const buffs = (Number(evadeAttr?.buffs) || 0) + (Number(evadeAttr?.fromBuffs) || 0);
  const rowMods = collectCheckModifiers(actor, rollContext);
  const found = collectRollAdvantage(actor, rollContext);
  const advantage = resolveRowAdvantage({
    advantages: [...found.advantages, ...(Array.isArray(extraAdvantages) ? extraAdvantages : [])],
    disadvantages: [...found.disadvantages, ...(Array.isArray(extraDisadvantages) ? extraDisadvantages : [])]
  });
  // 3.44e: a moving vehicle adds its Evade Buff to someone aboard (0 head-on).
  const movingLine = occupantEvadeLine(actor, { headOn: isHeadOn(rollContext) });
  // Area Evade outcome: `evadeOutcome` rows against this Evade's context (a tag such as `rule.evade-area-full` carries
  // one). The worse outcome for the defender wins; none = half.
  const areaOutcome = collectEvadeOutcome(actor, rollContext).areaOutcome ?? 'half';
  return {
    flat: dexMod + items + buffs + rowMods.flatBonus + (movingLine?.amount ?? 0),
    diceParts: rowMods.diceParts,
    advantage,
    areaOutcome,
    dexMod,
    items,
    buffs,
    breakdown: rowMods.breakdown,
    movingLine
  };
}

/**
 * Roll Evade check against incoming attack DC
 * @param {object} [options={}]
 * @param {number} [options.targetDC] - Incoming fixed Evade DC
 * @param {number} [options.attackTotal] - Incoming attack total (fallback for opposed checks)
 * @param {string} [options.attackerName] - Name of the attacker
 * @param {number} [options.floor] - Dungeon floor
 * @param {boolean} [options.foldFloor=false] - The attacker is a mob whose Floor reads folded into its numbers: the Major Fail lines name no Floor
 * @param {boolean} [options.isArea=false] - Whether the attack has an area of effect
 * @param {string|null} [options.attackMessageId] - The attack message this Evade answers (links it to the damage card's apply)
 * @param {boolean} [options.appliedBefore=false] - Damage from that attack was already applied to this crawler
 * @param {boolean} [options.ruleBreak=false] - A confirmed Rule Break (a second Evade against the same attack)
 * @param {object} [options.obstacle] - The obstacle reference of an Evade rolled against a trap: p. 80's Floor bonus and double damage do not apply to it
 * @param {string[]} [options.extraAdvantages] - Reasons the roller has Advantage ("Warned by Max")
 * @param {boolean} [options.gmRequired=false] - A Check the GM called for: it spends no Action (p. 85)
 * @param {boolean} [options.freeEvade=false] - The first Evade against a disadvantaged mob attack: it spends no Action (E6.10)
 */
export async function rollEvade(actor, options = {}) {
  // Every entry point (sheet button, attack card, tracker drawer) lands here: a bearer who cannot take Actions asks first.
  // A caller that already asked passes `actionBlockChecked`; a declined Evade rolls nothing.
  if (actionBlockApplies(actor, 'evade', options)) {
    const blockGate = await gateActionBlock(actor, 'evade', { options });
    if (!blockGate.proceed) return null;
    if (blockGate.ruleBreak) options = { ...options, ruleBreak: true };
  }
  // Context tags: `check.evade`, `stat.dex` and any ticked `situation.*` toggle. Rows (flat, dice, advantage)
  // from race, class, gear, buffs and skills apply when their condition matches.
  // The other party is the attacker (`attacker.*`) and the attack's own tags (`shape.aoe`) join the context, both
  // from the attack card's context the Evade button carried (`options.rollContext`, a parsed card context).
  const attack = options.rollContext && typeof options.rollContext === 'object' ? options.rollContext : null;
  const attacker = attack?.actorUuid ? resolveActorByUuid(attack.actorUuid) : null;
  const baseContext = buildRollContext({
    actor, phase: 'check', check: 'evade', stat: 'dex', tags: [...actionTagsOf(attack)],
    other: attacker ?? null, otherRole: 'attacker', otherTags: attacker ? undefined : roleTagsOf(attack, 'self')
  });
  const toggles = await resolveRollToggles(actor, baseContext, options, { cameras: true });
  const rollContext = extendContext(baseContext, { situations: toggles.situations });
  // Playing to the Cameras (E6.10): one extra Disadvantage reason, recorded on the card.
  const camera = cameraParts(actor, toggles.cameras, getCurrentFloor());
  const plan = evadeRollPlan(actor, rollContext, {
    extraAdvantages: options.extraAdvantages,
    extraDisadvantages: camera.disadvantages
  });
  const { dexMod, items, buffs, movingLine, advantage: rowAdv } = plan;
  const formula = `${rowAdv.formula} + ${plan.flat}${plan.diceParts.map(d => ` + ${d}`).join('')}`;
  const roll = await new Roll(formula).evaluate();

  const parts = [`DEX Mod ${dexMod}`];
  if (items) parts.push(`Items ${items >= 0 ? '+' : ''}${items}`);
  if (buffs) parts.push(`Buffs ${buffs >= 0 ? '+' : ''}${buffs}`);
  parts.push(...plan.breakdown);
  if (movingLine) parts.push(movingLine.label);
  if (rowAdv.mode !== 'normal') parts.push(rowAdv.label);
  if (options.freeEvade === true) parts.push(mobAttackText('COG.MobAttack.FreeEvadeLine'));
  if (options.evadeActionSpent === true) parts.push(mobAttackText('COG.MobAttack.EvadeCoveredLine'));

  const rollId = newRollId();
  COGSessionEngine.recordRoll({
    actor,
    roll,
    type: 'stat',
    name: 'Evade Roll',
    isUntrained: false,
    rollId,
    // The Evade Action is spent once a round (9.17): a free or already covered Evade is no new Action.
    spendsAction: options.freeEvade !== true && options.evadeActionSpent !== true && options.gmRequired !== true
  }).catch(() => {});
  actor.awardPopularityForRoll(roll, { context: rollContext, options }).catch(() => {});

  let resultHtml = '';
  let flavor = `<strong>${escapeAttr(actor.name)}</strong>: Evade Roll (1d20 + ${escapeAttr(parts.join(' + '))})`;

  const targetDC = options.targetDC !== undefined && options.targetDC !== null
    ? Number(options.targetDC)
    : (options.attackTotal !== undefined && options.attackTotal !== null ? Number(options.attackTotal) : null);

  let isEvaded = null;
  const isArea = Boolean(options.isArea === true || options.isArea === 'true');
  const areaOutcome = isArea ? plan.areaOutcome : 'half';
  let evadeOutcome = 'normal';
  let damageMultiplier = 1;
  // The book's Evade failure results (E6.4): a Major Fail (short by 10 or more) adds the Floor number to the damage and a
  // Natural 1 (the kept d20 without modifiers, a Critical Fail) doubles it. Both are recorded for the damage card's apply.
  let floorBonus = 0;
  let double = false;
  let naturalOne = false;
  const floorNumber = Number(options.floor) || getCurrentFloor();
  // The attack card says the attacker is a mob whose Floor reads folded: the Major Fail lines name no Floor
  const foldFloor = options.foldFloor === true;
  // This evader takes no Floor bonus or doubling from a failed Evade: the card words it and a reroll keeps it
  const waiveExtras = evadeExtrasWaived(actor);

  if (targetDC !== null) {
    const d20Face = roll?.dice?.[0]?.total ?? roll?.terms?.[0]?.results?.[0]?.result ?? null;
    const verdict = classifyEvade({ total: roll.total, dc: targetDC, d20: d20Face, isArea, areaOutcome, floor: floorNumber, attackExtras: !sanitizeObstacleCheckRef(options.obstacle), foldFloor, waiveExtras });
    ({ isEvaded, evadeOutcome, damageMultiplier, floorBonus, double, naturalOne } = verdict);
    const { bannerText, bannerBg, bannerBorder } = verdict;
    const attackerLabel = options.attackerName ? ` vs ${options.attackerName}` : '';
    const dcLabel = options.targetDC !== undefined ? `DC ${targetDC}` : `Attack Roll ${targetDC}`;
    flavor = `<strong>${escapeAttr(actor.name)}</strong>: Evade Roll${escapeAttr(attackerLabel)} (vs ${dcLabel}): 1d20 + ${escapeAttr(parts.join(' + '))}`;

    // 548 a: an Evade Near Miss by someone aboard sends the hit to the vehicle.
    const nearMissVehicle = !isEvaded && !isArea && isEvadeNearMiss({ total: roll.total, dc: targetDC, d20: d20Face }) ? aboardState(actor)?.vehicle : null;
    resultHtml = `
      <div class="cog-evade-result-banner cog-bg-dyn cog-text-on-fill" style="--cog-bg-dyn: ${bannerBg}; margin-top: 6px; padding: 4px 8px; border-radius: 3px; font-family: var(--font-primary, 'Oswald', sans-serif); font-size: 12px; font-weight: bold; text-align: center; text-transform: uppercase; border: 1px solid ${bannerBorder};">
        <i class="fa-solid ${isEvaded ? 'fa-shield-halved' : 'fa-burst'}"></i>
        ${escapeAttr(bannerText)}
        <span style="font-size: 10px; font-weight: normal; margin-left: 4px;">(${escapeAttr(roll.total)} vs ${targetDC})</span>
      </div>
    `;
    if (nearMissVehicle) {
      resultHtml += `<button type="button" class="cog-vehicle-near-miss-btn" data-action="crawlerHitVehicle" data-vehicle-uuid="${escapeAttr(nearMissVehicle.uuid)}" style="margin-top: 4px; cursor: pointer;"><i class="fa-solid fa-car-burst"></i> ${escapeAttr(vehicleText('COG.Vehicle.NearMiss.Button', 'Hits the vehicle'))}</button>`;
    }
  }

  if (typeof options.splashNote === 'string' && options.splashNote && resultHtml) {
    resultHtml += `
      <div class="cog-evade-splash-note" style="margin-top: 4px; font-size: 11px; opacity: 0.8;">${escapeAttr(options.splashNote)}</div>
    `;
  }

  if (options.appliedBefore === true && resultHtml) {
    resultHtml += `
      <div class="cog-evade-applied-note" style="margin-top: 4px; font-size: 11px;">Damage from this attack was already applied to ${escapeAttr(actor.name)}. Undo it on the damage card and apply again to use this Evade.</div>
    `;
  }

  const rollHtml = typeof roll.render === 'function' ? trustedHtml(await roll.render()) : '';
  const content = rollHtml ? `${rollHtml}${resultHtml}` : (resultHtml || undefined);
  const attackMessageId = typeof options.attackMessageId === 'string' && options.attackMessageId ? options.attackMessageId : null;

  const rerollStamp = checkRerollStamp(rollContext);
  const message = await roll.toMessage(withFlags({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: `${flavor}${camera.noteHtml}`,
    content
  }, {
    isEvadeRoll: true,
    ...camera.flags,
    evadeTotal: roll.total,
    targetDC,
    attackTotal: targetDC,
    isEvaded,
    isArea,
    evadeOutcome,
    damageMultiplier,
    floorBonus,
    double,
    // The Natural 1 is kept apart from the doubling: a waiver clears `double` but the Evade was still a Critical Fail
    ...(naturalOne ? { naturalOne } : {}),
    ...(foldFloor ? { foldFloor } : {}),
    ...(waiveExtras ? { waiveExtras } : {}),
    attackMessageId,
    evaderUuid: actor.uuid,
    ...(options.ruleBreak === true ? { ruleBreak: true } : {}),
    ...(options.freeEvade === true ? { freeEvade: true } : {}),
    ...rerollStamp.flags,
    [CHECK_RECORD_FLAG]: buildCheckRecord({
      kind: 'evade',
      itemUuid: rerollStamp.itemUuid,
      roller: actor,
      rollerTokenId: rollerTokenIdOf(actor),
      roll,
      combat: combatRefFor(actor),
      tags: [CHECK_TAGS.evade],
      dc: targetDC,
      evade: { isArea, areaOutcome, floor: floorNumber, foldFloor, waiveExtras },
      obstacle: options.obstacle,
      rollId,
      stat: 'dex',
      floor: floorNumber
    })
  }));
  await consumeArmedCamera(actor);
  await markDodgeForEvade(actor);
  return message;
}
