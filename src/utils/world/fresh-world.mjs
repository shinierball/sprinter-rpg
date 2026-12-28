/**
 * src/utils/world/fresh-world.mjs
 * What marks the scene the system made for an empty world, and whether the world is still the empty world it made (the
 * Backlot offer's "Import and start here" replaces that scene only then). Pure: a snapshot in, a verdict out.
 */

/**
 * Foundry 14's own welcome scene, which core creates in a new world ("Foundry Virtual Tabletop"). It carries no system flag.
 * The id is core's, from its `nue/defaultscene/scene.json`; core ships that scene with one tile (its logo) and five lights.
 */
export const WELCOME_SCENE_ID = 'NUEDEFAULTSCENE0';

/** The most of each placeable kind core's untouched welcome scene holds; anything else on it means the GM has worked on it. */
const WELCOME_SCENE_PLACEABLES = Object.freeze({ tiles: 1, lights: 5 });

/** The flag `ensureDefaultScene` writes on the scene it creates. A scene made before the flag existed never carries it. */
export const DEFAULT_SCENE_FLAG = 'defaultScene';

/** The placeable collections of a scene; any of them holding a document means the GM has worked on the scene. */
export const PLACEABLE_KINDS = Object.freeze(['tokens', 'walls', 'drawings', 'notes', 'regions', 'tiles', 'lights', 'sounds']);

/**
 * @typedef {object} WorldSnapshot
 * @property {{ id: string, defaultScene: boolean, placeables: Partial<Record<string, number>> }[]} scenes
 *   per scene: its id, whether it carries `DEFAULT_SCENE_FLAG`, and how many documents it holds of each `PLACEABLE_KINDS` entry
 */

/**
 * True when the world's only scene is the flagged default scene, or core's welcome scene (by its id), and nothing has been
 * placed on it beyond what core puts on the welcome scene.
 * @param {WorldSnapshot} snapshot
 * @returns {boolean}
 */
export function isFreshDefaultWorld(snapshot) {
  const scenes = snapshot?.scenes;
  if (!Array.isArray(scenes) || scenes.length !== 1) return false;
  const [scene] = scenes;
  const welcome = scene?.id === WELCOME_SCENE_ID;
  if (scene?.defaultScene !== true && !welcome) return false;
  return PLACEABLE_KINDS.every((kind) => !(Number(scene.placeables?.[kind]) > (welcome ? WELCOME_SCENE_PLACEABLES[kind] ?? 0 : 0)));
}
