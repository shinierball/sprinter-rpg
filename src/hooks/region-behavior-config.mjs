/**
 * The Lock fieldset the system adds to a cache's Region Behavior config (the `wall-config.mjs` pattern): the same fields a
 * door's lock has, plus a Locked checkbox, written through the cache's lock host. A cache holds the prize rows of its box item,
 * which the config cannot render, so the rows are edited on the item and copied again with "Refresh from item".
 *
 * Core's own form lists the same lock fields as named inputs, filled when the window opened: Save would write those old values
 * over what the fieldset stored, so they are taken out.
 *
 * No input has a `name` (GEMINI 5): a change writes straight away with `render: false`. Only a user who can edit the behavior
 * sees it, and it is added once per render.
 */
import { cacheLockHost } from '../utils/obstacle/lock-host.mjs';
import { CACHE_BEHAVIOR_TYPE } from '../data/rules/trap-rules.mjs';
import { buildLockFieldset, rootOf, canEdit } from './wall-config.mjs';

const CACHE_LOCK_ATTR = 'data-cog-cache-lock';

/** Core's inputs for the fields the Lock fieldset edits. */
const CORE_LOCK_INPUTS = '[name="system.locked"], [name^="system.lock."]';

/**
 * Add the Lock fieldset to a rendered cache behavior config, once.
 * @param {object} app the RegionBehaviorConfig application (`app.document` is the RegionBehavior)
 * @param {HTMLElement} element the rendered application element
 * @returns {HTMLElement|null} the fieldset, or null when nothing was added
 */
function injectCacheLockFieldset(app, element) {
  const root = rootOf(element);
  const behavior = app?.document;
  if (!root || behavior?.type !== CACHE_BEHAVIOR_TYPE || !canEdit(app, behavior)) return null;
  if (root.querySelector(`[${CACHE_LOCK_ATTR}]`)) return null;
  const doc = root.ownerDocument ?? globalThis.document;
  if (!doc) return null;
  const fieldset = buildLockFieldset(doc, cacheLockHost(behavior));
  fieldset.setAttribute(CACHE_LOCK_ATTR, '');
  for (const input of [...root.querySelectorAll(CORE_LOCK_INPUTS)]) (input.closest('.form-group') ?? input).remove();
  (root.querySelector('form') ?? root).append(fieldset);
  return fieldset;
}

/** Register the Region Behavior config hook. Called once from the init hook. */
export function registerRegionBehaviorConfigHooks() {
  globalThis.Hooks?.on?.('renderRegionBehaviorConfig', (app, element) => injectCacheLockFieldset(app, element));
}
