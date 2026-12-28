/**
 * src/utils/floor/scene-tags.mjs
 * Where a scene's system tags are stored (`flags.sprinter-rpg.tags`): the flag key and the update that writes it. Split from
 * `safe-room.mjs` (10.100c) so a build step can write the tags without importing the actor modules the safe-room check needs.
 */
import { flagPath, readFlag } from '../flags.mjs';

/** The flag a scene's tags live in. */
const SCENE_TAGS_FLAG = 'tags';

/** The update that stores a scene's system tags (read back by `sceneTags`). */
export const sceneTagsUpdate = (tags) => ({ [flagPath(SCENE_TAGS_FLAG)]: tags });

/**
 * A scene's system tags (`flags.sprinter-rpg.tags`), sanitized: an array of trimmed strings, a comma string split, anything
 * else empty.
 * @param {object|null} scene a Scene document or its data
 * @returns {string[]}
 */
export function sceneTags(scene) {
  let raw;
  try { raw = readFlag(scene, SCENE_TAGS_FLAG); } catch { raw = undefined; }
  if (typeof raw === 'string') raw = raw.split(',');
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((t) => typeof t === 'string').map((t) => t.trim()).filter(Boolean))];
}
