/**
 * Who may see a recipe of a recipe book (pure: no writes, no `game` reads). A recipe entry's `visibility` is
 * `{ hidden, requires, seenBy }`: `hidden` keeps it from every player, `requires` shows it only to a reader whose Skills meet
 * every requirement row, and `seenBy` lists the uuids of the crawlers that have met the gate: such a crawler keeps seeing the
 * recipe after losing the Skill, but cannot use it. The GM sees every recipe. Hiding is presentation: the data still reaches every client, so each surface
 * that shows recipes to one viewer asks `recipeView`, and shared output (chat cards, tooltips) lists only `isPublicRecipe`.
 */
import { checkRequirements, summarizeRequirement } from '../character/requirements.mjs';

const text = (v) => String(v ?? '').trim();

/**
 * An entry's `visibility`, sanitised. A stored row that is not an object stays in
 * the list as a row with no kind, which the gate reads as unmet.
 */
function recipeVisibilityOf(entry) {
  const raw = entry?.visibility;
  const requires = Array.isArray(raw?.requires) ? raw.requires.map((row) => (row && typeof row === 'object' ? row : { kind: '' })) : [];
  const seenBy = Array.isArray(raw?.seenBy) ? [...new Set(raw.seenBy.map(text).filter(Boolean))] : [];
  return { hidden: raw?.hidden === true, requires, seenBy };
}

/** Whether a Skill row names a Skill: an identifier, a list of them, or a tag query. */
function namesSkill(row) {
  const query = row.query && typeof row.query === 'object' ? ['all', 'any', 'none'].some((k) => Array.isArray(row.query[k]) && row.query[k].some(text)) : false;
  return Boolean(text(row.identifier)) || (Array.isArray(row.options) && row.options.some(text)) || query;
}

/**
 * A row that can never read as met: one with no kind (the checker would read it as a Stat row that needs nothing), or a Skill
 * row that names no Skill or needs less than Rank 1 (a Skill is had at Rank 1 or more).
 */
export const isUnusableGateRow = (row) => !text(row.kind) || (row.kind === 'skillRank' && (!namesSkill(row) || !(Number(row.value) >= 1)));

/**
 * Whether the reader meets every requirement row. Fails closed: a row is met only when the checker says `met`; a row of an
 * unknown kind, one that throws, or one the checker cannot judge counts as unmet, and so does a Skill row with no Skill or
 * a Rank below 1. No reader meets nothing.
 */
function gateMet(requires, reader, readers) {
  if (!reader || !requires.length || requires.some(isUnusableGateRow)) return false;
  try {
    const { rows } = checkRequirements(reader, { type: '', name: '', system: { requirements: requires } }, readers);
    return rows.length === requires.length && rows.every((row) => row.status === 'met');
  } catch {
    return false;
  }
}

/**
 * Whether anyone can see this recipe: no hide and no gate. Shared output (the describer behind inventory tooltips, chat
 * cards and exports) uses this for everyone, the GM included.
 * @param {object} entry a recipe entry
 */
export function isPublicRecipe(entry) {
  const { hidden, requires } = recipeVisibilityOf(entry);
  return !hidden && requires.length === 0;
}

/**
 * How one viewer sees one recipe.
 * - the GM sees every recipe, and `usable` is the verdict for the reader given; `hidden` and `gated` say why it would be kept
 *   from a player;
 * - a hidden recipe is shown to no player, whatever the reader has or has seen (the GM's hide wins);
 * - a gated recipe is shown and usable when the reader meets the gate (`gateMet`), shown but not usable when the reader's
 *   uuid is in `seenBy` (it was read once), and not shown otherwise, and never without a reader;
 * - `recordSeen` is true when a player's reader meets the gate of a shown recipe and is not yet in `seenBy`: the caller
 *   records it (the write is not made here).
 * @param {object} entry a recipe entry
 * @param {{ isGM?: boolean, reader?: object|null, readers?: object }} viewer `reader` is the crawler whose Skills the gate
 *   reads; `readers` is its `requirementSubject`, shared when many recipes are judged
 * @returns {{ shown: boolean, usable: boolean, seen: boolean, recordSeen: boolean, hidden: boolean, gated: boolean,
 *   gateMet: boolean|null, gateLines: string[] }}
 */
export function recipeView(entry, { isGM = false, reader = null, readers } = {}) {
  const { hidden, requires, seenBy } = recipeVisibilityOf(entry);
  const gated = requires.length > 0;
  const met = gated ? gateMet(requires, reader, readers) : null;
  const seen = Boolean(reader?.uuid) && seenBy.includes(reader.uuid);
  const gateLines = gated ? requires.map((row) => { try { return summarizeRequirement(row); } catch { return ''; } }).filter(Boolean) : [];
  const player = !isGM && !hidden;
  const shown = Boolean(isGM) || (!hidden && (!gated || met === true || seen));
  const usable = gated ? met === true : true;
  return { shown, usable, seen, recordSeen: player && gated && met === true && !seen, hidden, gated, gateMet: met, gateLines };
}
