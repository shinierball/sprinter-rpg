/**
 * Spec builders for the two general skills of a destroyed-by-damage mob (and of any crawler who learns them): Self Destruct and
 * Contingency. Pure: each returns a `buildPayload('skill', spec)` input. The example set and the Mob Creator's Generator stage call
 * these, so the sheet, the creator and the examples all hold the same documents.
 */
import { SKILL_MAX_RANK } from '../../utils/skill/rank-limits.mjs';
import {
  SOUL_CRYSTAL_RADIUS_FEET, SOUL_CRYSTAL_SPLASH_FEET, SOUL_CRYSTAL_GRADE_FACES, SELF_DESTRUCT_DEFAULT_GRADE
} from '../rules/self-destruct-rules.mjs';
import { SELF_DESTRUCT_IDENTIFIER } from '../rules/generator-rules.mjs';

const SELF_DESTRUCT_NAME = 'Self Destruct';
const CONTINGENCY_NAME = 'Contingency';
const DEFAULT_CONTINGENCY_BARS = 2;

/** One Rank break per Rank from 2 up: each adds one die to the base damage (`baseDiceCountMod`), never a die of its own. */
function rankBreaksOf() {
  const breaks = {};
  for (let rank = 2; rank <= SKILL_MAX_RANK; rank++) breaks[`rank${rank}`] = { rank, baseDiceCountMod: '+1' };
  return breaks;
}

/**
 * Self Destruct: a burst of the Soul Crystal's size at its user (the same 50 + 50 feet at every Rank), `R d<faces> + R` Force at
 * Rank R (Table 75's `F d<n> + F` with the Rank for F), and an event row that kills its user on use.
 * @param {{ grade?: keyof typeof SOUL_CRYSTAL_GRADE_FACES, rank?: number, rankSource?: 'own'|'floor', shape?: string, name?: string }} [options]
 *   `shape: 'scene'` reaches the whole scene with no Splash ring; `name` is the skill's name and the label of its per-Rank damage row
 * @returns {object} a skill spec
 */
export function selfDestructSkillSpec({ grade = SELF_DESTRUCT_DEFAULT_GRADE, rank = 1, rankSource = 'own', shape = 'burst', name = SELF_DESTRUCT_NAME } = {}) {
  const faces = SOUL_CRYSTAL_GRADE_FACES[grade] ?? SOUL_CRYSTAL_GRADE_FACES[SELF_DESTRUCT_DEFAULT_GRADE];
  return {
    type: 'skill',
    name,
    img: 'icons/svg/explosion.svg',
    system: {
      identifier: SELF_DESTRUCT_IDENTIFIER,
      stat: 'con',
      rank,
      rankSource,
      checkType: 'none',
      hasDamage: true,
      baseDamage: { dice: `1d${faces}`, stat: 'none', damageType: 'Force' },
      description: '<p>The user is the explosion. Everything within 50 feet takes full Force damage, everything in the 50 feet beyond takes half, and the user does not attend the encore. The damage grows with the Rank; the size does not.</p>',
      tags: ['skillGroup.explosive'],
      area: shape === 'scene'
        ? { hasArea: true, shape, targetFilter: 'both' }
        : { hasArea: true, shape, radius: SOUL_CRYSTAL_RADIUS_FEET, splash: SOUL_CRYSTAL_SPLASH_FEET, targetFilter: 'both' },
      rankBreaks: rankBreaksOf(),
      damageModifiers: [{ label: name, mode: 'add', value: 1, scaleBy: { source: 'rank', scope: 'item' }, scope: 'item' }],
      eventTriggers: [{ label: SELF_DESTRUCT_NAME, event: 'use', kind: 'die', scope: 'item' }]
    }
  };
}

/**
 * Contingency: one event row that uses one named item by itself when the event happens, once a day by default (the dials stay
 * editable on the row).
 * @param {{ event?: string, atBars?: number, identifier?: string, holds?: number, oncePer?: string, limit?: number, slug?: string }} [options]
 * @returns {object} a skill spec
 */
export function contingencySkillSpec({ event = 'bars', atBars = DEFAULT_CONTINGENCY_BARS, identifier = '', holds = 1, oncePer = 'day', limit = 1, slug = 'contingency' } = {}) {
  return {
    type: 'skill',
    name: CONTINGENCY_NAME,
    img: 'icons/svg/clockwork.svg',
    system: {
      identifier: slug,
      stat: 'int',
      rank: 1,
      rankCeiling: 1,
      checkType: 'none',
      description: '<p>Set one item to be used by itself when a condition is met, once a day. While it is set, what it names is held back from ordinary use.</p>',
      eventTriggers: [{ label: CONTINGENCY_NAME, event, atBars, kind: 'use', identifier, holds, oncePer, limit, scope: 'item' }]
    }
  };
}
