/**
 * The simulator's readers for pets, minions, auras and buffs (8.7): what a snapshot knows of a combatant that is a companion,
 * the auras it holds or can raise, the flat buffs a Skill or spell gives, and the Guide and Command options an owner or
 * controller gets for the companions in the roster. Read-only; every number comes from the function the live play calls.
 */
import { minionBuffOf } from '../../actor/minion-buff.mjs';
import { isBereftMinionBuff } from '../../actor/minion-orders.mjs';
import { guidanceApplies } from '../../actor/pet-guidance.mjs';
import { getOwnerActor } from '../../actor/actor-companions.mjs';
import { handlingSkillFor } from '../../actor/pet-checks.mjs';
import { auraEffectsOf, auraRadius, hasHostileEffects, normalizeAuraFilter } from '../../actor/aura-pulse.mjs';
import { auraRank, auraRoundsOf } from '../../actor/aura-effects.mjs';
import { spellCostPlan, isGrantedSpellOf } from '../../actor/spell-cast.mjs';
import { auraConfigOf, pulseConfigOf } from '../../../utils/area/aura-config.mjs';
import { isAuraItem } from '../../../utils/tag/tag-mechanics.mjs';
import { auraSourceUuidOf } from '../../../utils/area/aura-flags.mjs';
import { hasRuleFlag, RULE_FLAGS } from '../../../utils/tag/tag-behaviour.mjs';
import { appliedByOf, appliedBuffRowsAt, appliedBuffDuration, rowRecipients } from '../../../utils/effects/applied-buff.mjs';
import { findConditionEntry } from '../../../content/catalog-lookup.mjs';
import { kindOf } from '../../../utils/row-kinds/registry.mjs';
import { resolveReachedRankBreaks } from '../../../utils/skill/rank-breaks.mjs';
import { actingRank, castRankOf } from '../../../utils/skill/rank-source.mjs';
import { hotRoundsOf } from '../../../utils/time/hot-rounds.mjs';
import { PET_TAGS } from '../../../data/tag-vocabulary.mjs';
import { skillCheckFlat } from './sim-conditions.mjs';

const sysOf = (doc) => doc?.system ?? {};
const num = (v) => Number(v) || 0;

/**
 * What a snapshot knows of a pet or minion (`SimCompanion`), or null for any other actor. A creature holding a minion buff is a
 * minion (whatever its type); otherwise an owned or ownerless `pet` is a pet.
 */
export function companionOf(actor) {
  const buff = minionBuffOf(actor);
  if (buff) {
    const by = appliedByOf(buff) ?? {};
    return {
      role: 'minion', controllerKey: String(by.casterUuid ?? ''), guided: false, isMount: sysOf(actor).details?.isMount === true,
      selfDirected: hasRuleFlag(actor, RULE_FLAGS.selfDirected), bereft: isBereftMinionBuff(buff),
      commandCheck: hasRuleFlag(buff, RULE_FLAGS.commandCheck), commandTogether: hasRuleFlag(buff, RULE_FLAGS.commandTogether),
      group: [by.casterUuid ?? '', by.messageId ?? '', sysOf(buff).identifier ?? ''].join('|')
    };
  }
  if (actor?.type !== 'pet') return null;
  return {
    role: 'pet', controllerKey: String(getOwnerActor(actor)?.uuid ?? ''), guided: guidanceApplies(actor), isMount: sysOf(actor).details?.isMount === true,
    selfDirected: false, bereft: false, commandCheck: false, commandTogether: false, group: ''
  };
}

/** The Rank a spell is cast at, or a Skill acts at (at least 1): the Rank its rank breaks and cooldowns are read at. */
export const itemRankOf = (item) => (item.type === 'spell' ? castRankOf(item) : Math.max(actingRank(item), 1));

// -- auras ------------------------------------------------------------------------------------------------------------------

/** Whether an aura grants or inflicts anything the engine does not play (`aura-effects`): resistances, immunities, buffs, debuffs, pulse conditions, cleansing. */
function hasUnplayedAuraEffects(holder, item) {
  const pulse = pulseConfigOf(item);
  const fx = auraEffectsOf(holder, item);
  const listed = (v) => Array.isArray(v) && v.length > 0;
  return listed(pulse.grantedResistances) || listed(pulse.grantedImmunities) || listed(pulse.grantedBuffs) || listed(pulse.pulseConditions)
    || fx.friendly.cleanse.length > 0 || fx.hostile.debuffs.length > 0;
}

/**
 * The aura of an item as the engine runs it (`SimAura`).
 * @param {object} holder the actor holding the item
 * @param {object} item a gear, spell or Skill with its aura on
 * @param {{ roundsLeft: number|null }} when the rounds it has left
 */
function simAuraOf(holder, item, roundsLeft) {
  const fx = auraEffectsOf(holder, item);
  const pulse = pulseConfigOf(item);
  return {
    key: `aura:${item.id}`, itemId: item.id, sourceUuid: String(item.uuid ?? ''), radiusFeet: auraRadius(holder, item), filter: normalizeAuraFilter(auraConfigOf(item).targetFilter),
    hostile: hasHostileEffects(item), bonuses: { attack: num(pulse.attackBonus), damage: num(pulse.damageBonus), evade: num(pulse.evadeBonus) },
    tempBars: fx.friendly.tempBars, healBars: fx.friendly.healBars, isHoT: fx.friendly.isHoT, hotRounds: hotRoundsOf(pulse),
    damage: fx.hostile.damageFormula ? { formula: fx.hostile.damageFormula, type: fx.hostile.damageType } : null, roundsLeft,
    unplayed: hasUnplayedAuraEffects(holder, item)
  };
}

/** The uuids of the aura items whose stamped `<item> Aura` buff the actor already holds (`holdsAuraItem`): an aura on at the snapshot has given it to them. */
export const heldAuraSourcesOf = (actor) => Array.from(actor.items ?? []).filter((i) => i.type === 'buff').map((i) => auraSourceUuidOf(i)).filter(Boolean);

/** The auras the actor has on now (every item with `system.active` that is an aura): the rounds left when it counts them, else the whole fight. */
export function activeAurasOf(actor) {
  return Array.from(actor.items ?? []).filter((i) => i.system?.active && isAuraItem(i)).map((item) => {
    const left = num(sysOf(item).durationConfig?.remainingRounds);
    return simAuraOf(actor, item, item.type !== 'gear' && left > 0 ? left : null);
  });
}

/** The `aura` options of the actor: each Skill or spell with its aura off, which one Action raises for its Mana. */
export function auraOptionsOf(actor, cooldownOf) {
  const out = [];
  for (const item of Array.from(actor.items ?? [])) {
    if (!['spell', 'skill'].includes(item.type) || item.system?.active || !isAuraItem(item)) continue;
    const isSpell = item.type === 'spell';
    const rank = itemRankOf(item);
    const rounds = auraRoundsOf(item, resolveReachedRankBreaks(item, auraRank(actor, item)));
    out.push({
      kind: 'aura', key: `aura:${item.id}`, itemId: item.id, actionType: isSpell ? 'cast' : 'other', aura: simAuraOf(actor, item, rounds),
      ...(isSpell ? { manaCost: spellCostPlan(actor, item, {}, { isGrantedSpell: isGrantedSpellOf(item) }).manaCost } : {}), ...cooldownOf(item, rank)
    });
  }
  return out;
}

// -- flat buffs -------------------------------------------------------------------------------------------------------------

/** The arrays of a buff that carry rows the engine reads when they are flat, and the `flat` key each kind fills. */
const FLAT_KINDS = Object.freeze({
  attackModifiers: { bonus: 'toHit' },
  checkModifiers: { bonus: 'check' },
  damageModifiers: { add: 'damage' },
  defenseModifiers: { dr: 'dr', evade: 'evade' }
});
/** Every other array a buff keeps rows in: any row there makes the buff `buff-rows`. */
const OTHER_ROW_ARRAYS = Object.freeze(['manaCostModifiers', 'recoveryModifiers', 'statSubstitutions', 'reactions', 'vehicleModifiers', 'eventTriggers', 'asTriggers']);

const hasCondition = (row) => ['all', 'any', 'none'].some((k) => Array.isArray(row?.condition?.[k]) && row.condition[k].length > 0);
const rowsOf = (def, key) => (Array.isArray(sysOf(def)[key]) ? sysOf(def)[key] : []);

/** Whether a buff holds any row the engine would have to read. */
const hasRows = (def) => [...Object.keys(FLAT_KINDS), ...OTHER_ROW_ARRAYS].some((key) => rowsOf(def, key).length > 0);

/**
 * A buff's rows as one `flat` record (8.7.4), or null when any row is not a plain flat bonus (a condition, dice, a Stat, a scale,
 * another kind, or any row in another array): the buff is then listed `buff-rows`.
 * @returns {{ toHit?: number, check?: number, damage?: number, dr?: number, evade?: number }|null}
 */
function flatRecordOf(def) {
  const flat = {};
  for (const [array, kinds] of Object.entries(FLAT_KINDS)) {
    for (const row of rowsOf(def, array)) {
      if (row.disabled) continue;
      const key = kinds[kindOf(array, row)];
      if (!key || hasCondition(row) || row.dice || row.stat || row.applyScale || !Number.isFinite(Number(row.value))) return null;
      flat[key] = (flat[key] ?? 0) + Number(row.value);
    }
  }
  if (OTHER_ROW_ARRAYS.some((key) => rowsOf(def, key).length > 0)) return null;
  return Object.keys(flat).length ? flat : null;
}

/** Who a buff row reaches: `self`, one chosen ally (`one`) or every ally in reach (`all`); `null` for a row that also reaches enemies. */
function targetsOf(row, itemReach) {
  const { spec, reach } = rowRecipients(row, itemReach);
  if (spec.gather === 'self') return { targets: 'self', reachFeet: 0 };
  if (spec.gather === 'chosen') return { targets: 'one', reachFeet: reach > 0 ? reach : null };
  if (spec.gather === 'party') return { targets: 'all', reachFeet: null };
  if (spec.gather === 'allies') return reach > 0 ? { targets: 'all', reachFeet: reach } : { targets: 'self', reachFeet: 0 };
  return null;
}

/**
 * The `buff` options of the actor: one per applied-buff row of each Skill or spell whose buff is all flat and reaches only
 * allies. A buff with any other row is returned in `unread` (the snapshot lists it `buff-rows`).
 * @param {object} actor
 * @param {(item: object, rank: number) => object} cooldownOf
 * @param {(item: object) => number|null} reachOf the item's reach in feet
 * @returns {{ options: object[], unread: Array<{ itemId: string, detail: string }> }}
 */
export function buffOptionsOf(actor, cooldownOf, reachOf) {
  const options = [];
  const unread = [];
  for (const item of Array.from(actor.items ?? [])) {
    if (!['spell', 'skill'].includes(item.type)) continue;
    const isSpell = item.type === 'spell';
    const rank = itemRankOf(item);
    for (const { index, row } of appliedBuffRowsAt(item, rank)) {
      const def = findConditionEntry('buffs', row.buff);
      const flat = def ? flatRecordOf(def) : null;
      const reach = targetsOf(row, reachOf(item));
      if (!def || !flat || !reach) {
        if (def && hasRows(def)) unread.push({ itemId: item.id, detail: String(row.buff) });
        continue;
      }
      const length = appliedBuffDuration(actor, item, rank);
      const key = `buff:${item.id}:${index}`;
      options.push({
        kind: 'buff', key, itemId: item.id, actionType: isSpell ? 'cast' : 'other', ...reach,
        buff: { id: key, name: String(def.name ?? ''), rounds: length?.type === 'rounds' && length.value > 0 ? length.value : null, damageType: '', tick: null, flags: [], flatCheck: 0, flat },
        ...(isSpell ? { manaCost: spellCostPlan(actor, item, {}, { isGrantedSpell: isGrantedSpellOf(item) }).manaCost } : {}), ...cooldownOf(item, rank)
      });
    }
  }
  return { options, unread };
}

// -- orders -----------------------------------------------------------------------------------------------------------------

/**
 * The Guide and Command options a controller gets for the companions standing in the roster.
 * @param {object} controller the live actor of the owner or controller
 * @param {Array<{ id: string, sim: object }>} companions the roster entries whose owner or controller it is
 * @returns {object[]} options of kind `guide` and `command`
 */
export function orderOptionsOf(controller, companions) {
  const handling = handlingSkillFor(controller);
  // The handling check carries `pet.check.<kind>` in its context, as the live pet roll does (`skill-roll.mjs`)
  const read = (kind) => (handling ? skillCheckFlat(controller, handling, { tags: [`${PET_TAGS.checkPrefix}${kind}`] }) : null);
  const guideRead = read('guide');
  const commandRead = read('command');
  const out = [];
  const ordered = [];
  for (const { id, sim } of companions) {
    const c = sim.companions;
    if (c.role === 'pet' && c.guided && guideRead) out.push({ kind: 'guide', key: `guide:${id}`, actionType: 'check', companionId: id, checkFlat: guideRead.checkFlat, ...(guideRead.dropsRows ? { dropsCheckRows: true } : {}) });
    if (c.role !== 'minion' || c.selfDirected || c.bereft) continue;
    if (c.commandCheck && commandRead) {
      const copies = c.commandTogether ? companions.filter((o) => o.sim.companions.role === 'minion' && o.sim.companions.group === c.group).map((o) => o.id) : [id];
      out.push({ kind: 'command', key: `command:${id}`, actionType: 'check', minionIds: copies, checked: true, checkFlat: commandRead.checkFlat, ...(commandRead.dropsRows ? { dropsCheckRows: true } : {}) });
    } else if (!c.commandCheck) {
      ordered.push(id);
    }
  }
  if (ordered.length) out.push({ kind: 'command', key: 'command:all', actionType: 'other', minionIds: ordered, checked: false, checkFlat: 0 });
  return out;
}
