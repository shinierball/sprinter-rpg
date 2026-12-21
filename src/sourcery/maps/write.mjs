/**
 * src/sourcery/maps/write.mjs
 * Writing the book maps into the world (10.94 D6): upload each found picture, make its Scene, add the recipe's walls. Pure
 * against an injected `io` (`src/documents/book-maps/io.mjs` is the Foundry side, as `foundryImportIO` is for `commitImport`).
 * Never overwrites a GM's edits: a scene that exists is kept, its picture is restored only when it is the import's own file
 * and that file is gone, and recipe walls go only onto a scene that has none.
 */
import { ownsSrc } from './plan.mjs';
import { bookMapSceneData } from './scene-data.mjs';

/** The label the window's writing line shows ("Writing Book maps (3 of 36)"). */
const WRITING_LABEL = 'Book maps';
const WRITABLE = new Set(['found', 'have']);

const basename = path => String(path).split('/').pop();

/** A step of the write that failed: its message is the reason the report prints. */
class StepFailed extends Error {}

const step = async (reason, run) => {
  try { return await run(); } catch (err) { throw new StepFailed(reason, { cause: err }); }
};

/**
 * @param {object[]} entries MapEntries after the read phase
 * @param {object} io `bookMapsIO()` (or a fake)
 * @param {{ onProgress?: (p: {phase: string, done: number, total: number, label: string}) => void, randomId?: () => string }} [options]
 * @returns {Promise<object[]>} copies in the same order: written entries are `made`, `kept`, `restored` or `failed` (with
 *   `reason`) and no longer hold their picture; every other state is left as it was
 */
export async function writeBookMaps(entries, io, { onProgress, randomId = io.randomId } = {}) {
  const out = entries.map(entry => ({ ...entry }));
  const todo = out.filter(entry => WRITABLE.has(entry.state));
  const dir = io.mapsDir();
  let prepared = null;
  // The directory, the folder and the Level id are made once, before the first write that needs them.
  const prepare = () => (prepared ??= (async () => {
    await io.ensureDir(dir);
    return { folder: await io.sceneFolder(), levelId: io.levelId() };
  })());
  let files = null;
  const filesNow = async () => (files ??= await io.listFiles(dir));

  const addWalls = async (entry, doc, wallCount) => {
    if (wallCount === 0 && entry.walls?.length) await step('walls-failed', () => io.createWalls(doc, entry.walls, entry.layout));
  };
  const makeScene = async (entry, src) => {
    const where = await step('create-failed', prepare);
    const doc = await step('create-failed', () => io.createScene(bookMapSceneData(entry, { src, ...where })));
    await addWalls(entry, doc, 0);
    return 'made';
  };
  const upload = (entry, name) => step('upload-failed', async () => {
    await prepare();
    return io.upload(dir, name, entry.blob);
  });
  const writeOne = async (entry) => {
    const scene = io.findScene(entry.id);
    if (entry.state === 'found') {
      if (!scene) return makeScene(entry, await upload(entry, `${entry.id}-${randomId()}.${entry.ext}`));
      if (entry.restore && ownsSrc(scene.src, entry.id, dir)) {
        const path = await upload(entry, basename(scene.src));
        if (path !== scene.src) await step('restore-failed', () => io.setSceneSrc(scene.doc, scene.levelId, path));
        await addWalls(entry, scene.doc, scene.wallCount);
        return 'restored';
      }
    } else if (!scene) {
      return makeScene(entry, `${dir}/${entry.file}`);
    } else if (ownsSrc(scene.src, entry.id, dir) && !(await filesNow()).has(basename(scene.src))) {
      await step('restore-failed', () => io.setSceneSrc(scene.doc, scene.levelId, `${dir}/${entry.file}`));
      await addWalls(entry, scene.doc, scene.wallCount);
      return 'restored';
    }
    // Walls fit the book's picture: a scene showing the GM's own art gets none.
    if (ownsSrc(scene.src, entry.id, dir)) await addWalls(entry, scene.doc, scene.wallCount);
    return 'kept';
  };

  let done = 0;
  for (const entry of todo) {
    try {
      entry.state = await writeOne(entry);
    } catch (err) {
      Object.assign(entry, { state: 'failed', reason: err instanceof StepFailed ? err.message : 'write-failed' });
      console.warn(`Sprinter RPG | Book map ${entry.id} not written (${entry.reason}):`, err?.cause ?? err);
    }
    delete entry.blob;
    onProgress?.({ phase: 'maps', done: ++done, total: todo.length, label: WRITING_LABEL });
  }
  return out;
}
