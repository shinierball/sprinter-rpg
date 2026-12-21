/**
 * Where the combat simulator's mobs come from, and how many of them a fight starts with (core p. 268, Table 49).
 *
 * `mobPool(query)` lists the world's mobs and the mob compendiums' entries, filtered by floor, creature type, tags and folder,
 * leaving bosses out unless asked, sorted by level then design Floor (the order Tune swaps along). It reads the pack indexes
 * through `getCompendiumEntries`, so a hidden theme or authorship stays hidden. A mob read at the current Floor already carries
 * the +F numbers (p. 270): the pool adds no scaling.
 *
 * `fillChallenge` turns a party size and a Table 49 band into a count per mob kind.
 */
import { getCompendiumEntries } from '../../../content/catalog-source.mjs';
import { matchesTagQuery } from '../../../utils/tag/tag-query.mjs';
import { MOB_TIER_PREFIX } from '../../../utils/tag/tag-mechanics.mjs';
import { MOB_BOSS_TAG } from '../../../data/tag-vocabulary.mjs';
import { getCurrentFloor } from '../../../utils/floor/current-floor.mjs';
import { adversaryPower } from '../../../data/rules/adversary-power.mjs';
import { rngPick } from '../../../utils/rng.mjs';

/** The index fields a pool entry needs beyond the base ones. */
const INDEX_FIELDS = ['type', 'system.details.level', 'system.details.designFloor', 'system.details.creatureType', 'system.tags', 'folder'];

const MOB_TYPE = 'mob';
const SOURCE_WORLD = 'world';
const SOURCE_COMPENDIUM = 'compendium';
/** A fight with two kinds of mob. */
const TWO_KINDS = 2;

const asList = (raw) => (Array.isArray(raw) ? raw : []);
const idOf = (folder) => (folder && typeof folder === 'object' ? folder.id ?? folder._id : folder) || '';
/** Whether a tag list marks a boss (`mob.boss` or a `mob.tier.*` tag): the pool leaves these out unless asked, and a scaled scenario never resizes one. */
export const isBossTags = (tags) => tags.some((t) => t === MOB_BOSS_TAG || t.startsWith(MOB_TIER_PREFIX));

/** A pool entry from a world actor or a compendium index entry (both carry `system.details`). */
function toEntry(doc, source) {
  const details = doc.system?.details ?? {};
  const tags = asList(doc.system?.tags).filter((t) => typeof t === 'string');
  return {
    uuid: doc.uuid,
    name: doc.name,
    level: Number(details.level) || 0,
    designFloor: Number(details.designFloor) || 1,
    creatureType: String(details.creatureType ?? ''),
    tags,
    source,
    folder: idOf(doc.folder)
  };
}

/**
 * @param {{ floor?: number, creatureTypes?: string[], tagsAll?: string[], tagsAny?: string[], folders?: string[], sources?: Array<'world'|'compendium'>, bosses?: boolean }} [query]
 * @returns {Promise<Array<{ uuid: string, name: string, level: number, designFloor: number, creatureType: string, tags: string[], source: 'world'|'compendium', folder: string }>>}
 */
export async function mobPool(query = {}) {
  const {
    floor = getCurrentFloor(), creatureTypes = [], tagsAll = [], tagsAny = [], folders = [],
    sources = [SOURCE_WORLD, SOURCE_COMPENDIUM], bosses = false
  } = query;
  const candidates = [];
  if (sources.includes(SOURCE_WORLD)) {
    for (const actor of globalThis.game?.actors ?? []) {
      if (actor.type === MOB_TYPE) candidates.push(toEntry(actor, SOURCE_WORLD));
    }
  }
  if (sources.includes(SOURCE_COMPENDIUM)) {
    for (const entry of await getCompendiumEntries('mobs', { fields: INDEX_FIELDS })) {
      if (entry.type === MOB_TYPE) candidates.push(toEntry(entry, SOURCE_COMPENDIUM));
    }
  }
  const kinds = new Set(asList(creatureTypes).map((c) => String(c).trim().toLowerCase()));
  const folderIds = new Set(asList(folders).map(idOf));
  const tagQuery = { all: asList(tagsAll), any: asList(tagsAny) };
  const seen = new Set();
  return candidates
    .filter((e) => {
      if (!e.uuid || seen.has(e.uuid)) return false;
      seen.add(e.uuid);
      return e.designFloor <= floor
        && (bosses || !isBossTags(e.tags))
        && (!kinds.size || kinds.has(e.creatureType.trim().toLowerCase()))
        && (!folderIds.size || folderIds.has(e.folder))
        && matchesTagQuery(e.tags, tagQuery);
    })
    .sort((a, b) => a.level - b.level || a.designFloor - b.designFloor || a.name.localeCompare(b.name));
}

/**
 * Table 49's count for the party and band, split over one or two mob kinds. Kinds the GM picked come first; missing ones are
 * drawn from the pool, a second never the same as the first. Two kinds split the total as evenly as possible, the first taking
 * the odd one. Overwhelming's printed count is the start; "or more" is left to Tune. Mobs already on the roster count toward the
 * band: the group is the remainder, `max(0, Table 49's count - rosterMobs)` (Question 5162 a), and a roster at or past the band
 * adds none.
 * @param {{ partySize: number, band: string, kinds?: string[], twoKinds?: boolean, pool?: Array<{ uuid: string }>, rng?: object|Function, rosterMobs?: number }} p
 * @returns {{ counts: Record<string, number>, total: number, bandCount?: number }} `total` is the mobs to add, `bandCount` Table 49's whole count; total 0 and no counts for an unknown band or party size
 */
export function fillChallenge({ partySize, band, kinds = [], twoKinds = false, pool = [], rng, rosterMobs = 0 } = {}) {
  const row = adversaryPower({ partySize, mobCount: 0 })?.rows.find((r) => r.id === band);
  if (!row) return { counts: {}, total: 0 };
  const toAdd = Math.max(0, row.count - Math.max(0, Math.floor(Number(rosterMobs)) || 0));
  if (!toAdd) return { counts: {}, total: 0, bandCount: row.count };
  const wanted = twoKinds || kinds.length >= TWO_KINDS ? TWO_KINDS : 1;
  const chosen = [...new Set(asList(kinds))].slice(0, wanted);
  while (chosen.length < wanted) {
    const pick = rngPick(rng, pool.filter((e) => !chosen.includes(e.uuid)));
    if (!pick) break;
    chosen.push(pick.uuid);
  }
  const counts = {};
  chosen.forEach((uuid, i) => {
    const share = Math.floor(toAdd / chosen.length) + (i < toAdd % chosen.length ? 1 : 0);
    if (share > 0) counts[uuid] = share;
  });
  return { counts, total: toAdd, bandCount: row.count };
}
