/**
 * src/data/workbench/parts/mob/stats.mjs
 * The mob's five stat parts (10.62 section 6, Question 5130 (a); group `stats`): `mob-stat.<stat>`, one per Stat, each raising its stat one
 * above its current value. A stat is found where it is above the draft's base (1, or 5 for a boss: Table 50), and its `amount` blank is the
 * stat's value; removing the part puts the stat back at the base. Spending past the stat budget is written, never refused (Directive 2):
 * the strip's budget readout shows it and Create asks the Rule Break question.
 */
import { MOB_STATS } from '../../../mob-creator/draft.mjs';
import { registerWorkbenchFamily } from '../../registry.mjs';
import { MOB_BENCH_KEY } from '../../kinds/mob.mjs';
import { amountAtPlace, statBaseOf, wholeAt } from './shared.mjs';

const statPart = (stat) => {
  const path = `system.abilities.${stat}`;
  return {
    id: `mob-stat.${stat}`,
    group: 'stats',
    slot: 'socket',
    labelKey: `COG.Workbench.Part.MobStat.${stat}.Label`,
    hintKey: `COG.Workbench.Part.MobStat.${stat}.Hint`,
    mark: { kind: 'arrowUp', colour: 'neutral' },
    blanks: ['amount'],
    ...amountAtPlace,
    add: (system) => ({ [path]: Math.max(wholeAt(system, path), statBaseOf(system)) + 1 }),
    find: (system) => (wholeAt(system, path) > statBaseOf(system) ? [{ path }] : []),
    remove: (system) => ({ [path]: statBaseOf(system) })
  };
};

registerWorkbenchFamily({ id: 'mob-stats', createTypes: [MOB_BENCH_KEY], parts: () => MOB_STATS.map(statPart) });
