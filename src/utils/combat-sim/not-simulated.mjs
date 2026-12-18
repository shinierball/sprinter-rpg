/**
 * The "Not simulated" catalogue: what a snapshot knows a simulated fight leaves out, found from structured data only (row
 * kinds, rule flags, item fields; never from names or prose). The window lists each match so a result is read as a lower
 * bound where it is one. Entries are added as the engine grows; each id has a lang key under `COG.CombatSim.NotSimulated`.
 */
import { getActiveModifierSources } from '../roll/damage-modifiers.mjs';
import { kindOf } from '../row-kinds/registry.mjs';
import { hasRuleFlag, isUniversalTagSource, RULE_FLAGS } from '../tag/tag-behaviour.mjs';
import { isTechniqueSkill } from '../tag/tag-mechanics.mjs';
import { baseDamageTypes } from '../damage/base-damage.mjs';

const label = (id) => `COG.CombatSim.NotSimulated.${id.split('-').map((w) => `${w[0].toUpperCase()}${w.slice(1)}`).join('')}`;

/** Row kinds the engine leaves out, by row array, each naming its catalogue entry. */
const ROW_ENTRIES = Object.freeze({
  damageModifiers: { forcedMove: 'forced-move' },
  defenseModifiers: {
    forcedMoveResist: 'forced-move', effectImmunity: 'effect-immunity', reflect: 'reflect-retaliate', retaliate: 'reflect-retaliate',
    paidDr: 'paid-dr', spellBaseCap: 'spell-base-cap'
  },
  checkModifiers: { reroll: 'reroll', degreeShift: 'degree-shift', waive: 'waive', declare: 'declare' },
  attackModifiers: { areaBonus: 'area-bonus' }
});

/** Row arrays a `condition` can sit in: the matchup table judges them once, at the start of the fight (F2 a). */
const CONDITIONED_ARRAYS = Object.freeze(['damageModifiers', 'defenseModifiers', 'attackModifiers', 'checkModifiers']);
const FIGHT_CHANGES = ['condition.', 'situation.'];

/** Rule flags on an option's item the engine leaves out, by entry. */
const ITEM_FLAG_ENTRIES = Object.freeze([
  [RULE_FLAGS.scatter, 'scatter'], [RULE_FLAGS.scatterAimed, 'scatter'], [RULE_FLAGS.areaEach, 'area-each'],
  [RULE_FLAGS.reload, 'reload'], [RULE_FLAGS.endlessAmmunition, 'reload'], [RULE_FLAGS.endlessBasicAmmunition, 'reload'],
  [RULE_FLAGS.unseen, 'unseen'], [RULE_FLAGS.mindControl, 'mind-control'], [RULE_FLAGS.mountedOnly, 'mounted-only']
]);

/** The rows of one array on a source: the schema array of `source.system`, else of the source itself. */
function rowsOf(source, key) {
  const rows = source?.system?.[key] ?? source?.[key];
  return Array.isArray(rows) ? rows : [];
}

const conditionTags = (row) => ['all', 'any', 'none'].flatMap((k) => (Array.isArray(row?.condition?.[k]) ? row.condition[k] : []))
  .filter((t) => typeof t === 'string');

/** Whether a row's `condition` or scaling reads something the fight changes. */
const isFrozenRow = (row) => Boolean(row?.applyScale) || conditionTags(row).some((t) => FIGHT_CHANGES.some((p) => t.startsWith(p)));

/** One catalogue match (`source` and `detail` are display only). */
export const notSimulatedEntry = (entry, source = '', detail = '') => ({ source, entry, detail, label: label(entry) });

/**
 * What a combatant's snapshot leaves out. Reads the live actor's row sources and the items its options came from.
 * @param {object} actor
 * @param {{ options: Array<object> }} simActor the snapshot being built (its options say which items it uses)
 * @returns {Array<{ source: string, entry: string, detail: string }>} `source` and `detail` are display only
 */
export function notSimulatedFor(actor, simActor) {
  const found = new Map();
  const add = (source, entry, detail = '') => {
    const key = `${source}|${entry}|${detail}`;
    if (!found.has(key)) found.set(key, { source, entry, detail });
  };
  for (const source of getActiveModifierSources(actor)) {
    // The stock situation reasons every creature carries are listed by the window once (`situations`), not per actor.
    if (isUniversalTagSource(source)) continue;
    const name = String(source?.name ?? '');
    for (const [arrayKey, byKind] of Object.entries(ROW_ENTRIES)) {
      for (const row of rowsOf(source, arrayKey)) {
        const entry = byKind[kindOf(arrayKey, row)];
        if (entry) add(name, entry, String(row?.label ?? ''));
      }
    }
    for (const arrayKey of CONDITIONED_ARRAYS) {
      for (const row of rowsOf(source, arrayKey)) if (isFrozenRow(row)) add(name, 'frozen-conditions', String(row?.label ?? ''));
    }
    if (rowsOf(source, 'eventTriggers').length) add(name, 'event-triggers');
    if (rowsOf(source, 'asTriggers').length) add(name, 'amazing-triggers');
    if (rowsOf(source, 'vehicleModifiers').length) add(name, 'out-of-scope', 'vehicleModifiers');
  }
  if (actor?.type === 'mount_vehicle') add('', 'out-of-scope', actor.type);
  if (simActor?.companions?.isMount) add('', 'mount-movement');
  for (const aura of simActor?.auras ?? []) if (aura.unplayed) add(String(actor.items?.get(aura.itemId)?.name ?? ''), 'aura-effects');
  if (String(actor?.system?.details?.special ?? '').trim()) add('', 'text-only', 'details.special');
  for (const item of actor?.items ?? []) if (item?.type === 'skill' && isTechniqueSkill(item)) add(String(item.name ?? ''), 'techniques');
  for (const option of simActor?.options ?? []) {
    const item = option.itemId ? actor.items.get(option.itemId) : null;
    const name = String(item?.name ?? '');
    for (const formula of option.unreadableDice ?? []) add(name, 'dice-formula', formula);
    if (option.rangeUnset) add(name, 'range-unset');
    if (option.unplayedRiders) add(name, 'on-hit-riders');
    if (option.dropsCheckRows) add(name, 'taunt-check-rows');
    if (option.aura?.unplayed) add(name, 'aura-effects');
    if (option.cooldownUnit) add(name, 'cooldown-unit', option.cooldownUnit);
    if (item?.system?.contest?.hasContest) add(name, 'contest');
    // An attack with several damage types deals one a roll; nobody is asked here, so the first listed is played
    const listedTypes = baseDamageTypes(item?.system?.baseDamage);
    if (listedTypes.length >= 2) add(name, 'damage-type-choice', listedTypes[0]);
    if (String(item?.system?.notes ?? '').trim() || String(item?.system?.limitations ?? '').trim()) add(name, 'text-only', 'notes');
    for (const [flag, entry] of ITEM_FLAG_ENTRIES) if (item && hasRuleFlag(item, flag)) add(name, entry);
  }
  return [...found.values()].map((e) => ({ ...e, label: label(e.entry) }));
}
