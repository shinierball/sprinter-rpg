/**
 * World folders found by a flag, never by name (GEMINI §2): `flags.sprinter-rpg.folderKey`. A GM may rename the folder
 * and it is still found; it is created on first use. Shared by the Skill Manager, the loot box Pre-roll and the Sourcery book maps.
 */
import { readFlag, withFlags } from '../flags.mjs';

const FOLDER_KEY = 'folderKey';

/**
 * Find or create a world folder of one document type.
 * @param {string} type the folder's document type (`Item`, `Scene`, ...); a folder of another type with the same key is not found
 * @param {string} key the `folderKey` flag
 * @param {string} name the name given to a new folder
 * @param {{ color?: string }} [opts]
 * @returns {Promise<Folder|null>} null when there is no world, or the user may not create folders and none exists
 */
export async function getOrCreateFolder(type, key, name, { color = '' } = {}) {
  const game = globalThis.game;
  if (!game?.folders) return null;
  let folder = game.folders.find((f) => f.type === type && readFlag(f, FOLDER_KEY) === key);
  if (!folder && (game.user?.isGM || game.user?.can?.('FOLDER_CREATE'))) {
    try {
      folder = await globalThis.Folder.create({ name, type, ...(color ? { color } : {}), ...withFlags({}, { [FOLDER_KEY]: key }) });
    } catch (err) {
      console.warn(`Sprinter RPG | Could not create the ${name} folder:`, err);
    }
  }
  return folder ?? null;
}

/** Find or create a world Item folder (see `getOrCreateFolder`). */
export const getOrCreateItemFolder = (key, name, opts) => getOrCreateFolder('Item', key, name, opts);
