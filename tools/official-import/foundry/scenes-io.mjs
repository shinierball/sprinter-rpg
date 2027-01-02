/**
 * tools/official-import/foundry/scenes-io.mjs
 * PLAN 17.4 (design D6). The Foundry side of the official scenes: the world's scenes and walls through the
 * book maps' own io (folder, Level id, create), a few more writes for an upgrade, the recipes' MapEntries and the check that
 * each official picture is served. `writeOfficialScenes` (engine/scenes.mjs) is pure against this object.
 */
import { bookMapsIO } from '#system/src/documents/book-maps/io.mjs';
import { loadMapRecipes, loadHubRecipes } from '#system/src/sourcery/recipes.mjs';
import { planBookMapJobs } from '#system/src/sourcery/maps/plan.mjs';

const fetchJson = async (path) => {
  const res = await fetch(globalThis.foundry.utils.getRoute(path));
  return res.ok ? res.json() : null;
};

/** Our maps as the PDF import would plan them (id, hub tag, placeholder name, layout, recipe walls), by id. No book is read. */
export async function loadMapEntries() {
  const { maps: mapFiles } = await loadMapRecipes(fetchJson);
  const { hubs: hubFiles } = await loadHubRecipes(fetchJson);
  const jobs = planBookMapJobs({ mapFiles, hubFiles, recognition: null, presence: () => ({ need: false, file: null, restore: false }) });
  return new Map(jobs.map((job) => [job.id, job]));
}

/** @returns {Promise<Set<string>>} the paths among `paths` the server did not answer with a success (a `HEAD`, nothing downloaded) */
export async function missingArtPaths(paths) {
  const missing = new Set();
  for (const path of paths) {
    try {
      const res = await fetch(globalThis.foundry.utils.getRoute(path), { method: 'HEAD' });
      if (!res.ok) missing.add(path);
    } catch {
      missing.add(path);
    }
  }
  return missing;
}

/** The io of `writeOfficialScenes`; `findScene` also answers what `planOfficialScenes` needs of a scene already in the world. */
export function officialScenesIO() {
  const base = bookMapsIO();
  return {
    mapsDir: base.mapsDir,
    sceneFolder: base.sceneFolder,
    levelId: base.levelId,
    createScene: base.createScene,
    updatePicture: base.setSceneSrc,
    findScene(id) {
      const doc = globalThis.game.scenes.get(id);
      if (!doc) return null;
      const found = base.findScene(id);
      return {
        ...found,
        tokenCount: doc.tokens.size,
        walls: doc.walls.map((w) => ({ c: [...w.c], door: w.door })),
        // Counts of the GM's other placeables (Scene embedded collections, confirmed in Foundry 14's common/documents/scene.mjs).
        placed: Object.fromEntries(['lights', 'sounds', 'notes', 'drawings', 'tiles', 'regions'].map((k) => [k, doc[k]?.size ?? 0])),
        dims: { sceneX: doc.dimensions.sceneX, sceneY: doc.dimensions.sceneY },
      };
    },
    updateGeometry: (doc, { width, height, size, padding }) => doc.update({ width, height, padding, 'grid.size': size }),
    deleteWalls: (doc) => doc.deleteEmbeddedDocuments('Wall', doc.walls.map((w) => w.id)),
    createWalls: (doc, data) => doc.createEmbeddedDocuments('Wall', data),
    dimensions: (doc) => doc.dimensions,
  };
}
