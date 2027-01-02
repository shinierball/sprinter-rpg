/**
 * tools/official-import/foundry/art-io.mjs
 * PLAN 17.6 (design D7). The Foundry side of "Art on documents": what the world holds of our canon documents
 * (their pictures and the `officialArt` record, read from each pack's index; the world actors made from a canon actor, found as the
 * mob updater does by `_stats.compendiumSource`; the tokens placed for those actors), and the writes. Updates carry
 * `cogAuthorship: false`, as the system's own book updater (`sync-mobs.mjs`) does: the importer's picture is not a hand edit.
 */
import { worldPackId } from '#system/src/sourcery/canon.mjs';
import { ART_FLAG_FIELD, DEFAULT_ART } from '../engine/art.mjs';
import { ART_KINDS } from '../engine/art-kinds.mjs';
import { getFilePicker } from '#system/src/compat.mjs';
import { fileHash } from '../engine/match.mjs';
import { withUnlockedPack } from './pack-lock.mjs';
import { withForcedDeletions } from './convert-flags.mjs';
import { ART_FLAG, importerFlag } from '../engine/flags.mjs';

// A fresh object per call: Foundry adds its own keys (`parent`, `pack`) to the operation it is given.
const options = () => ({ cogAuthorship: false });
const INDEX_FIELDS = ['img', 'prototypeToken.texture.src', ART_FLAG_FIELD];
const recordOf = (doc) => {
  const flag = importerFlag(doc, ART_FLAG);
  return flag && typeof flag === 'object' ? { img: flag.img, token: flag.token } : {};
};

/**
 * The files of the installed modules' folders the entries name: one `browse` per `<module>/<dir>` pair. A folder that cannot be
 * listed (the module is not installed on this server, no permission) is one problem line and an empty map: the entries that need it
 * come out `missing-art` and nothing is written for them.
 * @param {object[]} entries the `art` recipe's entries
 * @returns {Promise<{ listing: Map<string, Map<string, string>>, problems: string[] }>} `<module>/<dir>` to file hash to the path as `browse` gave it
 */
export async function listModuleArt(entries) {
  const pairs = new Set();
  for (const entry of entries ?? []) for (const pic of [entry.img, entry.token]) if (pic) pairs.add(`${entry.module}/${pic.dir}`);
  const listing = new Map();
  const problems = [];
  for (const pair of [...pairs].sort()) {
    const files = new Map();
    try {
      const { files: paths = [] } = await getFilePicker().browse('data', `modules/${pair}`);
      for (const path of paths) files.set(fileHash(path), path);
    } catch (err) {
      console.warn('Sprinter Module Transfer | Art folder not listed:', err);
      problems.push(`the folder modules/${pair} could not be listed: the publisher's module must be installed on this server`);
    }
    listing.set(pair, files);
  }
  return { listing, problems };
}

/** `update` with each `DEFAULT_ART` replaced by the default picture `defaultOf(field)` names (read only when one is there). */
function withDefaults(update, defaultOf) {
  return withForcedDeletions(Object.fromEntries(Object.entries(update).map(([path, value]) => [path, value === DEFAULT_ART ? defaultOf(path) : value])));
}

/** Foundry's own default picture of an actor or item as the data describes it: `{ img, token }`. */
function defaultArtOf(isActor, data) {
  const { Actor, Item } = globalThis;
  if (!isActor) return { img: Item.implementation.getDefaultArtwork(data).img };
  const art = Actor.implementation.getDefaultArtwork(data);
  return { img: art.img, token: art.texture?.src };
}

/**
 * The pictures of the canon document a world actor was made from (`_stats.compendiumSource`), or `{}`: what a withdrawn world
 * copy or placed token goes back to, so it shows our icon again and not Foundry's class default.
 */
async function canonArtOf(actor) {
  const source = actor?._stats?.compendiumSource;
  if (typeof source !== 'string') return {};
  const canon = await Promise.resolve(globalThis.fromUuid?.(source)).catch(() => null);
  return canon ? { img: canon.img, token: canon.prototypeToken?.texture?.src } : {};
}

/**
 * Read the world once: the index of each canon pack that holds a matched kind, the world actors made from canon actors, and the
 * tokens placed for those actors. Returns the `world(kind, id)` lookup of `planOfficialArt`.
 * @returns {Promise<(kind: string, id: string) => object|null>}
 */
export async function loadArtWorld() {
  const { game } = globalThis;
  const indexes = new Map();
  for (const def of Object.values(ART_KINDS)) {
    if (indexes.has(def.pack)) continue;
    const pack = game.packs.get(worldPackId(def.pack));
    indexes.set(def.pack, pack ? await pack.getIndex({ fields: INDEX_FIELDS }) : null);
  }
  const copiesBySource = new Map();
  const actorIds = new Set();
  for (const actor of game.actors ?? []) {
    const source = actor?._stats?.compendiumSource;
    if (typeof source !== 'string') continue;
    copiesBySource.set(source, [...(copiesBySource.get(source) ?? []), actor]);
    actorIds.add(actor.id);
  }
  const tokensByActor = new Map();
  for (const scene of game.scenes ?? []) {
    for (const token of scene.tokens ?? []) {
      if (!actorIds.has(token.actorId)) continue;
      tokensByActor.set(token.actorId, [...(tokensByActor.get(token.actorId) ?? []), { ref: token.id, scene: scene.id, src: token.texture?.src }]);
    }
  }
  return (kind, id) => {
    const def = ART_KINDS[kind];
    const entry = def ? indexes.get(def.pack)?.get(id) : null;
    if (!entry) return null;
    const packId = worldPackId(def.pack);
    return {
      img: entry.img,
      token: entry.prototypeToken?.texture?.src,
      recorded: recordOf(entry),
      copies: (copiesBySource.get(`Compendium.${packId}.Actor.${id}`) ?? []).map((actor) => ({
        ref: actor.id, img: actor.img, token: actor.prototypeToken?.texture?.src, recorded: recordOf(actor), tokens: tokensByActor.get(actor.id) ?? [],
      })),
    };
  };
}

/** The io of `writeOfficialArt`. GM only. */
export const officialArtIO = () => ({
  async updateDocument(kind, id, update) {
    const pack = globalThis.game.packs.get(worldPackId(ART_KINDS[kind].pack));
    const doc = await pack?.getDocument(id);
    if (!doc) throw new Error('the canon document is not in its pack');
    const art = () => defaultArtOf(ART_KINDS[kind].actor, doc.toObject());
    await withUnlockedPack(pack, () => doc.update(withDefaults(update, (path) => (path === 'img' ? art().img : art().token)), options()));
  },
  async updateCopy(actorId, update) {
    const actor = globalThis.game.actors.get(actorId);
    if (!actor) throw new Error('the world actor is gone');
    const art = () => defaultArtOf(true, actor.toObject());
    const canon = Object.values(update).includes(DEFAULT_ART) ? await canonArtOf(actor) : {};
    await actor.update(withDefaults(update, (path) => (path === 'img' ? canon.img || art().img : canon.token || art().token)), options());
  },
  async updateTokens(sceneId, updates) {
    const scene = globalThis.game.scenes.get(sceneId);
    if (!scene) throw new Error('the scene is gone');
    const withdrawn = async (ref) => {
      const actor = scene.tokens.get(ref)?.actor;
      return (await canonArtOf(actor)).token || defaultArtOf(true, actor?.toObject() ?? {}).token;
    };
    const data = [];
    for (const u of updates) data.push({ _id: u.ref, 'texture.src': u.src === DEFAULT_ART ? await withdrawn(u.ref) : u.src });
    await scene.updateEmbeddedDocuments('Token', data, options());
  },
});
