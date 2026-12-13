/**
 * How a debuff's bearer gets out of it on their own (`system.escape` on the debuff): Burned's Dex Stat Check, Held's Escape
 * Artist Skill Check or Dex Stat Check, Take Down's Step. The check rolls through `rollStat` / `rollSkill` with a requested
 * Difficulty, like a trap disarm; a judged Success (or better) ends the debuff, a Fail leaves it for the card to show.
 * A Take Down Stand needs no roll, and asks a Rule Break when the bearer cannot take the Step.
 */
import { withFlags } from '../../utils/flags.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { confirmRuleBreak } from '../../utils/rule-break.mjs';
import { readCheckRecord, effectiveCheck, isSuccessOutcome } from '../../utils/roll/check-assists.mjs';
import { foeEntryFor } from '../../chat/actions/check-difficulty.mjs';
import { difficultyLineText } from '../../utils/roll/check-difficulty.mjs';
import { cleanTagQuery } from '../../utils/tag/tag-query.mjs';
import { skillByQuery } from './skill-by-query.mjs';
import { movementLimits } from './action-block.mjs';
import { canSwitchDebuff } from './debuff-switch.mjs';
import { publicDebuffName } from '../../utils/effects/debuff-mask.mjs';
import { STAND_UP_FEET } from '../../utils/combat/movement-budget.mjs';
import { spendMoveFeet, SPENT_FEET_REASONS } from '../combat/spent-feet.mjs';

/** The foe pick that stands for "nobody physically holds the bearer": the Difficulty is Unopposed. */
const NOT_HELD = 'not-held';

const TEXT = {
  'COG.DebuffEscape.Label.check': 'Escape',
  'COG.DebuffEscape.Label.checkBurned': 'Put out',
  'COG.DebuffEscape.Label.step': 'Stand',
  'COG.DebuffEscape.Tooltip.check': 'Roll the check that ends this',
  'COG.DebuffEscape.Tooltip.step': 'Take the 10 ft Step to stand',
  'COG.DebuffEscape.PickCheck': 'Escape {name} with',
  'COG.DebuffEscape.PickFoe': 'Held by',
  'COG.DebuffEscape.NotHeld': 'Not physically held',
  'COG.DebuffEscape.StatCheck': '{stat} Stat Check',
  'COG.DebuffEscape.SkillCheck': '{skill} Skill Check',
  'COG.DebuffEscape.Untrained': '{skill} Skill Check (untrained)',
  'COG.DebuffEscape.NoStep': '{name} cannot take the 10 ft Step ({sources}). Stand anyway as a Rule Break?',
  'COG.DebuffEscape.NoStepTitle': 'Cannot Take the Step',
  'COG.DebuffEscape.Ended': '{name} ends {debuff} ({check}: {total} vs {dc})',
  'COG.DebuffEscape.Stood': '{name} stands (10 ft Step)'
};
const text = langText(TEXT);
const STAT_NAMES = Object.freeze({ str: 'Str', dex: 'Dex', con: 'Con', int: 'Int', cha: 'Cha' });

const asArray = (list) => (Array.isArray(list) ? list : Array.from(list?.values?.() ?? list ?? []));

/** True when the debuff offers an escape and the viewer may use it (the owner or a GM). */
export function canEscapeDebuff(debuff, user = globalThis.game?.user) {
  const mode = debuff?.system?.escape?.mode;
  return (mode === 'check' || mode === 'step') && canSwitchDebuff(debuff, user);
}

/** The button label for the row: "Put out" for a damage-over-time debuff (Burned), "Escape" for another check, "Stand" for the Step. */
export function escapeLabelOf(debuff) {
  const escape = debuff?.system?.escape;
  if (escape?.mode === 'step') return text('COG.DebuffEscape.Label.step');
  const burning = String(debuff?.system?.damagePerRound ?? '').trim() !== '';
  return text(burning ? 'COG.DebuffEscape.Label.checkBurned' : 'COG.DebuffEscape.Label.check');
}

/** The tooltip of the escape button. */
export const escapeTooltipOf = (debuff) => text(`COG.DebuffEscape.Tooltip.${debuff?.system?.escape?.mode === 'step' ? 'step' : 'check'}`);

/**
 * The checks the escape offers: each listed Stat, then the Skill the query finds (the untrained stand-in when not owned).
 * @returns {{ id: string, kind: 'stat'|'skill', stat?: string, skill?: object, label: string }[]}
 */
function escapeChecks(actor, debuff) {
  const escape = debuff?.system?.escape ?? {};
  const out = [];
  for (const stat of asArray(escape.stats)) {
    out.push({ id: `stat:${stat}`, kind: 'stat', stat, label: text('COG.DebuffEscape.StatCheck', { stat: STAT_NAMES[stat] ?? stat }) });
  }
  // An empty query names no Skill (it would match every one)
  const skillQuery = cleanTagQuery(escape.skill);
  const skill = skillQuery.all.length || skillQuery.any.length || skillQuery.none.length ? skillByQuery(actor, skillQuery) : null;
  if (skill) {
    const owned = Boolean(actor.items.get(skill.id));
    out.push({ id: 'skill', kind: 'skill', skill, label: text(owned ? 'COG.DebuffEscape.SkillCheck' : 'COG.DebuffEscape.Untrained', { skill: skill.name }) });
  }
  return out;
}

/** The actors that may hold the bearer: the user's targets first, then the running combat's combatants; never the bearer. */
function possibleHolders(actor) {
  const targeted = [...(globalThis.game?.user?.targets ?? [])].map((t) => t.actor ?? t);
  const fighting = asArray(globalThis.game?.combat?.combatants).map((c) => c.actor);
  const seen = new Set();
  return [...targeted, ...fighting].filter((a) => a && a.uuid !== actor.uuid && !seen.has(a.uuid) && seen.add(a.uuid));
}

/** DialogV2 with one button per option; the picked option's `value`, or undefined when closed. */
async function pick(title, options) {
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  if (typeof DialogV2?.wait !== 'function') return undefined;
  const chosen = await DialogV2.wait({
    window: { title },
    content: '',
    buttons: options.map((o, i) => ({ action: `pick${i}`, label: o.label })),
    rejectClose: false
  });
  const match = typeof chosen === 'string' ? /^pick(\d+)$/.exec(chosen) : null;
  return match ? options[Number(match[1])]?.value : undefined;
}

/** Which of the checks to roll: the only one, else the bearer's pick. Undefined when they close the pick. */
async function chooseCheck(actor, debuff, checks) {
  if (checks.length <= 1) return checks[0];
  return pick(text('COG.DebuffEscape.PickCheck', { name: publicDebuffName(debuff) }), checks.map((c) => ({ label: c.label, value: c })));
}

/** Who holds the bearer: the foe actor, NOT_HELD, or undefined when they close the pick. */
async function chooseFoe(actor, escape) {
  const options = possibleHolders(actor).map((foe) => ({ label: foe.name, value: foe }));
  if (escape.unopposedWhenFree) options.push({ label: text('COG.DebuffEscape.NotHeld'), value: NOT_HELD });
  if (options.length <= 1) return options[0]?.value ?? null;
  return pick(text('COG.DebuffEscape.PickFoe'), options);
}

/** The requested Difficulty spec for the escape check: the book's Stat Check or Unopposed number, or Opposed to the holder's Stat Mod. */
function difficultySpecOf(actor, escape, foe) {
  if (escape.difficulty === 'opposed') {
    if (foe === NOT_HELD) return { mode: 'unopposed' };
    return { mode: 'opposed', stat: escape.opposedStat, foe: foe ? foeEntryFor(foe, escape.opposedStat, actor) : { mod: 0 } };
  }
  return { mode: escape.difficulty };
}

async function post(actor, content, flags = {}) {
  if (typeof ChatMessage === 'undefined' || typeof ChatMessage.create !== 'function') return null;
  const data = {
    speaker: ChatMessage.getSpeaker?.({ actor }) ?? { alias: actor.name },
    content: `<div class="cog-chat-card cog-escape-card"><div class="cog-card-body">${content}</div></div>`
  };
  return ChatMessage.create(Object.keys(flags).length ? withFlags(data, flags) : data);
}

/** Take Down's Stand: the Step ends the debuff; a bearer who cannot take the Step asks a Rule Break first. */
async function stand(actor, debuff, options) {
  const { step, stepSources: sources } = movementLimits(actor);
  let ruleBreak = false;
  if (step !== 'none') {
    const verdict = await confirmRuleBreak({
      title: text('COG.DebuffEscape.NoStepTitle'),
      message: text('COG.DebuffEscape.NoStep', { name: actor.name, sources: sources.join(', ') }),
      options
    });
    if (!verdict.confirmed) return { ended: false, ruleBreak: false, message: null };
    ruleBreak = verdict.ruleBreak;
  }
  await debuff.delete();
  // Standing up spends 10 ft of this turn's Move (core p. 69); a Rule Break already confirmed above covers it
  const spent = await spendMoveFeet(actor, SPENT_FEET_REASONS.stand, { feet: STAND_UP_FEET, confirmed: ruleBreak });
  ruleBreak = ruleBreak || spent.ruleBreak;
  const message = await post(actor, `<strong>${escapeAttr(text('COG.DebuffEscape.Stood', { name: actor.name }))}</strong>`, ruleBreak ? { ruleBreak: true } : {});
  return { ended: true, ruleBreak, message };
}

/** Roll the check and end the debuff on a judged Success. */
async function rollEscape(actor, debuff, escape, choice) {
  const spec = difficultySpecOf(actor, escape, choice.foe);
  const card = choice.check.kind === 'stat'
    ? await actor.rollStat(choice.check.stat, { difficulty: spec })
    : await actor.rollSkill(choice.check.skill, { difficulty: spec });
  const record = card ? readCheckRecord(card) : null;
  const judged = record ? effectiveCheck(record) : null;
  if (!judged || !isSuccessOutcome(judged.outcome)) return { ended: false, ruleBreak: false, message: card ?? null };
  const dc = record.dc ?? judged.total;
  await debuff.delete();
  const line = text('COG.DebuffEscape.Ended', { name: actor.name, debuff: publicDebuffName(debuff), check: choice.check.label, total: judged.total, dc });
  const message = await post(actor, `<strong>${escapeAttr(line)}</strong>${record.difficulty ? ` <span class="cog-text-secondary">${escapeAttr(difficultyLineText(record.difficulty))}</span>` : ''}`);
  return { ended: true, ruleBreak: false, message };
}

/**
 * The bearer's try at getting out of a debuff.
 * @param {Actor} actor the bearer
 * @param {Item} debuff the debuff row
 * @param {{ check?: string, foe?: Actor|string|null, interactive?: boolean }} [choice] the check's id (`stat:dex`, `skill`) and the
 *   holder (an actor, `'not-held'`, or none) when already known; what is missing is asked in a dialog
 * @returns {Promise<{ ended: boolean, ruleBreak: boolean, message: object|null }>}
 */
export async function escapeDebuff(actor, debuff, choice = {}) {
  const none = { ended: false, ruleBreak: false, message: null };
  const escape = debuff?.system?.escape;
  if (!actor || !escape) return none;
  if (escape.mode === 'step') return stand(actor, debuff, { interactive: choice.interactive });
  if (escape.mode !== 'check') return none;
  const checks = escapeChecks(actor, debuff);
  const check = choice.check ? checks.find((c) => c.id === choice.check) : await chooseCheck(actor, debuff, checks);
  if (!check) return none;
  let foe = choice.foe;
  if (foe === undefined && escape.difficulty === 'opposed') {
    foe = await chooseFoe(actor, escape);
    if (foe === undefined) return none;
  }
  return rollEscape(actor, debuff, escape, { check, foe });
}
