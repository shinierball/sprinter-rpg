/**
 * src/data/workbench/parts/stacks.mjs
 * "Stacks when applied again" (10.60 section 6.1, group `stacking`): `repeat.mode: 'stack'`, so a second application adds another copy
 * where the default refreshes the first. A buff's blank is the most copies a stack holds (`repeat.max`; empty or 0 is no cap). A debuff
 * lists the part too, with no blank: its `repeat` has `mode` and `into` only, so there is no cap to store (Question 5015).
 */
import { registerWorkbenchPart } from '../registry.mjs';

const STACK = 'stack';
/** The mode a buff or debuff returns to when the part is removed (the schema's default: apply again and the timer is renewed). */
const REFRESH = 'refresh';

registerWorkbenchPart({
  id: 'stacks',
  group: 'stacking',
  createTypes: ['buff', 'debuff'],
  labelKey: 'COG.Workbench.Part.Stacks.Label',
  hintKey: 'COG.Workbench.Part.Stacks.Hint',
  slot: 'grip',
  mark: { kind: 'tally', colour: 'neutral' },
  nameWordKey: 'COG.Workbench.NameWord.Stacks',
  blanks: ['amount'],
  blankValue: (system, place, key) => (key === 'amount' ? (system?.repeat?.max ?? '') : undefined),
  // Empty or 0 is no cap: the schema's `null`.
  setBlank: (system, place, key, value) => (key === 'amount' ? { 'system.repeat.max': Number(value) >= 1 ? Math.trunc(Number(value)) : null } : undefined),
  add: () => ({ 'system.repeat.mode': STACK }),
  // A debuff's place carries no blank: the part's `amount` is the buff's `repeat.max`, which a debuff does not have.
  find: (system, ctx) => (system?.repeat?.mode === STACK ? [{ path: 'system.repeat.mode', ...(ctx?.createType === 'debuff' ? { blanks: [] } : {}) }] : []),
  remove: () => ({ 'system.repeat.mode': REFRESH })
});
