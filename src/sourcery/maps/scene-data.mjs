/**
 * src/sourcery/maps/scene-data.mjs
 * The create data of a book-map Scene (10.94 D6): Foundry v14's shape, with the picture on its one Level. Pure; `CONST` and
 * `foundry.utils` are read at call time.
 */
import { sceneTagsUpdate } from '../../utils/floor/scene-tags.mjs';

/**
 * @param {{id: string, name: string, tag: string, layout: {size: number, width: number, height: number}}} entry a MapEntry
 * @param {{src: string, folder: string|null, levelId: string}} where the picture's path, the "Book maps" folder id and the Level's id
 * @returns {object} for `Scene.implementation.create(data, { keepId: true })`
 */
export function bookMapSceneData(entry, { src, folder, levelId }) {
  const { size, width, height } = entry.layout;
  return {
    _id: entry.id,
    name: entry.name,
    folder,
    active: false,
    navigation: false,
    width,
    height,
    initialLevel: levelId,
    levels: [{ _id: levelId, name: entry.name, background: { src } }],
    grid: { type: CONST.GRID_TYPES.SQUARE, size },
    tokenVision: true,
    fog: { mode: CONST.FOG_EXPLORATION_MODES.INDIVIDUAL },
    environment: { globalLight: { enabled: true } },
    ...foundry.utils.expandObject(sceneTagsUpdate([entry.tag]))
  };
}
