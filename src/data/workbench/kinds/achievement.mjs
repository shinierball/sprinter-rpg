/**
 * src/data/workbench/kinds/achievement.mjs
 * The achievement's kind (10.60 sections 4.3, 6.3, 9, 10): its bin (the reward parts), the trophy it is drawn on, its name, and what
 * "Start from one like it" accepts. The window's side (the tier and "how it is earned" controls) is `src/apps/workbench/kinds/achievement.mjs`.
 */
import { localiseKey as t } from '../../../utils/lang-text.mjs';
import { COG_ACHIEVEMENT_TIERS } from '../../rules/achievement-tiers.mjs';
import { registerWorkbenchKind } from '../kinds.mjs';
import { TROPHY } from '../shapes/trophy.mjs';

/** The example set whose achievements "Start from one like it" lists first (`src/content/specs/examples/sets.mjs`; 10.60g adds it). */
const STARTING_POINT_SET = 'prop-bench';

/** The tier a new achievement starts at. */
const START_TIER = 'bronze';

/**
 * What a draft says that changes the trophy: the tier (topper and metal) and how many reward boxes it pays (the stack at its foot).
 * @param {object} system the draft's `system`
 * @returns {{ tier: string, boxes: number }}
 */
function trophyDrawOptions(system) {
  const rows = Array.isArray(system?.rewardBoxes) ? system.rewardBoxes : [];
  return {
    tier: String(system?.tier ?? ''),
    boxes: rows.reduce((sum, row) => sum + Math.max(0, Math.trunc(Number(row?.quantity)) || 0), 0)
  };
}

registerWorkbenchKind({
  createType: 'achievement',
  groups: ['rewards'],
  /** A new achievement starts at the bronze tier. */
  seed: () => ({ tier: START_TIER }),
  fallbackShape: TROPHY,
  drawOptions: trophyDrawOptions,
  /** "<Tier label> Achievement"; a tier the table does not hold keeps the window's default name ("New Achievement"). */
  nameNoun(system) {
    const label = COG_ACHIEVEMENT_TIERS[String(system?.tier ?? '')]?.label;
    return label ? t('COG.Workbench.Noun.Achievement', { tier: label }) : '';
  },
  words: {
    title: 'COG.Workbench.Achievement.Title',
    stageHint: 'COG.Workbench.Achievement.StageHint',
    startHint: 'COG.Workbench.Achievement.StartHint',
    startStarted: 'COG.Workbench.Achievement.StartStarted',
    startNotItem: 'COG.Workbench.Achievement.StartNotItem',
    noTarget: 'COG.Workbench.Achievement.NoTarget',
    drawing: 'COG.Workbench.Achievement.Drawing',
    nameFallback: 'COG.Workbench.Achievement.NameFallback'
  },
  startFrom: {
    library: 'achievements',
    options: { activeTab: 'library', listFirstSet: STARTING_POINT_SET },
    accepts: (data) => data?.type === 'achievement'
  }
});
