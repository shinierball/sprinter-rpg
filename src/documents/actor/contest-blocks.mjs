/**
 * The contested-check data of a skill, spell or attack and the chat blocks that show it: the DC (or opposed score), the
 * fail debuff and its duration, and the Roll Contest button the defender's client answers (`rollContestResponse`).
 */
import { getCOGStatModifier } from './actor-constants.mjs';
import { getCurrentFloor } from './actor-environment.mjs';
import { getItemInflictedConditions } from './inflicted-conditions.mjs';
import { isAttackSkill } from '../../utils/tag/tag-mechanics.mjs';
import { offersSpellAttack } from '../../utils/attack/spell-cast-link.mjs';
import { findCatalogEntry, conditionRefTagId } from '../../content/catalog-lookup.mjs';
import { resolveReachedRankBreaks } from '../../utils/skill/rank-breaks.mjs';
import { rankBreakConditionRounds } from '../../utils/time/durations.mjs';
import { mobAttackText } from '../../utils/combat/declared-attacks.mjs';
import { getAttackDifficultyState } from './attack-targets.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { getTagDefinition } from '../../data/tag-definitions.mjs';
import { cardSummary, OMIT_ALL } from '../../utils/item-describer/card-summary.mjs';
import { countedFloorOf } from '../../utils/floor/mob-floor.mjs';

/** The debuff refs of a contest's comma-separated `onFailDebuff` (the form that rides on the card's button), each once. */
export function contestFailDebuffs(onFailDebuff) {
  return [...new Set(String(onFailDebuff ?? '').split(',').map(r => r.trim()).filter(Boolean))];
}

/**
 * Every debuff a lost contest inflicts. A Skill or spell with no attack lands its own debuffs (its tags and reached Upgrades) only on
 * those who lose its contest ("Those who believe gain..."), so they join the contest's own fail debuff here.
 * @returns {string} comma-separated refs, the contest's own first
 */
function failDebuffsOf(actor, item, ownRef, options) {
  if (item.type === 'spell' ? offersSpellAttack(item) : item.type !== 'skill' || isAttackSkill(item)) return ownRef;
  const replaced = conditionRefTagId(item.system?.contest?.onFailDebuff ?? '');
  const taken = new Set([ownRef, replaced].filter(Boolean).map(r => conditionRefTagId(r)));
  const others = getItemInflictedConditions(actor, item, { castOption: options.resolvedCastOption }).filter(tag => !taken.has(conditionRefTagId(tag)));
  return [ownRef, ...others].filter(Boolean).join(',');
}

/** The names of a contest's fail debuffs, as the card prints them. */
const failDebuffLabel = (ref) => getTagDefinition(ref)?.label || ref;

/**
 * Evaluate contested/opposed check parameters and DC for an item (spell or skill)
 * @param {COGItem} item
 * @param {object} [options={}]
 * @returns {object|null}
 */
export function getContestData(actor, item, options = {}) {
  const sys = item?.system || {};
  const contest = sys.contest || {};
  if (!contest.hasContest) return null;

  const contestType = (contest.contestType || 'dc').toLowerCase().trim();
  const targetStat = (contest.targetStat || 'dex').toLowerCase().trim();
  const targetSkill = (contest.targetSkill || '').trim();

  // Initiator rank & stat
  const isAttackItem = item.type === 'attack';
  const rank = Math.max(
    Number(isAttackItem ? sys.toHitRank : (item.modifiedRank ?? sys.modifiedRank ?? item.effectiveRank ?? sys.rank)) || 0,
    1
  );
  const statKey = ((isAttackItem ? sys.toHitStat : sys.stat) || 'int').toLowerCase().trim();
  let statMod = Number(actor.system?.abilities?.[statKey]?.mod);
  if (Number.isNaN(statMod) || statMod === undefined) {
    const statVal = Number(actor.system?.abilities?.[statKey]?.value ?? 10);
    statMod = getCOGStatModifier(statVal);
  }
  statMod = Math.max(0, statMod);

  // Cumulative rank break bonuses
  const resolvedBreaks = resolveReachedRankBreaks(item, rank);
  const dcBonus = resolvedBreaks.contest.dcBonus || 0;
  const upgradedFailDebuff = (resolvedBreaks.contest.onFailDebuff || '').trim();

  // A reached DC bonus raises the DC whether it is calculated or a custom value.
  const customDC = Number(contest.customDC) || 0;
  let calculatedDC = customDC > 0 ? customDC + dcBonus : Math.max(10, 10 + rank + statMod + dcBonus);
  // A mob attack's Difficulty is N+F like its to-hit (3.48 section 3.3): the Floor is added. Attack items only.
  if (isAttackItem && actor.type === 'mob') {
    const floor = Number(options.floor ?? countedFloorOf(actor, getCurrentFloor())) || 0;
    // The stat-block number: the card adds the mob's Action shift once (renderAttackContestBlock, E6.10 D-M4).
    const state = customDC > 0 ? null : getAttackDifficultyState(actor, item, floor);
    calculatedDC = state ? state.base + state.floor + dcBonus : customDC + dcBonus + floor;
  }

  const onFailDebuff = failDebuffsOf(actor, item, upgradedFailDebuff || (contest.onFailDebuff || '').trim(), options);
  // The reached breaks' durationBonus makes the fail debuff last (structured rounds + bonus) rounds (Q-B3, 3.10).
  // Resolved here, at the contest's rank: the save is rolled on the defender's client, so the number rides on the card.
  const durationRounds = onFailDebuff ? rankBreakConditionRounds(item, rank) : 0;
  const onFailNotes = (contest.onFailNotes || '').trim();
  const onSuccessNotes = (contest.onSuccessNotes || '').trim();

  return {
    hasContest: true,
    contestType,
    targetStat,
    targetSkill,
    rank,
    statKey,
    statMod,
    dcBonus,
    dc: calculatedDC,
    customDC,
    onFailDebuff,
    durationRounds,
    onFailNotes,
    onSuccessNotes
  };
}

/**
 * The contest block of an attack card (3.48-9). Mobs never roll: when every target is a mob the card shows the
 * save's DC for the GM to adjudicate instead of a roll button; otherwise the button's handler skips mob defenders.
 * @param {COGItem} attackItem
 * @param {Array<{actor?: Actor}>} [targetResults]
 * @param {number} [initiatorTotal] the attack total an opposed contest compares against
 * @param {{ shift?: number, label?: string|null }} [opts] a mob's +/-5 net Advantage on its Action, added to a numeric save Difficulty
 * @returns {Promise<string>}
 */
export async function renderAttackContestBlock(actor, attackItem, targetResults = [], initiatorTotal = 10, { shift = 0, label = null } = {}) {
  const baseData = getContestData(actor, attackItem);
  if (!baseData) return '';
  const shifted = Number(shift) || 0;
  const contestData = shifted !== 0 && Number.isFinite(Number(baseData.dc)) ? { ...baseData, dc: Number(baseData.dc) + shifted } : baseData;
  const shiftNote = shifted !== 0 && contestData !== baseData
    ? ` ${mobAttackText('COG.MobAttack.SaveShift', { sign: shifted > 0 ? '+' : '\u2212', n: Math.abs(shifted), label: label ?? mobAttackText('COG.MobAttack.FlatLabel') })}.`
    : '';
  return await mobAwareContestBlock(actor, attackItem, contestData, initiatorTotal, targetResults, shiftNote);
}

/**
 * The contest block of a Skill or Spell card for its targets. Mobs never roll (Question
 * 2930 a), as on an attack card.
 * @param {COGItem} item
 * @param {object|null} contestData `getContestData`
 * @param {number} initiatorTotal
 * @param {Array<object>} [targets] the card's in-range targets: actors, tokens or `{ actor }` rows
 * @returns {Promise<string>}
 */
export async function contestBlockHtml(actor, item, contestData, initiatorTotal, targets = []) {
  if (!contestData) return '';
  return await mobAwareContestBlock(actor, item, contestData, initiatorTotal, targets);
}

/**
 * Split the defenders: non-mobs (or no targets yet) get the Roll button marked `data-no-mob-roll`; mob defenders get the
 * printed Difficulty for the GM and, when the contest inflicts a Debuff, one GM-only Apply button each.
 * @param {string} [shiftNote] an attack's Action-shift sentence (`renderAttackContestBlock`)
 * @returns {Promise<string>}
 */
async function mobAwareContestBlock(actor, item, contestData, initiatorTotal, targets = [], shiftNote = '') {
  const defenders = targets.map(t => t?.actor ?? t).filter(a => a && typeof a === 'object');
  const mobs = defenders.filter(a => a.type === 'mob');
  const rollers = defenders.length - mobs.length;
  if (mobs.length === 0 || rollers > 0) {
    const challengeHtml = renderContestChallengeBlock(actor, item, contestData, initiatorTotal, { noMobRoll: true });
    const shiftHtml = shiftNote ? `<div class="cog-contest-dc-shift cog-text-muted" style="font-size: 10px;">${escapeAttr(shiftNote.trim())}</div>` : '';
    return `${challengeHtml}${shiftHtml}${mobs.length ? await mobAdjudicationHtml(actor, item, contestData, initiatorTotal, mobs, { named: true }) : ''}`;
  }
  return await mobAdjudicationHtml(actor, item, contestData, initiatorTotal, mobs, { shiftNote });
}

/**
 * The GM-only button that puts one fail debuff on one foe (the shared Inflict handler and relay).
 * @param {object} item the Skill or spell whose contest it is
 * @param {object} foe the actor that failed
 * @param {string} debuff a ref of `contestFailDebuffs`
 * @param {number} rounds how long the debuff lasts, 0 for the debuff's own length
 * @param {{ bound?: boolean }} [opts] `bound`: it lands on this foe only, whatever the GM has targeted (the others may have resisted)
 * @returns {string}
 */
export function failDebuffButtonHtml(item, foe, debuff, rounds, { bound = false } = {}) {
  const label = failDebuffLabel(debuff);
  const boundAttr = bound ? ` data-bound-target-uuid="${escapeAttr(foe.uuid)}"` : '';
  const tip = bound ? `Only ${foe.name}, whoever you have targeted.` : `Your targeted tokens take it first; with none targeted, ${foe.name}.`;
  return `<button type="button" class="cog-apply-condition-btn cog-apply-debuff-btn cog-bg-accent-fill cog-text-on-fill" data-action="crawlerApplyCondition" data-gm-only="true" data-condition-tag="${escapeAttr(debuff)}" data-debuff-name="${escapeAttr(label)}" data-target-uuid="${escapeAttr(foe.uuid)}"${boundAttr} data-duration-rounds="${rounds}" data-item-name="${escapeAttr(item?.name || 'Ability')}" data-tooltip-text="${escapeAttr(tip)}" style="width: 100%; margin-top: 4px; border: 1px solid var(--cog-accent-strong-fill); border-radius: 3px; padding: 4px; font-size: 11px; cursor: pointer; font-weight: bold;"><i class="fa-solid fa-skull"></i> Failed: apply [${escapeAttr(label)}] to ${escapeAttr(foe.name)}${rounds > 0 ? ` for ${rounds} rounds` : ''}</button>`;
}

/**
 * The GM's half of a contest against mobs: the printed Difficulty, the fail and success notes, and a GM-only
 * `crawlerApplyCondition` button per mob (the shared Inflict handler and relay; not pressing it is the pass), and what the
 * Debuff does, as a mob's own failed response card would have shown.
 * @returns {Promise<string>}
 */
async function mobAdjudicationHtml(actor, item, contestData, initiatorTotal, mobs, { named = false, shiftNote = '' } = {}) {
  const stat = contestData.targetStat.toUpperCase();
  const dcText = contestData.contestType === 'opposed' ? `opposed vs ${initiatorTotal}` : `DC ${contestData.dc}`;
  const who = named ? ` for ${mobs.map(m => m.name).join(', ')}` : '';
  const failNotes = contestData.onFailNotes ? `<div class="cog-text-accent-strong" style="font-size: 11px;"><em>Failure: ${escapeAttr(contestData.onFailNotes)}</em></div>` : '';
  const successNotes = contestData.onSuccessNotes ? `<div class="cog-text-success" style="font-size: 11px;"><em>Success: ${escapeAttr(contestData.onSuccessNotes)}</em></div>` : '';
  const debuffs = contestFailDebuffs(contestData.onFailDebuff);
  const rounds = Math.max(0, Math.floor(Number(contestData.durationRounds) || 0));
  const buttons = mobs.flatMap(mob => debuffs.map(debuff => ({ mob, debuff }))).map(({ mob, debuff }) => failDebuffButtonHtml(item, mob, debuff, rounds)).join('');
  const summaryHtml = debuffs.length ? await cardSummary(null, OMIT_ALL, { actor, effects: debuffs.map(ref => ({ kind: 'debuffs', ref })) }) : '';
  return `<div class="cog-contested-challenge cog-text-muted" style="margin: 6px 0; font-size: 11px;"><i class="fa-solid fa-scale-balanced"></i> ${escapeAttr(stat)} check, ${escapeAttr(dcText)}.${escapeAttr(shiftNote)} Mobs do not roll: the GM adjudicates the save${escapeAttr(who)}.${failNotes}${successNotes}${buttons}${summaryHtml}</div>`;
}

/**
 * Render interactive contested challenge HTML block for chat cards
 * @param {COGItem} item
 * @param {object} contestData
 * @param {number} [initiatorTotal=10]
 * @param {{ noMobRoll?: boolean }} [opts] the button carries `data-no-mob-roll` (the handler skips mob defenders)
 * @returns {string}
 */
function renderContestChallengeBlock(actor, item, contestData, initiatorTotal = 10, { noMobRoll = false } = {}) {
  if (!contestData || !contestData.hasContest) return '';
  const isOpposed = contestData.contestType === 'opposed';
  const targetLabel = contestData.targetSkill
    ? `${findCatalogEntry('skills', contestData.targetSkill)?.name || contestData.targetSkill} (${contestData.targetStat.toUpperCase()})`
    : `${contestData.targetStat.toUpperCase()} Check`;
  const thresholdLabel = isOpposed
    ? `Opposed vs Initiator Roll (${initiatorTotal})`
    : `DC ${contestData.dc}`;

  const failRounds = Math.max(0, Math.floor(Number(contestData.durationRounds) || 0));
  const failDebuffHtml = contestData.onFailDebuff
    ? `<div class="cog-text-accent" style="font-size: 11px; margin-top: 2px;"><i class="fa-solid fa-skull"></i> <strong>On Failure:</strong> Inflicts <strong>${contestFailDebuffs(contestData.onFailDebuff).map(ref => `[${escapeAttr(ref)}]`).join(' ')}</strong>${failRounds > 0 ? ` for ${failRounds} rounds` : ''}</div>`
    : '';
  const failNotesHtml = contestData.onFailNotes
    ? `<div class="cog-text-accent-strong" style="font-size: 11px; margin-top: 2px;"><em>Failure: ${escapeAttr(contestData.onFailNotes)}</em></div>`
    : '';
  const successNotesHtml = contestData.onSuccessNotes
    ? `<div class="cog-text-success" style="font-size: 11px; margin-top: 2px;"><em>Success: ${escapeAttr(contestData.onSuccessNotes)}</em></div>`
    : '';

  return `
    <div class="cog-contested-challenge cog-bg-magic-tint cog-text-magic" style="margin: 8px 0; padding: 8px 10px; border: 2px solid var(--cog-magic); border-radius: 4px; font-size: 12px; font-family: var(--font-primary, sans-serif);">
      <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px; border-bottom: 1px dashed var(--cog-border-muted); padding-bottom: 4px;">
        <div class="cog-text-magic" style="font-weight: bold; font-size: 12px; display: flex; align-items: center; gap: 6px;">
          <i class="fa-solid fa-scale-balanced"></i> ${isOpposed ? 'OPPOSED CONTEST' : 'CONTESTED CHECK'}
        </div>
        <span class="cog-bg-magic-fill cog-text-on-fill" style="font-weight: bold; font-size: 10px; padding: 2px 6px; border-radius: 3px; text-transform: uppercase;">
          ${escapeAttr(thresholdLabel)}
        </span>
      </div>
      <div class="cog-text" style="font-size: 11px; margin-top: 2px;">
        Opposing Roll: <strong>${escapeAttr(targetLabel)}</strong>
        ${isOpposed ? ` • Initiator Score: <strong>${escapeAttr(initiatorTotal)}</strong>` : ` • Challenge DC: <strong>${escapeAttr(contestData.dc)}</strong>`}
      </div>
      ${failDebuffHtml}
      ${failNotesHtml}
      ${successNotesHtml}
      <button type="button" class="cog-btn cog-roll-contest-btn cog-bg-magic-fill cog-text-on-fill" data-action="crawlerRollContest"${noMobRoll ? ' data-no-mob-roll="1"' : ''}
        data-initiator-uuid="${escapeAttr(actor.uuid)}"
        data-initiator-name="${escapeAttr(encodeURIComponent(actor.name))}"
        data-item-name="${escapeAttr(encodeURIComponent(item?.name || 'Ability'))}"
        data-item-id="${escapeAttr(item?.id || item?._id || '')}"
        data-contest-type="${escapeAttr(contestData.contestType)}"
        data-target-stat="${escapeAttr(contestData.targetStat)}"
        data-target-skill="${escapeAttr(encodeURIComponent(contestData.targetSkill || ''))}"
        data-dc="${escapeAttr(contestData.dc)}"
        data-initiator-total="${escapeAttr(initiatorTotal)}"
        data-on-fail-debuff="${escapeAttr(encodeURIComponent(contestData.onFailDebuff || ''))}"
        data-source-rank="${Number(contestData.rank) || 0}"
        data-duration-rounds="${failRounds}"
        data-on-fail-notes="${escapeAttr(encodeURIComponent(contestData.onFailNotes || ''))}"
        data-on-success-notes="${escapeAttr(encodeURIComponent(contestData.onSuccessNotes || ''))}"
        style="width: 100%; margin-top: 6px; border: 1px solid var(--cog-magic-fill); border-radius: 3px; padding: 5px; font-size: 11px; cursor: pointer; font-weight: bold; font-family: var(--font-primary, sans-serif); display: flex; align-items: center; justify-content: center; gap: 6px;">
        <i class="fa-solid fa-dice-d20"></i> Roll Opposed Contest (${escapeAttr(targetLabel)})
      </button>
    </div>
  `;
}
