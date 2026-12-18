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
import { bossTierEntries } from '../../data/mob-creation-rules.mjs';
import { TRAP_DEGREE_LISTS } from '../../data/workbench/parts/trap-springs.mjs';
import { LIGHT_GATES } from '../../utils/attack/situation-marks.mjs';
import { DEBUFF_ESCAPE_DIFFICULTIES } from '../../models/items/debuff-model.mjs';
import { STAT_KEYS } from '../../models/actors/actor-derivation.mjs';
import { STAT_SIZE_FORMS } from '../../utils/skill/stat-size.mjs';
import { WORKBENCH_BLANKS } from '../../data/workbench/blanks.mjs';
import { OUTCOME_TARGET_TYPES } from '../../utils/loot/outcome-defaults.mjs';
import { buffTargetTags } from '../../utils/effects/applied-buff.mjs';
import { unitOptions } from '../../sheets/item/context-timing.mjs';
import { cureFilterOptions } from '../../sheets/item/context-outcomes.mjs';
import { lootBoxTierOptions } from '../../data/loot-box-tiers.mjs';
import { lootBoxKindOptions } from '../../data/loot-box-kinds.mjs';
import { usedFormsInOrder } from '../../data/rules/used-forms.mjs';
import { buffs, debuffs, skills, deities } from './catalogs.mjs';

const PROVIDERS = {
  targetFilter: () => ['allies', 'enemies', 'both'].map((value) => ({ value, label: t(`COG.AuraSheet.${value[0].toUpperCase()}${value.slice(1)}`) })),
  damageTypes: () => [{ value: '', label: t('COG.Workbench.Sentences.SkillOwn') }, ...configuredDamageTypes().map((type) => ({ value: type, label: type }))],
  moments: () => ON_HIT_MOMENTS.map((moment) => ({ value: moment.id, label: t(`COG.Workbench.Moment.${moment.id}`) })),
  stats: () => STAT_KEYS.map((value) => ({ value, label: t(`COG.Ability.${value[0].toUpperCase()}${value.slice(1)}Short`) })),
  // What a size adds of a Stat: its Mod or its score (the sheet's own words).
  statForms: () => Object.values(STAT_SIZE_FORMS).map((value) => ({ value, label: t(`COG.AbilitySheet.AreaShape.PlusStat${value[0].toUpperCase()}${value.slice(1)}`) })),
  lightGates: () => Object.keys(LIGHT_GATES).map((value) => ({ value, label: t(`COG.Debuff.LightGate.Needs.${value}`) })),
  escapeDifficulties: () => DEBUFF_ESCAPE_DIFFICULTIES.map((value) => ({ value, label: t(`COG.ItemSummary.Effects.EscapeDifficulty.${value}`) })),
  outcomeTargets: () => OUTCOME_TARGET_TYPES.map((value) => ({ value, label: t(`COG.Workbench.Uses.Target.${value}`) })),
  // "All debuffs" first, then one debuff, then a damage type: the list the sheet's outcome card shows (one `cureFilterOptions`).
  cureTargets: (context) => cureFilterOptions({}, context?.availableDebuffs, context?.damageTypes).map(({ value, label }) => ({ value, label })),
  // A magic item prize's tier: blank is the box's own, then every tier the world registers.
  lootBoxTiers: () => [{ value: '', label: t('COG.LootBoxSheet.BoxTier') }, ...lootBoxTierOptions().map(({ key, label }) => ({ value: key, label }))],
  // An achievement's reward box kind: "No kind", then every registered kind (boxes of different kinds never stack).
  lootBoxKinds: () => lootBoxKindOptions('', t('COG.RewardBoxes.KindNone')).map(({ value, label }) => ({ value, label })),
  // What a reward box does when it opens empty: the tier's contents, or waits for the GM (`whenEmpty` '' or 'keep').
  boxWhenEmpty: () => [{ value: '', label: t('COG.Workbench.Achievement.WhenEmptyOpens') }, { value: 'keep', label: t('COG.RewardBoxes.Waits') }],
  // The degrees of a trap's avoid check that land debuffs: the sheet's own words for its four lists.
  failDegrees: () => TRAP_DEGREE_LISTS.map((value) => ({ value, label: t(`COG.TrapSheet.${value[0].toUpperCase()}${value.slice(1)}`) })),
  // A cooldown's unit: "None", then every time unit the world registers for cooldowns (the sheet's own list, `unitOptions`).
  cooldownUnits: () => unitOptions('cooldown', '').map(({ value, label }) => ({ value, label })),
  // Whom a buff granted reaches: every `target.*` tag with a recipients block (the applied-buff row's own list).
  buffTargets: () => buffTargetTags().map(({ id, label }) => ({ value: id, label })),
  // What a used-up unit leaves: the blank choice (the item's default), then every form the world registers (the sheet's own list).
  usedForms: () => [{ value: '', label: t('COG.Workbench.Uses.UsedFormDefault') }, ...usedFormsInOrder().map((form) => ({ value: form.id, label: form.name }))],
  // A mob's boss tier: every registered boss tier in the registry's order (Table 50; an entry with `boss: false` is not a tier).
  bossTiers: () => bossTierEntries().map(([value, def]) => ({ value, label: def.label ?? value })),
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
