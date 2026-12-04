/**
 * Stored-data migration for rank breaks. An item's `rankBreaks` is a keyed map of breaks (any number, each at its own
 * `rank`) instead of four fixed tiers (spell, skill) or a free object (gear, attack). A key is now only an id, so a break
 * that relied on its key naming its Rank (`rank5`, `rank10`, `rank15`, `rank20`, with no `rank` stored) gets that `rank`
 * written, also when a stored `rank` is 0, blank or negative (the old reader fell back to the id's Rank for those). A free-object entry that is not an object is dropped. The race and class `chosenSkills` / `chosenSpells` rows
 * keep a copy of a skill's or spell's data, so a row carrying `rankBreaks` is converted the same way. Registered at import
 * (`rank-breaks.mjs` imports this file).
 */
import { registerMigration } from '../migrations/registry.mjs';

/** The ids old items used for a break with no `rank` of its own, and the Rank each one meant. */
const KEY_RANKS = { rank5: 5, rank10: 10, rank15: 15, rank20: 20 };

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/** Converts a `rankBreaks` map in place; leaves anything that is not a plain object alone. Returns whether it is one. */
function convertRankBreaks(map) {
  if (!isRecord(map)) return false;
  for (const key of Object.keys(map)) {
    const entry = map[key];
    if (!isRecord(entry)) { delete map[key]; continue; }
    const stored = typeof entry.rank === 'string' && entry.rank.trim() === '' ? NaN : Number(entry.rank);
    const hasRank = Number.isInteger(stored) && stored >= 1;
    if (hasRank) entry.rank = stored;
    else if (Object.hasOwn(KEY_RANKS, key)) entry.rank = KEY_RANKS[key];
  }
  return true;
}

const BREAK_ITEM_TYPES = new Set(['spell', 'skill', 'gear', 'attack']);
/** The item types whose chosen picks keep a copy of a skill's or spell's data. */
const PICK_HOLDER_TYPES = new Set(['race', 'class']);
const PICK_LISTS = ['chosenSkills', 'chosenSpells'];

registerMigration({
  id: 'rank-breaks-any-rank',
  release: '8.5.0',
  covers: [
    'field:Item.spell:rankBreaks', 'field:Item.skill:rankBreaks', 'field:Item.gear:rankBreaks', 'field:Item.attack:rankBreaks',
    'field:Item.race:chosenSkills', 'field:Item.race:chosenSpells', 'field:Item.class:chosenSkills', 'field:Item.class:chosenSpells'
  ],
  documents: {
    Item(source) {
      const system = source?.system;
      if (!isRecord(system)) return source;
      if (BREAK_ITEM_TYPES.has(source.type)) {
        convertRankBreaks(system.rankBreaks);
      } else if (PICK_HOLDER_TYPES.has(source.type)) {
        for (const list of PICK_LISTS) {
          if (!Array.isArray(system[list])) continue;
          for (const row of system[list]) if (isRecord(row)) convertRankBreaks(row.rankBreaks);
        }
      }
      return source;
    }
  }
});
