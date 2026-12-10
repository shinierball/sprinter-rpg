/**
 * src/data/workbench/kinds/buff.mjs
 * The buff's kind (10.60 sections 4.1, 6.1, 9, 10): its bin, the dummy it is drawn on, its name, and what "Start from one like it"
 * accepts. The window's side (the "How long" control, the catalogs) is `src/apps/workbench/kinds/buff.mjs`.
 */
import { localiseKey as t } from '../../../utils/lang-text.mjs';
import { registerWorkbenchKind } from '../kinds.mjs';
import { DUMMY_PROUD, dummyDrawOptions } from '../shapes/dummy.mjs';
import { hasSharedEffect } from '../shared-effect.mjs';

/** The example set whose buffs "Start from one like it" lists first (`src/content/specs/examples/sets.mjs`; 10.60g adds it). */
const STARTING_POINT_SET = 'prop-bench';

/** How long a new buff lasts when the draft says nothing: one hour. */
const START_DURATION = Object.freeze({ value: 1, unit: 'hours' });

/** Whether the draft carries any effect a part could have written: until it does the name is the type's own default. */
function hasEffect(system) {
  return hasSharedEffect(system) || Boolean(String(system?.healingPerRound ?? '').trim()) || Boolean(String(system?.manaPerRound ?? '').trim()) || system?.repeat?.mode === 'stack';
}

registerWorkbenchKind({
  createType: 'buff',
  groups: ['stats', 'defense', 'rolls', 'elements', 'perRound', 'stacking', 'fields', 'conditions'],
  /** A new buff lasts one hour (`START_DURATION`). */
  seed: () => ({ durationConfig: { type: START_DURATION.unit, value: START_DURATION.value } }),
  /** The contestant dummy, drawn with what the draft changes. */
  fallbackShape: DUMMY_PROUD,
  drawOptions: dummyDrawOptions,
  conditionArrays: ['damageModifiers', 'attackModifiers', 'defenseModifiers'],
  /** "Boost" once the draft does anything; a draft with no effect keeps the window's default name ("New Buff"). */
  nameNoun: (system) => (hasEffect(system) ? t('COG.Workbench.Noun.Buff') : ''),
  words: {
    title: 'COG.Workbench.Buff.Title',
    stageHint: 'COG.Workbench.Buff.StageHint',
    startHint: 'COG.Workbench.Buff.StartHint',
    startStarted: 'COG.Workbench.Buff.StartStarted',
    startNotItem: 'COG.Workbench.Buff.StartNotItem',
    noTarget: 'COG.Workbench.Buff.NoTarget',
    drawing: 'COG.Workbench.Buff.Drawing',
    nameFallback: 'COG.Workbench.Buff.NameFallback'
  },
  startFrom: {
    library: 'buffs',
    options: { activeTab: 'buffs', listFirstSet: STARTING_POINT_SET },
    accepts: (data) => data?.type === 'buff'
  }
});
