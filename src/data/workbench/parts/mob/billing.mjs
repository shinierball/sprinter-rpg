/**
 * src/data/workbench/parts/mob/billing.mjs
 * What a mob is billed as (10.62 section 6, group `billing`): `mob-boss` (a boss tier, Table 50) and the three role flags
 * `mob-unique`, `mob-minion` and `mob-summoned`. The boss tier is the draft's `setBossTier` (it moves the stats still at the old base);
 * a flag is a plain boolean the creator's own checkbox writes.
 */
import { bossTierEntries } from '../../../mob-creation-rules.mjs';
import { registerWorkbenchPart } from '../../registry.mjs';
import { MOB_BENCH_KEY } from '../../kinds/mob.mjs';
import { isBossSpec } from './shared.mjs';

const BOSS_TIER_PATH = 'system.bossTier';
const NO_TIER = 'none';

registerWorkbenchPart({
  id: 'mob-boss',
  group: 'billing',
  createTypes: [MOB_BENCH_KEY],
  slot: 'tip',
  labelKey: 'COG.Workbench.Part.MobBoss.Label',
  hintKey: 'COG.Workbench.Part.MobBoss.Hint',
  mark: { kind: 'crown', colour: 'gold' },
  blanks: ['bossTier'],
  // The first tier in the registry's order; a world with no boss tier gets nothing to write.
  add: () => {
    const [first] = bossTierEntries();
    return first ? { [BOSS_TIER_PATH]: first[0] } : {};
  },
  find: (system) => (isBossSpec(system) ? [{ path: BOSS_TIER_PATH }] : []),
  remove: () => ({ [BOSS_TIER_PATH]: NO_TIER })
});

/** One role flag as a part: written true, found where true, removed to false. */
function flagPart({ id, word, key, slot, mark }) {
  const path = `system.${key}`;
  registerWorkbenchPart({
    id,
    group: 'billing',
    createTypes: [MOB_BENCH_KEY],
    slot,
    labelKey: `COG.Workbench.Part.${word}.Label`,
    hintKey: `COG.Workbench.Part.${word}.Hint`,
    mark,
    add: () => ({ [path]: true }),
    find: (system) => (system?.[key] === true ? [{ path }] : []),
    remove: () => ({ [path]: false })
  });
}

flagPart({ id: 'mob-unique', word: 'MobUnique', key: 'isUnique', slot: 'tip', mark: { kind: 'star', colour: 'gold' } });
flagPart({ id: 'mob-minion', word: 'MobMinion', key: 'isMinion', slot: 'socket', mark: { kind: 'sticker', colour: 'neutral' } });
flagPart({ id: 'mob-summoned', word: 'MobSummoned', key: 'isSummoned', slot: 'ring', mark: { kind: 'swirl', colour: 'mana' } });
