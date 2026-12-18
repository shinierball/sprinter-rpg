/**
 * The Opposed Spell Check: the caster rolls 1d20 + Rank + the spell's Stat Mod once and compares it with
 * 10 + Floor + each foe's Mod in the opposed Stat (the Opposed Difficulty of a check card, `difficultyFor`). A foe the
 * roll beats takes the contest's fail debuffs, offered as the GM's Apply buttons.
 */
import { buildRollContext, extendContext } from '../../utils/roll/roll-context.mjs';
import { collectCheckToHit } from '../../utils/attack/per-target-to-hit.mjs';
import { collectNaturalRange, naturalRangeTag } from '../../utils/roll/natural-range.mjs';
import { castRankOf } from '../../utils/skill/rank-source.mjs';
import { difficultyFor, newRollId, difficultyLineText } from '../../utils/roll/check-difficulty.mjs';
import { buildCheckRecord, combatRefFor, rollerTokenIdOf, CHECK_RECORD_FLAG, outcomeIdOf, isSuccessOutcome } from '../../utils/roll/check-assists.mjs';
import { foeEntryFor } from '../../chat/actions/check-difficulty.mjs';
import { COGSessionEngine } from '../session/session-engine.mjs';
import { getRollAdvantageState } from './combat-rolls.mjs';
import { checkRerollStamp } from './check-reroll-stamp.mjs';
import { contestFailDebuffs, failDebuffButtonHtml } from './contest-blocks.mjs';
import { getCurrentFloor } from './actor-environment.mjs';
import { extractD20Result } from '../session/roll-outcomes.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { getSceneEpoch } from './dungeon-time.mjs';

/** Whether a cast is an Opposed Spell Check: a contest of type `opposed` on a spell that offers no attack. */
export const isOpposedSpellCast = (contestData, cast) => contestData?.contestType === 'opposed' && !cast.offersAttack;

/**
 * Roll the check and judge it against every target.
 * @param {Actor} actor the caster
 * @param {Item} spell
 * @param {object} opts the cast's options
 * @param {object} contest `getContestData` of the spell
 * @param {object[]} targets the in-range targets (`cast.contestTargets`): actors, tokens or `{ actor }` rows
 * @returns {Promise<{ roll: Roll, flags: object, results: object[], advState: object, naturals: object }>} `flags` hold the check record; the card block is `opposedCheckHtml`
 */
export async function rollOpposedSpellCheck(actor, spell, opts, contest, targets) {
  const statKey = contest.statKey;
  const statMod = Number(actor.system?.abilities?.[statKey]?.mod) || 0;
  const rank = castRankOf(spell, opts);
  const foes = targets.map((t) => t?.actor ?? t).filter((a) => a && typeof a === 'object');
  const baseContext = buildRollContext({ actor, phase: 'check', item: spell, check: ['skill', 'spell'], stat: statKey, other: foes[0] });
  const advState = getRollAdvantageState(actor, { rollType: 'spell', skipEvadeAdvantage: true, stat: statKey, item: spell, options: opts, rollContext: baseContext });
  const rollContext = extendContext(baseContext, { disadvantaged: advState.mode === 'disadvantage' });
  const { mods } = collectCheckToHit(actor, rollContext, { keys: ['checkModifiers'], targetActors: foes });
  const naturals = collectNaturalRange(actor, rollContext);
  const dice = mods.diceParts.length > 0 ? ` + ${mods.diceParts.join(' + ')}` : '';
  const roll = await new Roll(`${advState.formula} + ${rank + statMod + mods.flatBonus}${dice}`, { rank, mod: statMod }).evaluate();
  const rollId = newRollId();
  COGSessionEngine.recordRoll({ actor, roll, type: 'spell', name: `${spell.name} (Spell Check)`, isUntrained: false, rollId }).catch(() => {});
  actor.awardPopularityForRoll(roll, { context: rollContext, options: opts, naturals }).catch(() => {});

  const floor = getCurrentFloor();
  const d20 = extractD20Result(roll);
  const stat = contest.targetStat;
  const results = foes.map((foe) => {
    const difficulty = difficultyFor({ mode: 'opposed', stat, foe: foeEntryFor(foe, stat, actor) }, { floor });
    const beaten = isSuccessOutcome(outcomeIdOf(roll.total, difficulty.value, d20, naturals));
    return { foe, difficulty, beaten };
  });
  const first = results[0]?.difficulty ?? null;
  const stamp = checkRerollStamp(rollContext, spell);
  const flags = {
    ...stamp.flags,
    [CHECK_RECORD_FLAG]: buildCheckRecord({
      kind: 'skill', itemUuid: stamp.itemUuid, scene: getSceneEpoch(), roller: actor, rollerTokenId: rollerTokenIdOf(actor), roll,
      combat: combatRefFor(actor), tags: [...rollContext.tags], contextTags: [...rollContext.tags], rollId, stat: statKey, opposedStat: stat, floor, naturals,
      dc: first ? first.value : null,
      difficulty: first ? { ...first, standing: false, by: '', at: Date.now() } : null,
      targets: results.map((r) => ({ actorId: r.foe.id, actorUuid: r.foe.uuid, name: r.foe.name, dc: r.difficulty.value, bonus: 0 }))
    })
  };
  return { roll, flags, results, advState, naturals };
}

/**
 * The card's block of `rollOpposedSpellCheck`: the total, then each foe's Difficulty, the result, and the fail debuff buttons of the foes beaten. With no
 * target only the total shows (the check card's own Difficulty controls take it from there).
 */
export function opposedCheckHtml(spell, contest, { roll, results, advState, naturals }) {
  const fails = contestFailDebuffs(contest.onFailDebuff);
  const rounds = Math.max(0, Math.floor(Number(contest.durationRounds) || 0));
  const head = `<div class="cog-contested-challenge cog-text-magic" style="margin: 6px 0; font-size: 12px;"><i class="fa-solid fa-scale-balanced"></i> <strong>${escapeAttr(spell.name)}</strong>: Spell Check <strong>${escapeAttr(roll.total)}</strong> vs ${escapeAttr(contest.targetStat.toUpperCase())}${escapeAttr(advState.label ? ` (${advState.label})` : '')}${naturalRangeTag(naturals)}</div>`;
  const rows = results.map(({ foe, difficulty, beaten }) => {
    const line = `<div class="cog-text-muted" style="font-size: 11px;">${escapeAttr(foe.name)}: ${escapeAttr(difficultyLineText(difficulty))} - <strong>${beaten ? 'Beaten' : 'Resisted'}</strong></div>`;
    return line + (beaten ? fails.map((debuff) => failDebuffButtonHtml(spell, foe, debuff, rounds, { bound: true })).join('') : '');
  }).join('');
  const notes = [contest.onFailNotes && `Failure: ${contest.onFailNotes}`, contest.onSuccessNotes && `Success: ${contest.onSuccessNotes}`].filter(Boolean);
  return head + rows + notes.map((n) => `<div class="cog-text-muted" style="font-size: 11px;"><em>${escapeAttr(n)}</em></div>`).join('');
}
