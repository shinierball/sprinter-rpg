/**
 * Disarming a placed trap (core book pp. 185, 258). A crawler next to a found, armed trap presses Disarm in the Search window and
 * rolls Backfire when they own it, else an owned skill the trap's disarm query names, else an Int Stat Check; each success
 * counts toward the trap's `disarm.checks`, and the last one takes the trap apart. A failed check makes no progress. A Major
 * Fail or a Natural 1 gives the GM a button that springs the trap on the disarmer, so a reroll that lifts the degree first is
 * honoured and nothing hurts on its own. The active GM's client settles the card; only it writes documents.
 */
import { langText } from '../../utils/lang-text.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { obstaclesNear } from '../../utils/obstacle/obstacles-in-reach.mjs';
import { SEARCH_ROWS, registerSearchRow } from '../../utils/obstacle/search-rows.mjs';
import { TRAP_TAGS } from '../../data/tag-vocabulary.mjs';
import { registerObstacleCheckKind } from '../../data/rules/obstacle-rules.mjs';
import { SEARCH_REACH_FEET } from '../../data/rules/detect-rules.mjs';
import { BACKFIRE_QUERY, backfireMinutes, disarmRoute, disarmSpecOf, disarmChecksNeeded } from '../../data/rules/disarm-rules.mjs';
import { minutesToSeconds } from '../../utils/time/day-clock.mjs';
import { COG_ROLL_OUTCOMES, degreeRank } from '../session/roll-outcomes.mjs';
import { ownedSkillsByQuery } from '../actor/skill-by-query.mjs';
import { advanceDungeonTime } from '../actor/actor-environment.mjs';
import { behaviorOf, springTrap, disableTeleportBehaviors, retireButtons } from './trap-spring.mjs';

const text = langText({
  'COG.Obstacle.Disarm.Row': 'Disarm',
  'COG.Obstacle.Disarm.PickTitle': 'Disarm with',
  'COG.Obstacle.Disarm.Progress': 'Disarm checks: {done} of {needed}.',
  'COG.Obstacle.Disarm.Done': '{name} is disarmed.',
  'COG.Obstacle.Disarm.NoProgress': 'No progress.',
  'COG.Obstacle.Disarm.Step': 'One check done: {done} of {needed}.',
  'COG.Obstacle.Disarm.Minutes': 'Takes {minutes} minutes.',
  'COG.Obstacle.Disarm.Advance': 'Advance time {minutes} min',
  'COG.Obstacle.Disarm.Advanced': 'The clock ran on {minutes} minutes.',
  'COG.Obstacle.Disarm.Stat': 'No disarm skill owned: an Int Stat Check, for the GM to accept.',
  'COG.Obstacle.Disarm.Crafted': 'Deconstruct: GM\'s call.',
  'COG.Obstacle.Disarm.Slipped': '{name} slipped.',
  'COG.Obstacle.Disarm.Spring': 'Spring on {name}',
  'COG.Obstacle.Disarm.Sprung': 'Sprung on {name}.'
});

const DISARM_KIND = 'disarm';
const SUCCESS_RANK = degreeRank(COG_ROLL_OUTCOMES.SUCCESS);
const MAJOR_FAIL_RANK = degreeRank(COG_ROLL_OUTCOMES.MAJOR_FAILURE);

export const isSuccess = (outcome) => degreeRank(outcome) >= SUCCESS_RANK;
/** A Major Fail or a Natural 1: the degrees that put the spring button on the GM's copy (p. 258, "their dice did it"). */
export const isSlip = (outcome) => degreeRank(outcome) >= 0 && degreeRank(outcome) <= MAJOR_FAIL_RANK;
const hasQuery = (q) => Boolean(q?.all?.length || q?.any?.length || q?.none?.length);

// ---------------------------------------------------------------------------------------------------------------
// Which skill
// ---------------------------------------------------------------------------------------------------------------

/**
 * How an actor would disarm something with a trap's disarm fields (a placed trap, or a mob generator's `skill` row): the route
 * (`backfire`, `skill`, `stat`), the skill items to roll (more than one means the disarmer picks), the Difficulty spec and, for
 * Backfire, the minutes it takes.
 * @param {object} actor
 * @param {{ disarm?: { query?: object, dc?: number|null, checks?: number } }} trap the disarm fields
 * @param {object} findSpec the Difficulty spec used when no `dc` is typed
 * @returns {{ route: 'backfire'|'skill'|'stat', options: object[], spec: object, minutes: number }}
 */
export function disarmPlanFor(actor, trap, findSpec) {
  const backfire = ownedSkillsByQuery(actor, BACKFIRE_QUERY)[0] ?? null;
  const others = backfire || !hasQuery(trap.disarm?.query) ? [] : ownedSkillsByQuery(actor, trap.disarm.query);
  const { route, options } = disarmRoute({ backfire, others });
  return {
    route,
    options: options.map((entry) => entry.item),
    spec: disarmSpecOf(trap, findSpec, route),
    minutes: route === 'backfire' ? backfireMinutes(backfire.rank) : 0
  };
}

/** How an actor would disarm a placed trap. @param {object} behavior the trap behaviour document */
const disarmPlan = (actor, behavior) => disarmPlanFor(actor, behavior.system.trap, behavior.system.findSpec);

/** Ask the disarmer which of their skills to roll (DialogV2 with one button per skill). Null when closed. */
async function chooseSkill(items) {
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  if (typeof DialogV2?.wait !== 'function') return null;
  const picked = await DialogV2.wait({
    window: { title: text('COG.Obstacle.Disarm.PickTitle') },
    content: '',
    buttons: items.map((item, i) => ({ action: `pick${i}`, label: item.name })),
    rejectClose: false
  });
  const match = typeof picked === 'string' ? /^pick(\d+)$/.exec(picked) : null;
  return match ? items[Number(match[1])] ?? null : null;
}

/**
 * Roll a disarm check for an actor against a trap. The card carries a `disarm` reference naming the trap and the token; the
 * GM's client counts it.
 * @param {object} actor
 * @param {object} behavior the trap behaviour document
 * @param {{ tokenUuid?: string }} [options]
 * @returns {Promise<object|null>} the card, or null when the disarmer closed the skill pick
 */
async function rollDisarm(actor, behavior, { tokenUuid = '' } = {}) {
  return rollDisarmPlan(actor, disarmPlan(actor, behavior), { kind: DISARM_KIND, targetUuid: behavior.uuid, tokenUuid, ruleBreak: false });
}

/**
 * Roll a disarm plan's check (the picked skill, or an Int Stat Check) carrying an obstacle reference for the GM's client to settle.
 * @param {object} actor
 * @param {ReturnType<typeof disarmPlanFor>} plan
 * @param {{ kind: string, targetUuid: string, tokenUuid: string, ruleBreak: boolean }} obstacle
 * @returns {Promise<object|null>} the card, or null when the disarmer closed the skill pick
 */
export async function rollDisarmPlan(actor, plan, obstacle) {
  if (plan.route === 'stat') return actor.rollStat('int', { obstacle, difficulty: plan.spec });
  const skill = plan.options.length > 1 ? await chooseSkill(plan.options) : plan.options[0];
  return skill ? actor.rollSkill(skill, { obstacle, difficulty: plan.spec }) : null;
}

// ---------------------------------------------------------------------------------------------------------------
// Settling a disarm card (the active GM's client)
// ---------------------------------------------------------------------------------------------------------------

/** Take the trap apart: it stops being armed and its Teleport Token behaviours switch off (a zero zone beside it keeps working). */
export async function disarmTrap(behavior) {
  await behavior.update({ 'system.state.armed': false });
  await disableTeleportBehaviors(behavior.parent);
}

/**
 * The lines, notes and buttons every disarm card carries, whatever is being disarmed: the outcome line, the progress count, the
 * Stat Check or Backfire note, and Backfire's "advance the clock" button on a success. The caller adds what is its own (a trap's
 * crafted note, the slip button).
 * @param {{ plan: ReturnType<typeof disarmPlanFor>, roller: object, outcome: string, done: number, needed: number, cleared: boolean, name: string, kind: string }} card
 */
export function disarmCardParts({ plan, roller, outcome, done, needed, cleared, name, kind }) {
  const lines = [];
  if (cleared && isSuccess(outcome)) lines.push({ text: text('COG.Obstacle.Disarm.Done', { name }), tone: 'good' });
  else if (isSuccess(outcome)) lines.push({ text: text('COG.Obstacle.Disarm.Step', { done, needed }), tone: 'good' });
  else lines.push({ text: text('COG.Obstacle.Disarm.NoProgress'), tone: 'neutral' });
  const notes = [text('COG.Obstacle.Disarm.Progress', { done, needed })];
  const buttons = [];
  if (plan.route === 'stat') notes.push(text('COG.Obstacle.Disarm.Stat'));
  if (plan.route === 'backfire') {
    notes.push(text('COG.Obstacle.Disarm.Minutes', { minutes: plan.minutes }));
    if (isSuccess(outcome)) buttons.push({ kind, button: 'advance', label: text('COG.Obstacle.Disarm.Advance', { minutes: plan.minutes }), data: { minutes: String(plan.minutes), actorUuid: roller.uuid } });
  }
  return { lines, notes, buttons };
}

/**
 * Count a disarm card once: a success the card had not reached before adds one to the trap's `disarmed`, and the last one
 * disarms it. A card rerolled from Fail to Success counts once; a card already counted is not counted again (settled
 * forward, so the reroll applies only what it adds).
 */
async function settleDisarm(message, { record, ref, prior, outcome }) {
  const behavior = await behaviorOf(ref.targetUuid);
  const roller = resolveActorByUuid(record.rollerUuid);
  if (!behavior || !roller) return null;
  const sys = behavior.system;
  const name = sys.name || behavior.name || '';
  const needed = disarmChecksNeeded(sys.trap);
  let done = Number(sys.state.disarmed) || 0;
  let armed = sys.state.armed !== false;
  const counted = armed && isSuccess(outcome) && !isSuccess(prior);
  if (counted) {
    done += 1;
    await behavior.update({ 'system.state.disarmed': done });
    if (done >= needed) {
      await disarmTrap(behavior);
      armed = false;
    }
  }
  const plan = disarmPlan(roller, behavior);
  const { lines, notes, buttons } = disarmCardParts({ plan, roller, outcome, done, needed, cleared: !armed, name, kind: DISARM_KIND });
  if (Array.from(sys.tags ?? []).includes(`${TRAP_TAGS.kindPrefix}crafted`)) notes.push(text('COG.Obstacle.Disarm.Crafted'));
  if (isSlip(outcome)) {
    notes.push(text('COG.Obstacle.Disarm.Slipped', { name: roller.name }));
    buttons.push({ kind: DISARM_KIND, button: 'spring', label: text('COG.Obstacle.Disarm.Spring', { name: roller.name }), data: { behaviorUuid: behavior.uuid, tokenUuid: ref.tokenUuid, cardId: message.id } });
  }
  return { result: { lines }, gmCopy: { lines: [], notes, buttons } };
}

const buttons = {
  /** Spring the trap on the disarmer with no avoid check; Land then reads the disarm card's own degree. */
  async spring(message, data) {
    const behavior = await behaviorOf(data.behaviorUuid);
    const token = data.tokenUuid ? await globalThis.fromUuid?.(data.tokenUuid) : null;
    if (!behavior || !token?.actor) return null;
    const card = await springTrap(behavior, [token], { avoid: false, cardId: data.cardId });
    await retireButtons(message, (b) => b.button !== 'spring', text('COG.Obstacle.Disarm.Sprung', { name: token.actor.name }));
    return card;
  },

  /** Take the minutes the disarm took off the floor timer and move world time on with them. */
  async advance(message, data) {
    const minutes = Math.max(0, Math.trunc(Number(data.minutes)) || 0);
    if (minutes) await advanceDungeonTime(minutesToSeconds(minutes), { actorUuid: data.actorUuid });
    await retireButtons(message, (b) => b.button !== 'advance', text('COG.Obstacle.Disarm.Advanced', { minutes }));
    return minutes;
  }
};

/** The "advance the clock" card button, shared by every disarm kind that can take Backfire's minutes. */
export const advanceButton = buttons.advance;

// ---------------------------------------------------------------------------------------------------------------
// The Search window row, and registration
// ---------------------------------------------------------------------------------------------------------------

/** Whether a trap is within the Search window's reach of the searching token. */
const inReach = (token, uuid) => obstaclesNear(token, { feet: SEARCH_REACH_FEET }).traps.some((b) => b.uuid === uuid);

/** Register the `disarm` check kind and the Search window's Disarm row. Called from `init`. */
export function registerDisarm() {
  registerObstacleCheckKind({ id: DISARM_KIND, settle: settleDisarm, queueKey: (ref) => `trap:${ref.targetUuid}`, buttons });
  registerSearchRow({
    id: 'disarm',
    label: 'COG.Obstacle.Disarm.Row',
    appliesTo: (target, ctx) => target.kind === 'trap' && !target.hidden
      && target.doc?.system?.state?.armed !== false && inReach(ctx.token, target.uuid),
    run: (actor, target, ctx) => rollDisarm(actor, target.doc, { tokenUuid: ctx.token?.uuid ?? '' })
  });
  return Object.keys(SEARCH_ROWS).includes('disarm');
}
