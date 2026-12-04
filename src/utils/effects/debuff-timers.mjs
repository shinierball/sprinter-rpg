import { TIME_UNITS, amountSeconds } from '../time/timing.mjs';
import { isNonEmptyTagQuery, matchesTagQuery } from '../tag/tag-query.mjs';

/**
 * A buff's usable timer rows: `[{ query, seconds, after: { value, unit }, fromRank }]`. A row with an empty query, a unit that is not a clock unit,
 * or no time is dropped (an empty query matches nothing here, never everything).
 * @param {object|null|undefined} buff
 */
export function debuffTimersOf(buff) {
  const rows = buff?.system?.debuffTimers;
  if (!Array.isArray(rows)) return [];
  const usable = [];
  for (const row of rows) {
    if (!isNonEmptyTagQuery(row?.condition)) continue;
    if (TIME_UNITS[row.after?.unit]?.kind !== 'time') continue;
    const seconds = amountSeconds(row.after.unit, row.after.value);
    if (!(seconds > 0)) continue;
    usable.push({ query: row.condition, seconds, after: { value: Number(row.after.value), unit: row.after.unit }, fromRank: Number(row.fromRank) || 0 });
  }
  return usable;
}

/**
 * The time after which a debuff with these tags ends, over the sources' reached rows (`fromRank` at most the source's own
 * Rank) whose query matches: the shortest, with the source that sets it. Null when none applies.
 * @param {Set<string>|string[]} debuffTags
 * @param {object[]} sources buffs (or the entries of a held Skill's kept buffs), each read at its own `system.rank`
 * @returns {{ seconds: number, source: object }|null}
 */
export function debuffTimerFor(debuffTags, sources) {
  let best = null;
  for (const source of sources ?? []) {
    const rank = Number(source?.system?.rank) || 0;
    for (const row of debuffTimersOf(source)) {
      if (row.fromRank > rank || !matchesTagQuery(debuffTags, row.query)) continue;
      if (!best || row.seconds < best.seconds) best = { seconds: row.seconds, source };
    }
  }
  return best;
}
