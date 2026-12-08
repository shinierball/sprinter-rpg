/**
 * src/apps/workbench/blank-options.mjs
 * The choices of each select list the blank vocabulary names (`src/data/workbench/blanks.mjs`): one provider per list name,
 * `(context, app) => [{ value, label }]`. A create type's glue adds or overrides lists (`registerWorkbenchControls`'s
 * `blankOptions`; the weapon's `wield`). `buildSentences` receives the resolved lists, so it stays pure.
 */
import { localiseKey as t } from '../../utils/lang-text.mjs';
import { configuredDamageTypes } from '../../utils/ui/field-options.mjs';
import { ON_HIT_MOMENTS } from '../../data/workbench/parts/on-hit.mjs';
import { WARD_KINDS } from '../../data/workbench/parts/wards.mjs';
import { LIGHT_GATES } from '../../utils/attack/situation-marks.mjs';
import { DEBUFF_ESCAPE_DIFFICULTIES } from '../../models/items/debuff-model.mjs';
import { STAT_KEYS } from '../../models/actors/actor-derivation.mjs';
import { WORKBENCH_BLANKS } from '../../data/workbench/blanks.mjs';
import { buffs, debuffs, skills, deities } from './catalogs.mjs';

const PROVIDERS = {
  targetFilter: () => ['allies', 'enemies', 'both'].map((value) => ({ value, label: t(`COG.AuraSheet.${value[0].toUpperCase()}${value.slice(1)}`) })),
  damageTypes: () => [{ value: '', label: t('COG.Workbench.Sentences.SkillOwn') }, ...configuredDamageTypes().map((type) => ({ value: type, label: type }))],
  moments: () => ON_HIT_MOMENTS.map((moment) => ({ value: moment.id, label: t(`COG.Workbench.Moment.${moment.id}`) })),
  stats: () => STAT_KEYS.map((value) => ({ value, label: t(`COG.Ability.${value[0].toUpperCase()}${value.slice(1)}Short`) })),
  lightGates: () => Object.keys(LIGHT_GATES).map((value) => ({ value, label: t(`COG.Debuff.LightGate.Needs.${value}`) })),
  escapeDifficulties: () => DEBUFF_ESCAPE_DIFFICULTIES.map((value) => ({ value, label: t(`COG.ItemSummary.Effects.EscapeDifficulty.${value}`) })),
  wards: () => WARD_KINDS.map((value) => ({ value, label: t(`COG.Workbench.Ward.${value}`) })),
  // The `pick` lists: one builder each in `catalogs.mjs`, shared with the `ctx` a part's `add` reads.
  buffs, debuffs, skills, deities
};

/**
 * The names of the lists the blanks of these parts take (`blank.options` of each key in `blanks` and `lineBlanks`).
 * @param {object[]} parts
 * @returns {Set<string>}
 */
export function blankListNames(parts) {
  const keys = parts.flatMap((part) => [...(part.blanks ?? []), ...(part.lineBlanks ?? []).map((entry) => entry.key)]);
  return new Set(keys.map((key) => WORKBENCH_BLANKS[key]?.options).filter(Boolean));
}

/**
 * Only the lists the bench needs are resolved, so a type's bench never runs another type's provider and one provider that
 * throws cannot break a bench whose parts do not name it.
 * @param {object} context the window's context
 * @param {object} app the window
 * @param {object|null} controls the create type's glue (`workbenchControls`)
 * @param {Set<string>} listNames the lists the create type's parts' blanks name (`blankListNames`)
 * @returns {Object<string, Array<{ value: string, label: string }>>} each named list by name (`[]` when no provider has it)
 */
export function resolveBlankOptions(context, app, controls, listNames) {
  const providers = { ...PROVIDERS, ...(controls?.blankOptions ?? {}) };
  return Object.fromEntries([...listNames].map((list) => [list, providers[list]?.(context, app) ?? []]));
}
