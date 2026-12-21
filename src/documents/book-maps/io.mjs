/**
 * src/documents/book-maps/io.mjs
 * The Foundry side of the book-map write (10.94 D14): the world's data folder through the FilePicker, Scenes, the "Book maps"
 * folder and Walls. `writeBookMaps` (src/sourcery/maps/write.mjs) is pure against this object; the importer window wires them.
 */
import { getFilePicker } from '../../compat.mjs';
import { getOrCreateFolder } from '../../utils/ui/world-folder.mjs';
import { wallData } from '../../sourcery/maps/layout.mjs';

/** The folder-key flag of the Scene folder the maps are filed in. */
const BOOK_MAPS_FOLDER_KEY = 'bookMaps';
const RANDOM_ID_LENGTH = 16;
const DATA_SOURCE = 'data';
/** Path segments of `worlds/<id>`: a folder is created only below these. */
const WORLD_SEGMENTS = 2;

const lastSegment = path => decodeURIComponent(String(path).split('/').pop());

/** @returns {{ canUpload: () => boolean, mapsDir: () => string, ensureDir: Function, listFiles: Function, upload: Function, findScene: Function, setSceneSrc: Function, sceneFolder: Function, levelId: () => string, randomId: () => string, createScene: Function, createWalls: Function }} */
export function bookMapsIO() {
  return {
    canUpload: () => !!globalThis.game.user?.isGM && !!globalThis.game.user.can?.('FILES_UPLOAD'),
    mapsDir: () => `worlds/${globalThis.game.world.id}/sourcery/maps`,
    /** `createDirectory` rejects when the folder exists, so a rejection is confirmed with `browse` (no guess about the server's message). */
    async ensureDir(dir) {
      const FP = getFilePicker();
      const parts = dir.split('/');
      for (let n = WORLD_SEGMENTS + 1; n <= parts.length; n++) {
        const level = parts.slice(0, n).join('/');
        try {
          await FP.createDirectory(DATA_SOURCE, level);
        } catch (err) {
          try { await FP.browse(DATA_SOURCE, level); } catch { throw err; }
        }
      }
    },
    async listFiles(dir) {
      let files;
      try { files = (await getFilePicker().browse(DATA_SOURCE, dir)).files ?? []; } catch { files = []; }
      return new Set(files.map(lastSegment));
    },
    /** `FilePicker.upload` reports failure by its return value (false, undefined or an object with no path), never by throwing. */
    async upload(dir, name, blob) {
      const res = await getFilePicker().upload(DATA_SOURCE, dir, new File([blob], name, { type: blob.type }), {}, { notify: false });
      if (!res?.path) throw new Error('upload-failed');
      return res.path;
    },
    findScene(id) {
      const doc = globalThis.game.scenes.get(id);
      if (!doc) return null;
      return { doc, levelId: doc.initialLevel?.id ?? null, src: doc.initialLevel?.background?.src ?? null, wallCount: doc.walls.size };
    },
    setSceneSrc: (doc, levelId, path) => doc.updateEmbeddedDocuments('Level', [{ _id: levelId, 'background.src': path }]),
    async sceneFolder() {
      return (await getOrCreateFolder('Scene', BOOK_MAPS_FOLDER_KEY, globalThis.game.i18n.localize('COG.Sourcery.Maps.Folder')))?.id ?? null;
    },
    levelId: () => globalThis.foundry.documents.BaseScene.metadata.defaultLevelId,
    randomId: () => globalThis.foundry.utils.randomID(RANDOM_ID_LENGTH),
    createScene: (data) => globalThis.Scene.implementation.create(data, { keepId: true }),
    async createWalls(doc, walls, layout) {
      await doc.createEmbeddedDocuments('Wall', wallData(walls, layout, doc.dimensions));
    }
  };
}
