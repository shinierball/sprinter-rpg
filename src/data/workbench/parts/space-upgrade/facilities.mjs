/**
 * src/data/workbench/parts/space-upgrade/facilities.mjs
 * The space upgrade's facility parts (group `facilities`): the training room, the crafting table, the studio and the storefront (a house
 * rule). Each turns its block's `enabled` on and is found where it is on; removing it writes `enabled: false` and keeps the block's other
 * values, so a removed and re-added table keeps its type. A table or a studio names its table type through a `tableType` blank; the
 * training room's blank is its roll bonus. Each stands as one piece of furniture along the floor line.
 */
import { registerWorkbenchPart } from '../../registry.mjs';
import { FURNITURE_SPACING } from '../../shapes/room.mjs';

const furniture = (kind) => ({ kind, colour: 'neutral', along: 'drip', each: true, spacing: FURNITURE_SPACING });
const enabled = (system, block) => system?.[block]?.enabled === true;
const typeOf = (system, block) => String(system?.[block]?.tableTypeTag ?? '').trim();
const firstType = (ctx) => String(ctx?.tableTypes?.[0]?.value ?? '');

/** One facility part: `extra` adds what is particular to it (a blank, a note). */
function facilityPart({ id, block, name, mark, ...extra }) {
  registerWorkbenchPart({
    id,
    group: 'facilities',
    createTypes: ['space_upgrade'],
    slot: 'strike',
    labelKey: `COG.Workbench.Space.Part.${name}.Label`,
    hintKey: `COG.Workbench.Space.Part.${name}.Hint`,
    mark: furniture(mark),
    find: (system) => (enabled(system, block) ? [{ path: `system.${block}` }] : []),
    remove: () => ({ [`system.${block}.enabled`]: false }),
    ...extra
  });
}

facilityPart({
  id: 'training',
  block: 'training',
  name: 'Training',
  mark: 'dumbbell',
  blanks: ['amount'],
  // The place is the whole block; its blank is the room's roll bonus.
  blankValue: (system, place, key) => (key === 'amount' ? Number(system?.training?.rollBonus) || 0 : undefined),
  setBlank: (system, place, key, to) => (key === 'amount' ? { 'system.training.rollBonus': Math.trunc(Number(to) || 0) } : undefined),
  add: () => ({ 'system.training.enabled': true })
});

/** A table or a studio: the block's table type is the first the world has unless it already names one. */
for (const [id, block, name, mark] of [['crafting-table', 'craftingTable', 'CraftingTable', 'anvil'], ['studio', 'studio', 'Studio', 'easel']]) {
  facilityPart({
    id,
    block,
    name,
    mark,
    blanks: ['tableType'],
    blankValue: (system, place, key) => (key === 'tableType' ? typeOf(system, block) : undefined),
    setBlank: (system, place, key, to) => (key === 'tableType' ? { [`system.${block}.tableTypeTag`]: String(to ?? '').trim() } : undefined),
    add: (system, ctx) => ({ [`system.${block}.enabled`]: true, [`system.${block}.tableTypeTag`]: typeOf(system, block) || firstType(ctx) }),
    // No table type in the world: nothing to name yet (the item check says so too). A studio also says what it wants and does.
    addNote: (system, ctx) => (typeOf(system, block) || firstType(ctx) ? (block === 'studio' ? 'COG.Workbench.Space.Note.StudioRank' : '') : 'COG.Workbench.Space.Note.NoTableType')
  });
}

facilityPart({
  id: 'storefront',
  block: 'storefront',
  name: 'Storefront',
  mark: 'till',
  add: () => ({ 'system.storefront.enabled': true })
});
