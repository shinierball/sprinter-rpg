/**
 * src/data/workbench/kinds/debuff.mjs
 * The debuff's kind (10.60 sections 4.1, 6.1, 9, 10): its bin, the dummy it is drawn on, its name, and what "Start from one like it"
 * accepts. Offered only while the live flag `workbench-effects` is on. The window's side (the severity and "How long" controls, the
 * condition readout, the catalogs) is `src/apps/workbench/kinds/debuff.mjs`.
 */
import { liveFlag } from '../../../utils/live-flags.mjs';
import { localiseKey as t } from '../../../utils/lang-text.mjs';
import { START_DURATION } from '../../item-setup/kinds/debuff.mjs';
import { registerWorkbenchKind } from '../kinds.mjs';
import { DUMMY_SLUMPED, dummyDrawOptions } from '../shapes/dummy.mjs';
import { hasSharedEffect } from '../shared-effect.mjs';

/** The example set whose debuffs "Start from one like it" lists first (`src/content/specs/examples/sets.mjs`; 10.60g adds it). */
const STARTING_POINT_SET = 'prop-bench';

/** The only reader of the flag for the debuff kind (rail 13: one flag, read in one small function). */
function effectsFlagOn() {
  return liveFlag('workbench-effects');
}

/** Whether the draft carries any effect a part could have written: until it does the name is the type's own default. */
function hasEffect(system) {
  const text = (value) => Boolean(String(value ?? '').trim());
  const repeat = system?.repeat?.mode === 'stack' || system?.repeat?.mode === 'promote';
  const cured = ['all', 'any'].some((bucket) => (system?.curedBy?.[bucket] ?? []).length > 0);
  return hasSharedEffect(system) || text(system?.damagePerRound) || text(system?.lightGate) || text(system?.escape?.mode) || repeat || cured || (system?.alsoApplies ?? []).length > 0;
}

registerWorkbenchKind({
  createType: 'debuff',
  available: effectsFlagOn,
  groups: ['stats', 'defense', 'rolls', 'perRound', 'timing', 'stacking', 'fields', 'conditions'],
  /** A new debuff lasts until the combat ends (the setup page's start); a copy keeps the schema's initial, `instant` (Question 4543 (a)). */
  seed: () => ({ durationConfig: { type: START_DURATION.unit, value: START_DURATION.value } }),
  /** The contestant dummy, slumped, drawn with what the draft changes. */
  fallbackShape: DUMMY_SLUMPED,
  drawOptions: dummyDrawOptions,
  conditionArrays: ['damageModifiers', 'attackModifiers', 'defenseModifiers'],
  /** A debuff stacks "Mounting" where a buff stacks "Stacking". */
  nameWords: { stacks: 'COG.Workbench.NameWord.Mounting' },
  /** "Curse" once the draft does anything; a draft with no effect keeps the window's default name ("New Debuff"). */
  nameNoun: (system) => (hasEffect(system) ? t('COG.Workbench.Noun.Debuff') : ''),
  words: {
    title: 'COG.Workbench.Debuff.Title',
    stageHint: 'COG.Workbench.Debuff.StageHint',
    startHint: 'COG.Workbench.Debuff.StartHint',
    startStarted: 'COG.Workbench.Debuff.StartStarted',
    startNotItem: 'COG.Workbench.Debuff.StartNotItem',
    noTarget: 'COG.Workbench.Debuff.NoTarget',
    drawing: 'COG.Workbench.Debuff.Drawing',
    nameFallback: 'COG.Workbench.Debuff.NameFallback'
  },
  startFrom: {
    library: 'debuffs',
    options: { activeTab: 'debuffs', listFirstSet: STARTING_POINT_SET },
    accepts: (data) => data?.type === 'debuff'
  }
});
