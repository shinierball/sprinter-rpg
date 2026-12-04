/**
 * The Search window's Open row for a found cache that holds a box. A locked cache opens the Lock prompt first (the same pick,
 * bash, key and Open anyway as a door); an unlocked one opens its box. Registered here, not beside the open itself, because the
 * Lock prompt is an `apps/` class.
 */
import { obstaclesForPlayers } from '../data/rules/obstacle-rules.mjs';
import { registerSearchRow } from '../utils/obstacle/search-rows.mjs';
import { cacheLockHost } from '../utils/obstacle/lock-host.mjs';
import { CACHE_BEHAVIOR_TYPE } from '../data/rules/trap-rules.mjs';
import { cacheHasBox, isFoundCache, openCache } from '../documents/obstacle/cache-open.mjs';
import { openLockPrompt } from '../apps/lock-prompt.mjs';

/** Whether the Open row fits a Search window entry: a found, unopened cache with a box, for the GM or when players may use obstacles. */
function appliesToCache(target, ctx) {
  return target.kind === CACHE_BEHAVIOR_TYPE && target.doc?.system?.state?.opened !== true && cacheHasBox(target.doc) && isFoundCache(target.doc)
    && (ctx?.isGM === true || obstaclesForPlayers());
}

/** Press Open: the Lock prompt while it is locked, else the open itself. */
function runOpen(actor, target, ctx) {
  const host = cacheLockHost(target.doc);
  return host.isLocked() ? openLockPrompt({ token: ctx.token, host }) : openCache(actor, target.doc, { token: ctx.token });
}

/** Register the Open row. Called once from the init hook. */
export function registerCacheOpenRow() {
  registerSearchRow({ id: 'open', label: 'COG.Obstacle.Cache.OpenRow', appliesTo: appliesToCache, run: runOpen });
}
