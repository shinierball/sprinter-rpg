/**
 * src/data/workbench/parts/space-upgrade/crafting-rows.mjs
 * The six curated crafting rows a studio or a crafting table typically carries (group `facilities`): crafting time, batch time and materials
 * (a `craftModifiers` row with a multiplier), salvage (a `craftModifiers` row with whole tiers), a crafting-check bonus and crafting-check
 * Advantage (a `checkModifiers` row). Each is found at every row of its kind, and stands as a poster on the wall. Every other row kind is
 * reached through Advanced. A studio's check rows need no condition: they reach only the crafting checks of steps that use that studio's table type.
 */
import { getPath } from '../../../../utils/set-path.mjs';
import { registerWorkbenchPart } from '../../registry.mjs';
import { POSTER_SPACING } from '../../shapes/room.mjs';
import { amountIn, appendRow, removeRowAt, rowsWhere } from '../stat-rows.mjs';

/** What a new multiplier row starts as (halves the time or the materials), a new salvage row (one tier better) and a check bonus. */
const CRAFT_START_MULTIPLIER = 0.5;
const SALVAGE_START_TIERS = 1;
const CHECK_START_BONUS = 1;

const poster = (colour) => ({ kind: 'poster', colour, each: true, spacing: POSTER_SPACING });

/** One row part over `table` rows of `kind`. */
function rowPart({ id, table, kind, name, colour, row, extra }) {
  registerWorkbenchPart({
    id,
    group: 'facilities',
    createTypes: ['space_upgrade'],
    slot: 'strike',
    labelKey: `COG.Workbench.Space.Part.${name}.Label`,
    hintKey: `COG.Workbench.Space.Part.${name}.Hint`,
    mark: poster(colour),
    add: (system) => appendRow(system, table, row),
    find: (system) => rowsWhere(system, table, (found) => found?.kind === kind),
    remove: removeRowAt,
    ...extra
  });
}

// A multiplier is the one decimal blank: it shows and writes the row's `multiplier` (never below zero: the schema's own floor).
const multiplierBlank = {
  blanks: ['value'],
  blankValue: (system, place, key) => (key === 'value' ? getPath({ system }, `${place}.multiplier`) : undefined),
  setBlank: (system, place, key, to) => (key === 'value' ? { [`${place}.multiplier`]: Math.max(0, Number(to) || 0) } : undefined)
};
const wholeValueBlank = { blanks: ['amount'], ...amountIn('value') };

for (const [id, kind, name] of [['craft.time', 'time', 'CraftTime'], ['craft.batchTime', 'batchTime', 'CraftBatchTime'], ['craft.materials', 'materials', 'CraftMaterials']]) {
  rowPart({ id, table: 'craftModifiers', kind, name, colour: 'neutral', row: { kind, multiplier: CRAFT_START_MULTIPLIER }, extra: multiplierBlank });
}

rowPart({ id: 'craft.salvage', table: 'craftModifiers', kind: 'salvage', name: 'CraftSalvage', colour: 'neutral', row: { kind: 'salvage', value: SALVAGE_START_TIERS }, extra: wholeValueBlank });
rowPart({ id: 'craft-check.bonus', table: 'checkModifiers', kind: 'bonus', name: 'CraftCheckBonus', colour: 'gold', row: { kind: 'bonus', value: CHECK_START_BONUS }, extra: wholeValueBlank });
rowPart({ id: 'craft-check.advantage', table: 'checkModifiers', kind: 'advantage', name: 'CraftCheckAdvantage', colour: 'gold', row: { kind: 'advantage', advantage: 'advantage' } });
