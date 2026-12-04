/**
 * The buff sheet's "Ends debuffs after a time" rows (`system.debuffTimers`): per row a tag query on the debuff (the shared
 * tag-query editor), a time with its unit, and the Rank the row starts at. Every input is a 1-to-1 schema field named by its
 * index; the unit options and `selected` flags are worked out here.
 */
import { buildQueryView } from './context-query.mjs';
import { unitOptions } from './context-timing.mjs';
import { TIME_UNITS } from '../../utils/time/timing.mjs';
import { toArray } from './util.mjs';

const BUCKETS = Object.freeze(['all', 'any', 'none']);

/** The unit choices of a timer row: the clock units (seconds to days), and a stored unit that is not one (so the check can flag it). */
function timerUnitOptions(current) {
  return unitOptions('duration', current).filter((o) => TIME_UNITS[o.value]?.kind === 'time' || o.selected);
}

/**
 * @param {object} context the render context (`context.techniqueTagOptions` is set; `context.system` is the working copy)
 */
export function buildDebuffTimersContext(context) {
  const rows = toArray(context.system?.debuffTimers).filter((row) => row && typeof row === 'object');
  context.debuffTimers = {
    tagOptions: context.techniqueTagOptions ?? [],
    rows: rows.map((row, index) => {
      const path = `system.debuffTimers.${index}`;
      return {
        index,
        query: buildQueryView(row.condition, `${path}.condition`, BUCKETS),
        valueName: `${path}.after.value`,
        value: Number.isFinite(Number(row.after?.value)) ? Number(row.after.value) : 0,
        unitName: `${path}.after.unit`,
        unitOptions: timerUnitOptions(String(row.after?.unit ?? '')),
        fromRankName: `${path}.fromRank`,
        fromRank: Number(row.fromRank) || 0
      };
    })
  };
}
