/**
 * A chat card's apply buttons act on the user's targets at the press, so a player's are shown or hidden again whenever who
 * that is may have changed: targets, selection, the viewed scene, or tokens and areas moving.
 */
import { renderedCards } from '../chat/rendered-cards.mjs';
import { refreshApplyButtons } from '../chat/render/apply-button-targets.mjs';

const TARGET_HOOKS = Object.freeze(['targetToken', 'controlToken', 'canvasReady', 'createToken', 'updateToken', 'deleteToken', 'createRegion', 'updateRegion', 'deleteRegion']);

let pending = false;

/** Once per burst: a click on a token fires several of these. */
function refreshSoon() {
  if (pending || globalThis.game?.user?.isGM) return;
  pending = true;
  setTimeout(() => {
    pending = false;
    for (const card of renderedCards()) {
      const message = globalThis.game?.messages?.get?.(card.dataset.messageId);
      if (message) refreshApplyButtons(card, message);
    }
  }, 0);
}

/** Register the hooks. Called once from the entry point. */
export function registerApplyButtonHooks() {
  for (const hook of TARGET_HOOKS) Hooks.on(hook, refreshSoon);
}
