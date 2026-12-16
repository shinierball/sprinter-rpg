import { COGSessionEngine } from '../session/session-engine.mjs';
import { withFlags } from '../../utils/flags.mjs';
import { sanitizeContestRef, moveLine } from '../../utils/contest/contest-roll.mjs';
import { sanitizeVehicleRef, vehicleCheckSetup, vehicleCheckKeys, withVehicleSources } from '../../utils/vehicle/vehicle-check.mjs';
import { buildCheckRecord, combatRefFor, rollerTokenIdOf, CHECK_RECORD_FLAG } from '../../utils/roll/check-assists.mjs';
import { checkRerollStamp } from './check-reroll-stamp.mjs';
import { collectCheckToHit, rollCheckTargets } from '../../utils/attack/per-target-to-hit.mjs';
import { checkTargetRecords } from '../../utils/attack/check-target-records.mjs';
import { buildRollContext, extendContext, resolveRollToggles } from '../../utils/roll/roll-context.mjs';
import { cameraParts, consumeArmedCamera } from '../../utils/roll/cameras.mjs';
import { newRollId, standingStampFor, requestedStampFor, noteStandingStamp } from '../../utils/roll/check-difficulty.mjs';
import { awardAmazingForCheckCard } from './actor-popularity.mjs';
import { getCurrentFloor } from './actor-environment.mjs';
import { attackTargetEntries, standingFoeEffectFor } from './attack-targets.mjs';
import { getRollAdvantageState } from './combat-rolls.mjs';
import { gateActionBlock, actionBlockApplies, ACTION_BLOCK_CLEAR } from './action-block.mjs';
import { escapeAttr, trustedHtml } from '../../utils/escape-attr.mjs';
import { sanitizePartyCheckRef } from '../../utils/roll/party-ref.mjs';
import { CHECK_TAGS } from '../../utils/tag/tag-mechanics.mjs';

/**
 * Roll a stat check
 * @param {COGActor} actor
 * @param {string} statKey - str, int, con, dex, cha
 * @param {object} [options] `resist: true` makes it a resistance check: the context carries `check.resist`
 */
export async function rollStat(actor, statKey, options = {}) {
  const ability = actor.system.abilities?.[statKey];
  if (!ability) return;
  // A bearer who cannot take Actions (Dying, Paralyzed) asks a Rule Break first; a declined gate rolls nothing.
  const actionBlockGate = actionBlockApplies(actor, 'check', options) ? await gateActionBlock(actor, 'check', { options }) : ACTION_BLOCK_CLEAR;
  if (!actionBlockGate.proceed) return null;

  const mod = ability.mod ?? 0;
  const statName = statKey.toUpperCase();

  // Context tags: `check.stat`, `stat.<stat>` and any ticked `situation.*` toggle
  // The roller's targets: the first is the check's subject, and the rest get a per-target total (E3.5c).
  const targetActors = attackTargetEntries(actor, options).map(e => e.actor);
  // A check made for a leg of a race or chase (3.45): `contest.race` / `contest.chase` on the context, Move Rate as a flat line
  const contest = sanitizeContestRef(options.contest);
  // A check made to board, brake or ram a vehicle (3.44d): the same context, sources and Advantage as a skill check
  const vehicleRef = sanitizeVehicleRef(options.vehicle);
  // A check made as a member of a party check card (pp. 59-60): its context carries `check.party`, and the card's ingest reads the record.
  const party = sanitizePartyCheckRef(options.partyCheck);
  const vehicleSetup = vehicleRef ? vehicleCheckSetup(actor, vehicleRef) : null;
  const vehicle = vehicleRef ? { ...vehicleRef, stat: vehicleRef.stat || statKey, advantage: Boolean(vehicleSetup?.advantage) } : null;
  const baseContext = withVehicleSources(buildRollContext({
    actor: actor, phase: 'check', check: vehicleCheckKeys(options.resist === true ? ['stat', 'resist'] : 'stat', vehicleRef), stat: statKey, other: targetActors[0],
    tags: [...(contest ? [contest.tag] : []), ...(vehicleSetup?.tags ?? []), ...(party ? [CHECK_TAGS.party] : [])]
  }), vehicleSetup);
  const toggles = await resolveRollToggles(actor, baseContext, options, { cameras: true });
  const situationContext = extendContext(baseContext, { situations: toggles.situations });
  // Playing to the Cameras (E6.10): one extra Disadvantage reason, recorded on the card.
  const camera = cameraParts(actor, toggles.cameras, getCurrentFloor());

  // Advantage rows read the context before `situation.disadvantaged` exists; flat and dice rows read it after.
  const advState = getRollAdvantageState(actor, {
    rollType: 'stat',
    stat: statKey,
    rollContext: situationContext,
    extraDisadvantages: camera.disadvantages,
    extraAdvantages: vehicleSetup?.advantage ? [vehicleSetup.advantage] : [],
    options
  });
  const rollContext = extendContext(situationContext, { disadvantaged: advState.mode === 'disadvantage' });
  const { mods: checkMods, targetRows } = collectCheckToHit(actor, rollContext, { targetActors });

  const moveMod = contest?.moveMod ?? 0;
  const total = mod + checkMods.flatBonus + moveMod;
  const extraDice = checkMods.diceParts.map(d => ` + ${d}`).join('');
  const formula = `${advState.formula} + ${total}${extraDice}`;
  const roll = await new Roll(formula, { mod }).evaluate();

  const rollId = newRollId();
  COGSessionEngine.recordRoll({
    actor: actor,
    roll,
    type: 'stat',
    name: `${statName} Check`,
    isUntrained: false,
    rollId,
    // A Check the GM calls for costs no Action (p. 85)
    spendsAction: options.gmRequired !== true
  }).catch(() => {});

  const modLines = moveLine(contest) ? [...checkMods.breakdown, moveLine(contest)] : checkMods.breakdown;
  const modDesc = modLines.length > 0 ? ` [${modLines.join(', ')}]` : '';
  const flavor = advState.label
    ? `<strong>${escapeAttr(actor.name)}</strong>: ${escapeAttr(statName)} Check (<strong>${escapeAttr(advState.label)}</strong>: ${escapeAttr(advState.formula)} + ${escapeAttr(statName)} Mod ${escapeAttr(mod >= 0 ? `+${mod}` : mod)}${escapeAttr(modDesc)})`
    : `<strong>${escapeAttr(actor.name)}</strong>: ${escapeAttr(statName)} Check${escapeAttr(modDesc)}`;

  const perTarget = await rollCheckTargets(roll, targetRows, rollContext, targetActors);
  // A plain check card with no Difficulty of its own takes the standing one, when the GM put it up.
  const floor = getCurrentFloor();
  // A roll asked to be born with a Difficulty (an obstacle check) takes it before the standing one
  const stamp = ((vehicle || contest) && !party ? null : requestedStampFor(options.difficulty, { floor }))
    ?? standingStampFor({ kind: 'stat', rollerType: actor.type, hasOwnDc: Boolean(vehicle || contest), floor, foeEffect: standingFoeEffectFor(actor) });
  const rerollStamp = checkRerollStamp(rollContext);
  const message = await roll.toMessage(withFlags({
    speaker: ChatMessage.getSpeaker({ actor: actor }),
    flavor: `${flavor}${camera.noteHtml}`,
    ...(perTarget.html ? { content: `${typeof roll.render === 'function' ? trustedHtml(await roll.render()) : ''}${perTarget.html}` } : {})
  }, {
    ...perTarget.flags,
    ...camera.flags,
    ...actionBlockGate.flags,
    ...(vehicle?.ruleBreak ? { ruleBreak: true } : {}),
    ...rerollStamp.flags,
    [CHECK_RECORD_FLAG]: buildCheckRecord({
      kind: 'stat',
      itemUuid: rerollStamp.itemUuid,
      roller: actor,
      rollerTokenId: rollerTokenIdOf(actor),
      roll,
      combat: combatRefFor(actor),
      tags: [...rollContext.tags],
      contextTags: [...rollContext.tags],
      targets: checkTargetRecords(perTarget.results, targetActors, stamp),
      dc: vehicle ? vehicle.dc : (stamp?.dc ?? null),
      difficulty: stamp?.difficulty ?? null,
      rollId,
      stat: statKey,
      floor,
      contest,
      party,
      vehicle,
      obstacle: options.obstacle
    })
  }));
  if (stamp) await noteStandingStamp();
  await consumeArmedCamera(actor);
  // An Amazing Success on a card born with its Difficulty (or a natural 20) pays an `amazing` Popularity row
  awardAmazingForCheckCard(message, actor, rollContext).catch(() => {});
  return message;
}
