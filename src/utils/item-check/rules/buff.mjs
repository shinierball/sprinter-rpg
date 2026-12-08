/**
 * src/utils/item-check/rules/buff.mjs
 * A buff that changes nothing: no stat grant, defense, damage, attack or check row, and none of the other things a buff
 * can do (a Skill, Spell or Rank grant row, healing, limbs, senses, light, popularity, stat substitutions, mana or recovery rows,
 * reactions, Amazing Success triggers, or a registered tag: an active buff's tags join its holder's tag set, where the engine's
 * queries and rule flags read them).
 */
import { registerItemRule, finding } from '../registry.mjs';
import { rowFindings } from '../rows.mjs';
import { classifyBuff } from '../../effects/buff-classify.mjs';
import { liveRows, itemTagIds } from '../read.mjs';
import { hasSenseOverride, collectSenses } from '../../character/senses.mjs';
import { debuffTimersOf } from '../../effects/debuff-timers.mjs';
import { manaCadenceOf } from '../../effects/heal-cadence.mjs';
import { BARS_EXPRESSION } from '../../damage/resource-restore.mjs';
import { isNonEmptyTagQuery } from '../../tag/tag-query.mjs';

const OTHER_ROW_ARRAYS = ['vehicleModifiers', 'manaCostModifiers', 'recoveryModifiers', 'statSubstitutions', 'popularityTriggers', 'eventTriggers', 'reactions', 'asTriggers'];

/**
 * Whether a buff has any effect besides its per-round heal: a row `classifyBuff` reads, or one of the other things above.
 * @param {object} item a buff definition @param {{ tags: { get: Function } }} ctx
 */
export function hasEffectBesidesHeal(item, ctx) {
  const kinds = classifyBuff(item.system);
  return !(kinds.length === 1 && kinds[0] === 'other') || hasOtherEffect({ ...item, system: { ...item.system, healingPerRound: '' } }, ctx);
}

/** Whether a buff does anything besides the rows `classifyBuff` reads. */
function hasOtherEffect(item, ctx) {
  const sys = item.system ?? {};
  const limbs = sys.limbModifiers ?? {};
  return liveRows(item, 'grants').some((g) => g.kind !== undefined && g.kind !== 'stat')
    || OTHER_ROW_ARRAYS.some((key) => liveRows(item, key).length > 0)
    || Boolean(String(sys.healingPerRound ?? '').trim())
    || Boolean(String(sys.manaPerRound ?? '').trim())
    || ['arms', 'legs', 'hands'].some((limb) => Number(limbs[limb]) !== 0 && limbs[limb] !== undefined)
    || Boolean(sys.light?.bright > 0 || sys.light?.dim > 0)
    // `senses` is one object, read as the engine reads it
    || hasSenseOverride(collectSenses(null, [item]))
    || itemTagIds(item).some((id) => Boolean(ctx.tags.get(id)));
}

/** A Rank raise row that reads the Rank of its carrier does nothing on an item that is not a buff (a buff alone has a Rank). */
registerItemRule('*', (item) => {
  if (item.type === 'buff') return [];
  const rows = Array.isArray(item.system?.grants) ? item.system.grants : [];
  return rows.some((g) => g?.kind === 'rank_raise' && g.floorFrom === 'rank') ? [finding('grant.floor-from-rank', 'warning', 'system.grants')] : [];
});

registerItemRule('buff', (item, ctx) => {
  const out = [];
  const kinds = classifyBuff(item.system);
  // A debuff timer is an effect of the buff in force (it needs no row `classifyBuff` reads); a Skill that keeps the buff applied reads it too
  if (kinds.length === 1 && kinds[0] === 'other' && !hasOtherEffect(item, ctx) && !debuffTimersOf(item).length) out.push(finding('buff.no-rows', 'warning', 'system.grants'));
  out.push(...debuffTimerFindings(item));
  if (BARS_EXPRESSION.test(String(item.system?.manaPerRound ?? '').trim())) out.push(finding('buff.mana-bars', 'warning', 'system.manaPerRound'));
  out.push(...manaCadenceFindings(item));
  out.push(...rowFindings(item, ctx));
  return out;
});

/** A timer row that matches no debuff (no tags) or has no usable time (not a clock unit, or no time) ends nothing. */
function debuffTimerFindings(item) {
  const out = [];
  liveRows(item, 'debuffTimers').forEach((row, i) => {
    const data = { row: i + 1 };
    if (!isNonEmptyTagQuery(row.condition)) out.push(finding('buff.timer-no-query', 'warning', `system.debuffTimers[${i}].condition`, data));
    else if (!debuffTimersOf({ system: { debuffTimers: [row] } }).length) out.push(finding('buff.timer-bad-time', 'warning', `system.debuffTimers[${i}].after`, data));
  });
  return out;
}

/** A race or class writes its stat rows once, at the Floor it is applied on, so a row that reads the Floor is frozen there. */
function floorRowFindings(item) {
  const rows = Array.isArray(item.system?.grants) ? item.system.grants : [];
  return rows.some((g) => g?.kind === 'stat' && g.valueFrom === 'floor') ? [finding('grant.value-from-floor-identity', 'warning', 'system.grants')] : [];
}
registerItemRule('race', floorRowFindings);
registerItemRule('class', floorRowFindings);

/** A Mana cadence or scale with no Mana each round to apply it to restores nothing. */
function manaCadenceFindings(item) {
  const sys = item.system ?? {};
  const set = manaCadenceOf(item).every > 1 || Boolean(String(sys.manaScaleBy?.source ?? '').trim());
  return set && !String(sys.manaPerRound ?? '').trim() ? [finding('buff.mana-cadence-without-mana', 'warning', 'system.manaPerRound')] : [];
}

/** An `activate` trigger fires on the Use of its own activated buff; on anything else it never fires. */
registerItemRule('*', (item) => {
  const activatable = item?.type === 'buff' && item.system?.activation?.enabled === true;
  return !activatable && liveRows(item, 'eventTriggers').some((row) => row.event === 'activate')
    ? [finding('row.activate-not-activatable', 'warning', 'system.eventTriggers')]
    : [];
});
