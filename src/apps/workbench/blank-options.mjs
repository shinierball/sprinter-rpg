/**
 * src/apps/workbench/blank-options.mjs
 * The choices of each select list the blank vocabulary names (`src/data/workbench/blanks.mjs`): one provider per list name,
 * `(context, app) => [{ value, label }]`. A create type's glue adds or overrides lists (`registerWorkbenchControls`'s
 * `blankOptions`; the weapon's `wield`). `buildSentences` receives the resolved lists, so it stays pure.
 */
import { localiseKey as t } from '../../utils/lang-text.mjs';
import { configuredDamageTypes } from '../../utils/ui/field-options.mjs';
import { ON_HIT_MOMENTS } from '../../data/workbench/parts/on-hit.mjs';

const PROVIDERS = {
  targetFilter: () => ['allies', 'enemies', 'both'].map((value) => ({ value, label: t(`COG.AuraSheet.${value[0].toUpperCase()}${value.slice(1)}`) })),
  damageTypes: () => [{ value: '', label: t('COG.Workbench.Sentences.SkillOwn') }, ...configuredDamageTypes().map((type) => ({ value: type, label: type }))],
  moments: () => ON_HIT_MOMENTS.map((moment) => ({ value: moment.id, label: t(`COG.Workbench.Moment.${moment.id}`) }))
};

/**
 * @param {object} context the window's context
 * @param {object} app the window
 * @param {object|null} controls the create type's glue (`workbenchControls`)
 * @returns {Object<string, Array<{ value: string, label: string }>>} every list, by name
 */
export function resolveBlankOptions(context, app, controls) {
  const providers = { ...PROVIDERS, ...(controls?.blankOptions ?? {}) };
  return Object.fromEntries(Object.entries(providers).map(([list, provider]) => [list, provider(context, app)]));
}
