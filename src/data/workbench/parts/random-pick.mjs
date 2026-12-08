/**
 * src/data/workbench/parts/random-pick.mjs
 * "Random pick" (10.60 section 6.2, group `fields`): the item rolls one of its outcomes by weight instead of running them all
 * (`system.executionMode: 'random'`). Not on `loot-scratch-ticket`, which is always random: its create types leave it out. The use parts
 * that give each outcome its weight blank are built in 10.60d1b; this part only sets the mode.
 */
import { registerWorkbenchPart } from '../registry.mjs';
import { SCRATCH_TICKET_CREATE_TYPE, USABLE_LOOT_CREATE_TYPES } from '../../builders/loot-create-types.mjs';

const RANDOM = 'random';
/** What the part's removal writes: the mode the sheet and the executor read as "every outcome". */
const ALL = 'all';

registerWorkbenchPart({
  id: 'random-pick',
  group: 'fields',
  createTypes: USABLE_LOOT_CREATE_TYPES.filter((type) => type !== SCRATCH_TICKET_CREATE_TYPE),
  labelKey: 'COG.Workbench.Part.RandomPick.Label',
  hintKey: 'COG.Workbench.Part.RandomPick.Hint',
  slot: 'grip',
  nameWordKey: 'COG.Workbench.NameWord.RandomPick',
  add: () => ({ 'system.executionMode': RANDOM }),
  find: (system) => (String(system?.executionMode ?? '').toLowerCase().trim() === RANDOM ? [{ path: 'system.executionMode' }] : []),
  remove: () => ({ 'system.executionMode': ALL })
});
