/**
 * Precomputed context for the Trap part of a loot item (templates/items/parts/trap.hbs): the kind and concealment selects (both
 * tags), the find-Difficulty chip, the one pick list over the four debuff lists, the avoid and disarm query views and the
 * "Fill from kind" patch.
 */
import { TRAP_LOOT_TYPE, TRAP_TAGS } from '../../data/tag-vocabulary.mjs';
import { TRAP_KINDS, TRAP_CONCEALMENT, obstacleDifficultySpec } from '../../data/rules/obstacle-rules.mjs';
import { LootDataModel } from '../../models/items/loot-model.mjs';
import { difficultyFor, difficultyLineText } from '../../utils/roll/check-difficulty.mjs';
import { getCurrentFloor } from '../../utils/floor/current-floor.mjs';
import { statOptions } from '../../utils/ui/field-options.mjs';
import { buildQueryView } from './context-query.mjs';
import { buildPickList, identifierEntries } from './context-pick-list.mjs';

const loc = (key) => globalThis.game?.i18n?.localize?.(key) ?? key;
const QUERY_BUCKETS = Object.freeze(['all', 'any', 'none']);

/** The effect lists, in the order the picker shows them: the `PICK_LISTS` key, the stored field and the words for it. */
const EFFECT_LISTS = Object.freeze([
  { list: 'trapOnSuccess', field: 'onSuccess', badge: 'PASS', label: 'COG.TrapSheet.OnSuccess' },
  { list: 'trapOnFail', field: 'onFail', badge: 'FAIL', label: 'COG.TrapSheet.OnFail' },
  { list: 'trapOnMajorFail', field: 'onMajorFail', badge: 'MAJOR', label: 'COG.TrapSheet.OnMajorFail' },
  { list: 'trapOnCriticalFail', field: 'onCriticalFail', badge: 'CRIT', label: 'COG.TrapSheet.OnCriticalFail' }
]);

const AVOID_MODES = Object.freeze(['stat', 'evade', 'skill', 'none']);
const TRIGGERS = Object.freeze(['enter', 'linked']);
const AREAS = Object.freeze(['trigger', 'region']);
const REARMS = Object.freeze(['once', 'rearms']);

const tagsOf = (system) => (Array.isArray(system?.tags) ? system.tags : []);

/** The registry entry a tag prefix names on this item, else the registry's default (the first entry for a kind). */
function currentOf(tags, registry, prefix, fallback) {
  const hit = Object.values(registry).find((def) => tags.includes(`${prefix}${def.id}`));
  return hit?.id ?? fallback;
}

/** The trap kind an item's tags name; a missing kind reads as `dungeon`. */
export const trapKindOf = (system) => currentOf(tagsOf(system), TRAP_KINDS, TRAP_TAGS.kindPrefix, 'dungeon');

const concealmentDefault = () => Object.values(TRAP_CONCEALMENT).find((def) => def.default)?.id ?? 'off';
/** The concealment an item's tags name; a missing one reads as the registry's default. */
const trapConcealmentOf = (system) => currentOf(tagsOf(system), TRAP_CONCEALMENT, TRAP_TAGS.concealmentPrefix, concealmentDefault());

const registryOptions = (registry, selected) => Object.values(registry).map((def) => ({ value: def.id, label: loc(def.label), selected: def.id === selected }));
const choiceOptions = (values, labelOf, selected) => values.map((value) => ({ value, label: loc(labelOf(value)), selected: value === selected }));
const capital = (word) => word[0].toUpperCase() + word.slice(1);

/**
 * What "Fill from kind" writes: each starting field of the kind whose current value is still the field's default. A field the
 * author already changed is left alone.
 * @param {object} trap the item's `system.trap`
 * @param {string} kindId
 * @returns {Record<string, *>} a flat update, keyed `system.trap.<path>`
 */
export function trapStarterPatch(trap, kindId) {
  const starter = TRAP_KINDS[kindId]?.starter ?? {};
  const blank = LootDataModel.cleanData({}).trap;
  const patch = {};
  for (const group of ['avoid', 'effects']) {
    for (const [key, value] of Object.entries(starter[group] ?? {})) {
      if (JSON.stringify(trap?.[group]?.[key]) !== JSON.stringify(blank[group][key])) continue;
      if (JSON.stringify(value) !== JSON.stringify(blank[group][key])) patch[`system.trap.${group}.${key}`] = value;
    }
  }
  return patch;
}

/** The one pick list over the four debuff lists, built like the On Hit rider picker. */
function buildEffectsPicker(effects, availableDebuffs) {
  const entries = identifierEntries(availableDebuffs);
  return {
    picker: buildPickList({
      label: loc('COG.TrapSheet.Effects'),
      icon: 'fa-skull',
      emptyText: loc('COG.TrapSheet.EffectsEmpty'),
      choose: loc('COG.TrapSheet.EffectsChoose'),
      placeholder: loc('COG.TrapSheet.EffectsPlaceholder'),
      lists: EFFECT_LISTS.map(({ list, field, badge, label }) => ({
        list, badge, stored: effects?.[field], entries, groupLabel: loc(label), customLabel: loc(label)
      }))
    })
  };
}

/** The chip: the Difficulty to find this trap on the current Floor, its formula in the tooltip. */
function findDifficulty(trap) {
  const difficulty = difficultyFor(obstacleDifficultySpec(trap), { floor: getCurrentFloor() });
  return { value: difficulty?.value ?? 0, text: difficultyLineText(difficulty) };
}

/**
 * The Trap part. Sets `context.isTrap`; the rest only for a trap loot item.
 * @param {object} context item sheet context (mutated); `context.system` is the cloned system data
 */
export function buildTrapContext(context) {
  context.isTrap = false;
  if (context.system?.lootType !== TRAP_LOOT_TYPE) return;
  context.isTrap = true;
  const system = context.system;
  const trap = system.trap ?? {};
  const mode = AVOID_MODES.includes(trap.avoid?.mode) ? trap.avoid.mode : 'stat';
  context.trap = {
    kindOptions: registryOptions(TRAP_KINDS, trapKindOf(system)),
    concealmentOptions: registryOptions(TRAP_CONCEALMENT, trapConcealmentOf(system)),
    magical: tagsOf(system).includes(TRAP_TAGS.magical),
    findDifficulty: findDifficulty(trap),
    avoidModeOptions: choiceOptions(AVOID_MODES, (m) => `COG.TrapSheet.Avoid.${m}`, mode),
    avoidStatOptions: statOptions(trap.avoid?.stat),
    showAvoidStat: mode === 'stat',
    showAvoidQuery: mode === 'skill',
    avoidQuery: buildQueryView(trap.avoid?.query, 'system.trap.avoid.query', QUERY_BUCKETS),
    disarmQuery: buildQueryView(trap.disarm?.query, 'system.trap.disarm.query', QUERY_BUCKETS),
    effectsPicker: buildEffectsPicker(trap.effects, context.availableDebuffs),
    damageTypeOptions: [{ value: '', label: loc('COG.TrapSheet.DamageTypeNone'), selected: !trap.effects?.damageType }]
      .concat((context.damageTypes ?? []).map((type) => ({ value: type, label: type, selected: type === trap.effects?.damageType }))),
    triggerOptions: choiceOptions(TRIGGERS, (v) => `COG.TrapSheet.Trigger${capital(v)}`, trap.trigger),
    areaOptions: choiceOptions(AREAS, (v) => `COG.TrapSheet.Area${capital(v)}`, trap.area),
    rearmOptions: choiceOptions(REARMS, (v) => `COG.TrapSheet.Rearm${capital(v)}`, trap.rearm),
    tagOptions: context.techniqueTagOptions ?? []
  };
}
