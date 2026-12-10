/**
 * src/data/workbench/parts/mob/body.mjs
 * A mob's body (10.62 section 6, group `body`): `mob-bars` (a Health Bar count of its own) and `mob-speed` (Move and Step). Each
 * `amount` blank is the number at its place; removing a part puts the number back to what the rules or the creator start with.
 */
import { MOB_START_MOVE, MOB_START_STEP } from '../../../mob-creator/draft.mjs';
import { registerWorkbenchPart } from '../../registry.mjs';
import { MOB_BENCH_KEY } from '../../kinds/mob.mjs';
import { MOB_PART_START, amountAtPlace, derivedBars, wholeAt } from './shared.mjs';

const BARS = 'system.bars';
const MOVE = 'system.move';
const STEP = 'system.step';

registerWorkbenchPart({
  id: 'mob-bars',
  group: 'body',
  createTypes: [MOB_BENCH_KEY],
  slot: 'grip',
  labelKey: 'COG.Workbench.Part.MobBars.Label',
  hintKey: 'COG.Workbench.Part.MobBars.Hint',
  mark: { kind: 'heart', colour: 'heal' },
  blanks: ['amount'],
  ...amountAtPlace,
  // One more than the rules give (Table 51's Level rule, or the boss tier's base plus the Floor), or than the count already set.
  add: (system) => ({ [BARS]: (system?.bars ?? derivedBars(system)) + 1 }),
  find: (system) => (system?.bars !== null && system?.bars !== undefined ? [{ path: BARS }] : []),
  // `null`: the rules' count again.
  remove: () => ({ [BARS]: null })
});

registerWorkbenchPart({
  id: 'mob-speed',
  group: 'body',
  createTypes: [MOB_BENCH_KEY],
  slot: 'grip',
  labelKey: 'COG.Workbench.Part.MobSpeed.Label',
  hintKey: 'COG.Workbench.Part.MobSpeed.Hint',
  mark: { kind: 'feather', colour: 'neutral' },
  blanks: ['amount'],
  ...amountAtPlace,
  add: (system) => ({ [MOVE]: wholeAt(system, MOVE) + MOB_PART_START.move, [STEP]: wholeAt(system, STEP) + MOB_PART_START.step }),
  // Move and Step are two places, each found where it is above what a new mob starts with.
  find: (system) => [
    ...(wholeAt(system, MOVE) > MOB_START_MOVE ? [{ path: MOVE }] : []),
    ...(wholeAt(system, STEP) > MOB_START_STEP ? [{ path: STEP }] : [])
  ],
  remove: () => ({ [MOVE]: MOB_START_MOVE, [STEP]: MOB_START_STEP })
});
