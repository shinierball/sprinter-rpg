/**
 * Gear sets: pieces share a `set.<id>` tag; the wearer's equipped pieces are counted and each count derives the
 * cumulative tier tags `set.<id>.pieces_1 .. pieces_<count>` (`pieces_N` means "N or more").
 *
 * Reads `system.tags` straight off the piece, never `getItemAllTags`: a set tag is always written, never derived.
 * The caller hands in the worn pieces (`workingGear(actor, actor.items, 'tags')`): `gear-suppression.mjs` is in the
 * import cycle with `documents/active-tags.mjs`, which joins these tags onto the actor, so importing it here would pull this
 * module into the cycle (rail 2).
 */
import { gearSetTierTag, parseGearSetTag, selfTag, splitRoleTag } from '../../data/tag-vocabulary.mjs';

/**
 * How many pieces of each set a wearer has on. `pieces` is the equipped gear whose tags still reach the wearer
 * (`workingGear(actor, actor.items, 'tags')`: a zero zone drops a piece unless it works there). A piece counts once
 * per set it names; two documents with one non-empty `system.identifier` are one piece (an empty identifier counts by
 * document id).
 * @param {Iterable<object>} pieces
 * @returns {Map<string, number>} set id to piece count
 */
export function equippedSetCounts(pieces) {
  const seen = new Map();
  for (const item of pieces ?? []) {
    const tags = Array.isArray(item.system?.tags) ? item.system.tags : [];
    const ids = new Set();
    for (const tag of tags) {
      const parsed = parseGearSetTag(tag);
      if (parsed && parsed.pieces === null && !splitRoleTag(tag)) ids.add(parsed.id);
    }
    if (!ids.size) continue;
    const identifier = typeof item.system?.identifier === 'string' ? item.system.identifier.trim() : '';
    const pieceKey = identifier || `doc:${item.id ?? item._id ?? item.name}`;
    for (const id of ids) {
      if (!seen.has(id)) seen.set(id, new Set());
      seen.get(id).add(pieceKey);
    }
  }
  return new Map([...seen].map(([id, keys]) => [id, keys.size]));
}

/**
 * The cumulative tier tags for a set of counts: `pieces_1` to `pieces_<count>` for each set.
 * @param {Map<string, number>} counts
 * @returns {string[]}
 */
function setPieceTags(counts) {
  const tags = [];
  for (const [id, count] of counts) {
    for (let n = 1; n <= count; n++) tags.push(gearSetTierTag(id, n));
  }
  return tags;
}

/** The tier tags the worn pieces derive. */
export function equippedSetTags(pieces) {
  return setPieceTags(equippedSetCounts(pieces));
}

/**
 * The set tiers a row condition names: each `self.set.<id>.pieces_<n>` in `all` is `{ setId, pieces: n }`; `until` is
 * the tier of the same set's `self.set.<id>.pieces_<m>` in `none` (the row stops at m), else null. Pure.
 * @param {{ all?: string[], none?: string[] }|string[]|null|undefined} condition
 * @returns {Array<{ setId: string, pieces: number, until: number|null }>}
 */
export function tierOfCondition(condition) {
  const all = Array.isArray(condition) ? condition : (Array.isArray(condition?.all) ? condition.all : []);
  const none = Array.isArray(condition?.none) ? condition.none : [];
  const tiers = (list) => list
    .filter((tag) => typeof tag === 'string' && tag.trim().startsWith('self.'))
    .map((tag) => parseGearSetTag(tag))
    .filter((p) => p && p.pieces !== null);
  const stops = tiers(none);
  return tiers(all).map(({ id, pieces }) => ({
    setId: id,
    pieces,
    until: stops.find((s) => s.id === id)?.pieces ?? null
  }));
}

/** The tier tags (`self.set.<id>.pieces_<n>`) a condition bucket holds, as `{ tag, setId, pieces }`. */
const tierTagsOf = (list) => (Array.isArray(list) ? list : []).flatMap((tag) => {
  if (typeof tag !== 'string' || !tag.trim().startsWith('self.')) return [];
  const parsed = parseGearSetTag(tag);
  return parsed && parsed.pieces !== null ? [{ tag, setId: parsed.id, pieces: parsed.pieces }] : [];
});

/**
 * The condition with its set-tier tags replaced: every `self.set.*.pieces_N` leaves `all` and `none` (any set), every
 * other tag stays in its bucket, then `tier` adds `self.set.<id>.pieces_<pieces>` to `all` and, with `until`, the next
 * tier's tag to `none`. A null `tier` is "Always". Pure; the input is not changed.
 * @param {{ all?: string[], any?: string[], none?: string[] }|null|undefined} condition
 * @param {{ setId: string, pieces: number, until?: boolean }|null} tier
 * @returns {{ all: string[], any: string[], none: string[] }}
 */
export function conditionWithTier(condition, tier) {
  const keep = (list) => (Array.isArray(list) ? list : []).filter((tag) => !tierTagsOf([tag]).length);
  const out = { all: keep(condition?.all), any: [...(Array.isArray(condition?.any) ? condition.any : [])], none: keep(condition?.none) };
  if (tier) {
    out.all.unshift(selfTag(gearSetTierTag(tier.setId, tier.pieces)));
    if (tier.until) out.none.unshift(selfTag(gearSetTierTag(tier.setId, tier.pieces + 1)));
  }
  return out;
}

/**
 * How many pieces of a set the wearer has on, read from their `self.*` tags (the highest `self.set.<id>.pieces_<n>`;
 * 0 when none). The sheet and the describer read the count the actor derived, never recount it.
 * @param {Iterable<string>|null|undefined} tags the wearer's `system.selfTags`
 * @param {string} setId
 * @returns {number}
 */
export function wornPieces(tags, setId) {
  let count = 0;
  for (const { setId: id, pieces } of tierTagsOf([...(tags ?? [])])) if (id === setId) count = Math.max(count, pieces);
  return count;
}

/** The set ids with at least one piece worn in `tags` (the wearer's `system.selfTags`), in first-seen order. */
export function wornSetIds(tags) {
  return [...new Set(tierTagsOf([...(tags ?? [])]).map((t) => t.setId))];
}

/** The bare set ids an item names in its own `system.tags` (a typed tier tag is ignored, as the count ignores it). */
export function setIdsOfItem(item) {
  const tags = Array.isArray(item?.system?.tags) ? item.system.tags : [];
  const ids = [];
  for (const tag of tags) {
    const parsed = parseGearSetTag(tag);
    if (parsed && parsed.pieces === null && !splitRoleTag(tag) && !ids.includes(parsed.id)) ids.push(parsed.id);
  }
  return ids;
}
