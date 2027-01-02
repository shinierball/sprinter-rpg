/**
 * tools/official-import/engine/tokens.mjs
 * PLAN 17.4b (design D6.5, Question 6338 b). The publisher's token placements of an official scene, re-pointed
 * to our canon mobs: which tokens a scene would take (`planOfficialTokens`), and the write against an injected `io`
 * (`placeOfficialTokens`). Nothing here reads a name from a file of ours: a token's own name is hashed at run time and found in
 * `documents.match.json` (kind mob); its `actorId` is tried first, as D5 says of an `_id`. The import places none; this runs
 * only when the GM asks, one scene at a time. Pure; the Foundry side is foundry/tokens-io.mjs.
 *
 * What is theirs and what is ours: the token's position (`x`, `y`) and its `hidden` state are the publisher's (a hidden token
 * is a spoiler, so it stays hidden); size, disposition, bars, vision and the rest come from our mob's prototype token; their
 * elevation is dropped (our scenes have one level).
 */
import { nameHash } from './match.mjs';
import { findOfficialScene, officialArtPath } from './scenes.mjs';

/** The kind of a documents match entry that names a mob. */
const MOB_KIND = 'mob';

/** The states of a scene's token row, with the words the window shows. */
export const TOKEN_STATES = Object.freeze({
  ready: 'tokens to place',
  done: 'all placed',
  'no-tokens': 'the publisher placed none',
  'no-scene': 'scene not in the world yet',
  'not-official-art': 'does not show the module picture',
  'not-in-bundle': 'not in the bundle',
});

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * The lookup from an official token to our mob: by the official actor `_id` first, then by the hash of the token's name, both
 * inside one module. A hash that two of our mobs share is dropped (never a guess).
 * @param {object[]} documentMatches `readMatchFile` entries of the `documents` format
 * @returns {{ byDoc: Map<string, string>, byHash: Map<string, string|null> }}
 */
export function mobIndex(documentMatches) {
  const byDoc = new Map();
  const byHash = new Map();
  for (const e of documentMatches ?? []) {
    if (e?.kind !== MOB_KIND) continue;
    byDoc.set(`${e.module}/${e.doc}`, e.id);
    const key = `${e.module}/${e.nameHash}`;
    byHash.set(key, byHash.has(key) && byHash.get(key) !== e.id ? null : e.id);
  }
  return { byDoc, byHash };
}

/** Our mob id for one official token of `module`, or null. */
export function mobIdOfToken(token, module, index) {
  const byId = typeof token?.actorId === 'string' ? index.byDoc.get(`${module}/${token.actorId}`) : undefined;
  if (byId) return byId;
  return typeof token?.name === 'string' && token.name ? index.byHash.get(`${module}/${nameHash(token.name)}`) ?? null : null;
}

/** The publisher's tokens of one scene: the Adventure copy of the scene with this `_id` (the scenes packs keep none). */
export function officialSceneTokens(bundle, sceneId) {
  for (const pack of Object.values(bundle?.packs ?? {})) {
    if (pack?.type !== 'Adventure') continue;
    for (const adventure of pack.docs ?? []) {
      const scene = (adventure?.scenes ?? []).find((s) => s?._id === sceneId);
      if (scene) return (Array.isArray(scene.tokens) ? scene.tokens : []).filter((t) => isObject(t) && typeof t._id === 'string');
    }
  }
  return [];
}

/**
 * What the action does for each of our book maps. `world(id)` describes a scene already in the world:
 * `{ src, tokenCount, placed: Set<string>, rect: { x, y, width, height } }` (`placed`: the publisher's token ids already
 * placed on it; `rect`: where the picture stands on the canvas), or null for none.
 * A token is `unmatched` when no mob of ours is named for it, and `off` when its position is outside the picture. The action is
 * offered (`ready`) only for a scene that shows the official picture; otherwise the row says why.
 * @param {object} args
 * @param {object[]} args.matches scene entries
 * @param {object[]} args.documentMatches document entries
 * @param {object} args.bundle `readBundle`'s bundle
 * @param {(id: string) => object|null} args.world
 * @returns {object[]} `{ id, module, state, tokens: [{ key, x, y, mobId, hidden }], total, placed, unmatched, off, others, reason? }` per scene entry
 */
export function planOfficialTokens({ matches, documentMatches, bundle, world }) {
  const index = mobIndex(documentMatches);
  return matches.map((match) => {
    const row = { id: match.id, module: match.module, state: 'not-in-bundle', tokens: [], total: 0, placed: 0, unmatched: 0, off: 0, others: 0 };
    const found = findOfficialScene(bundle, match);
    if (!found) return row;
    const scene = world(match.id);
    if (!scene) return { ...row, state: 'no-scene', reason: 'import the scene first' };
    const src = officialArtPath(found.doc, match.module);
    if (!src || scene.src !== src) return { ...row, state: 'not-official-art', reason: 'positions fit only the module picture; this scene keeps another one' };
    const theirs = officialSceneTokens(bundle, found.doc._id);
    row.total = theirs.length;
    if (!theirs.length) return { ...row, state: 'no-tokens' };
    const placed = scene.placed ?? new Set();
    row.others = Math.max(0, (scene.tokenCount ?? 0) - placed.size);
    const seen = new Set();
    for (const t of theirs) {
      if (placed.has(t._id)) { row.placed += 1; continue; }
      if (seen.has(t._id)) continue;
      seen.add(t._id);
      const mobId = mobIdOfToken(t, match.module, index);
      if (!mobId) { row.unmatched += 1; continue; }
      const r = scene.rect;
      if (!finite(t.x) || !finite(t.y) || (r && (t.x < r.x || t.y < r.y || t.x >= r.x + r.width || t.y >= r.y + r.height))) { row.off += 1; continue; }
      row.tokens.push({ key: t._id, x: Math.round(t.x), y: Math.round(t.y), mobId, hidden: t.hidden === true });
    }
    return { ...row, state: row.tokens.length ? 'ready' : 'done' };
  });
}

/** One line per state with a count, and one row per map, for the window (ids and our words, numbers only). */
export function tokenSummary(plan) {
  const rows = plan.map((p) => ({
    id: p.id, state: p.state, label: TOKEN_STATES[p.state] ?? p.state, canPlace: p.state === 'ready',
    toPlace: p.tokens.length, placed: p.placed, unmatched: p.unmatched, off: p.off, others: p.others, reason: p.reason ?? '',
  }));
  return rows;
}

/**
 * Place one scene's tokens through `io.placeTokens(sceneId, tokens)`; the plan's entry is not changed.
 * @param {object} entry a `planOfficialTokens` row
 * @param {{ placeTokens: (sceneId: string, tokens: object[]) => Promise<{ placed: number, missing: number, failed?: boolean }> }} io
 * @returns {Promise<{ id: string, placed: number, missing: number, skipped: number, failed: boolean }>} `skipped`: unmatched and off-picture tokens
 */
export async function placeOfficialTokens(entry, io) {
  const out = { id: entry.id, placed: 0, missing: 0, skipped: entry.unmatched + entry.off, failed: false };
  if (entry.state !== 'ready') return out;
  try {
    const res = await io.placeTokens(entry.id, entry.tokens);
    return { ...out, placed: res.placed, missing: res.missing, failed: res.failed === true };
  } catch (err) {
    console.warn(`Sprinter Module Transfer | Tokens of ${entry.id} not placed:`, err);
    return { ...out, failed: true };
  }
}
