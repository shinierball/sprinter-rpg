/**
 * What a Grant Buff outcome row (`type: 'buff'`) says about the copy it lands: the Rank (`rank`) and the length
 * (`duration: { type, value }`). A blank Rank and an unknown or empty length mean the buff's own. The executor, the item
 * summary and the sheet all read through here.
 */
import { firstScalar } from '../first-scalar.mjs';
import { TIME_UNITS } from '../time/timing.mjs';

/** The Rank a Grant Buff row stamps on its copy: a whole number above 0, else 0 (none). */
export function outcomeBuffRank(outcome) {
  return Math.max(0, Math.floor(Number(firstScalar(outcome.rank, 0)) || 0));
}

/** The length a Grant Buff row gives its copy: `{ type, value }` with a known unit and an amount, else null (the buff's own length). */
export function outcomeBuffDuration(outcome) {
  const row = outcome.duration;
  if (!row || typeof row !== 'object') return null;
  const type = String(firstScalar(row.type, '')).trim();
  const value = Number(firstScalar(row.value, 0)) || 0;
  return TIME_UNITS[type] && value > 0 ? { type, value } : null;
}
