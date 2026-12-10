/**
 * src/data/workbench/parts/mob/rewards.mjs
 * What a mob leaves behind (10.62 section 6, group `rewards`): `mob-trophy` appends the creator's own blank trophy row
 * (`newLootRow()`). A trophy is found at each `system.loot.<i>`; its `quantity` blank is the row's own, written through the creator's
 * `setLoot`; its name, loot type, value and description are in the card. The whole `system.loot` list is written as copies (the host
 * takes a whole list uncoerced), so the new row is the creator's own and nothing the draft holds is shared.
 */
import { newLootRow } from '../../../mob-creator/draft.mjs';
import { registerWorkbenchPart } from '../../registry.mjs';
import { MOB_BENCH_KEY } from '../../kinds/mob.mjs';
import { removeRowAt } from '../stat-rows.mjs';

const LOOT = 'system.loot';
const lootOf = (system) => (Array.isArray(system?.loot) ? system.loot : []);

registerWorkbenchPart({
  id: 'mob-trophy',
  group: 'rewards',
  createTypes: [MOB_BENCH_KEY],
  slot: 'tag',
  labelKey: 'COG.Workbench.Part.MobTrophy.Label',
  hintKey: 'COG.Workbench.Part.MobTrophy.Hint',
  mark: { kind: 'coin', colour: 'gold' },
  blanks: ['quantity'],
  add: (system) => ({ [LOOT]: [...structuredClone(lootOf(system)), newLootRow()] }),
  find: (system) => lootOf(system).map((row, index) => ({ path: `${LOOT}.${index}` })),
  remove: removeRowAt
});
