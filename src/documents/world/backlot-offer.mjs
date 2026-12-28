/**
 * src/documents/world/backlot-offer.mjs
 * The example Backlot scene's offer: once per world the active GM gets one whispered card with an Import button, and in a world
 * that is still the empty one the system made, an "Import and start here" button too. Nothing is created until the GM presses a
 * button and confirms in Foundry's own Adventure importer. "Start here" activates the Backlot afterwards and deletes the
 * untouched Earth: Surface scene the system made; it deletes only that flagged scene, only while the world is still fresh.
 */
import { SYSTEM_ID } from '../../constants.mjs';
import { exampleId } from '../../content/specs/examples/ids.mjs';
import { backlotOfferHtml } from '../../chat/backlot-offer-card.mjs';
import { BACKLOT_OFFERED_SETTING } from '../../settings/backlot-offered-setting.mjs';
import { readFlag } from '../../utils/flags.mjs';
import { localiseKey } from '../../utils/lang-text.mjs';
import { gmWhisper } from '../../utils/owner-recipients.mjs';
import { DEFAULT_SCENE_FLAG, PLACEABLE_KINDS, isFreshDefaultWorld } from '../../utils/world/fresh-world.mjs';

/** The compendium that holds the Adventure, and the Adventure's and the Backlot scene's ids (exampleId codes of the `backlot-tour` set). */
export const BACKLOT_PACK = `${SYSTEM_ID}.examples-backlot`;
export const BACKLOT_ADVENTURE_ID = exampleId('bt', 'v', 1);
export const BACKLOT_SCENE_ID = exampleId('bt', 's', 1);

/** The pending "start here" intent: the id of the flagged scene the press saw, or null. In memory only; it dies with the page. */
let startHereIntent = null;
let listening = false;

const countOf = (collection) => collection?.size ?? collection?.length ?? 0;
const sceneList = () => {
  const scenes = globalThis.game?.scenes;
  return Array.from(scenes?.contents ?? scenes ?? []);
};

/**
 * The world as `isFreshDefaultWorld` reads it.
 * @param {Set<string>} [except] scene ids left out (the scenes an import just added)
 * @returns {import('../../utils/world/fresh-world.mjs').WorldSnapshot}
 */
function worldSnapshot(except = new Set()) {
  return {
    scenes: sceneList().filter((scene) => !except.has(scene.id)).map((scene) => ({
      id: scene.id,
      defaultScene: readFlag(scene, DEFAULT_SCENE_FLAG) === true,
      placeables: Object.fromEntries(PLACEABLE_KINDS.map((kind) => [kind, countOf(scene[kind])]))
    }))
  };
}

/**
 * Post the offer card to the GMs once per world. The caller is the active GM's world setup.
 * @returns {Promise<boolean>} true when a card was posted
 */
export async function offerBacklotImport() {
  const game = globalThis.game;
  if (!game?.user?.isGM) return false;
  if (game.settings.get(SYSTEM_ID, BACKLOT_OFFERED_SETTING) === true) return false;
  if (!game.packs?.get?.(BACKLOT_PACK)) return false;
  await globalThis.ChatMessage.create({ whisper: gmWhisper(), content: backlotOfferHtml({ fresh: isFreshDefaultWorld(worldSnapshot()) }) });
  await game.settings.set(SYSTEM_ID, BACKLOT_OFFERED_SETTING, true);
  return true;
}

/**
 * Open Foundry's importer for the Backlot Adventure. With `startHere` and a world that is fresh right now, the flagged scene
 * is remembered so the import's completion can replace it; otherwise any earlier intent is dropped.
 * @param {{ startHere?: boolean }} [options]
 */
export async function openBacklotImporter({ startHere = false } = {}) {
  const adventure = await globalThis.game?.packs?.get?.(BACKLOT_PACK)?.getDocument?.(BACKLOT_ADVENTURE_ID);
  if (!adventure) {
    globalThis.ui?.notifications?.warn?.(localiseKey('COG.BacklotOffer.Missing'));
    return;
  }
  const snapshot = worldSnapshot();
  startHereIntent = startHere && isFreshDefaultWorld(snapshot) ? snapshot.scenes[0].id : null;
  if (!listening) {
    listening = true;
    Hooks.on('importAdventure', onImportAdventure);
  }
  adventure.sheet.render(true);
}

/**
 * Foundry's `importAdventure`: after the Backlot imports with an intent pending, activate it and delete the flagged scene, if
 * the world is still the fresh one it was when the button was pressed. An import of another Adventure changes nothing.
 */
export async function onImportAdventure(adventure) {
  if (adventure?.id !== BACKLOT_ADVENTURE_ID || !startHereIntent) return;
  const intended = startHereIntent;
  startHereIntent = null;
  const added = new Set(Array.from(adventure.scenes?.contents ?? adventure.scenes ?? []).map((scene) => scene.id));
  const snapshot = worldSnapshot(added);
  if (!isFreshDefaultWorld(snapshot) || snapshot.scenes[0].id !== intended) return;
  const backlot = sceneList().find((scene) => scene.id === BACKLOT_SCENE_ID);
  const stale = sceneList().find((scene) => scene.id === intended);
  if (!backlot || !stale) return;
  await backlot.activate();
  await stale.delete();
}
