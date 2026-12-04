/**
 * Opening a cache (a chest or vault placed from a loot box item). The crawler asks the GM through the relay
 * `obstacleOpenCache`; the GM client re-checks every fact (the requester owns the crawler, the cache has a box, the party has
 * found it, it is not locked, the crawler's token is within reach, nobody has emptied it) unless the opener confirmed a
 * Rule Break, then hands the cache's one box to the held-box open path (`openBoxViews`) with nothing to spend. Choice rows
 * work as they do for a held box: the GM answers `needs-choices`, the opener's client shows the picker and asks again. A
 * cache is not a loot box, so there is no safe-room gate. A trap linked to the cache springs on the opener when the open
 * was not unlocked with a pick or a key.
 */
import { langText } from '../../utils/lang-text.mjs';
import { firstScalar } from '../../utils/first-scalar.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { registerRelayAction, requestRelay, isNoGmReason } from '../../utils/gm-relay.mjs';
import { runKeyed } from '../../utils/keyed-queue.mjs';
import { confirmRuleBreak } from '../../utils/rule-break.mjs';
import { cacheLockHost, wasPickedOpen } from '../../utils/obstacle/lock-host.mjs';
import { CACHE_BEHAVIOR_TYPE } from '../../data/rules/trap-rules.mjs';
import { hasConcealmentTag, SEARCH_REACH_FEET } from '../../data/rules/detect-rules.mjs';
import { sanitizeLootBox } from '../../data/loot-box-rows.mjs';
import { lootBoxQueueKey } from '../actor/loot-box-entries.mjs';
import { userOwnsActor } from '../actor/personal-space-links.mjs';
import { openBoxViews, askWithPicks, sanitizeLootBoxChoices, showLootBoxReveals } from '../actor/loot-box-open.mjs';
import { isHiddenBehavior, tokenOf } from './obstacle-detect.mjs';
import { confirmReach } from './door-locks.mjs';
import { springArmedTrapByUuid } from './trap-spring.mjs';

const text = langText({
  'COG.Obstacle.Cache.AlreadyTitle': 'Already opened',
  'COG.Obstacle.Cache.AlreadyConfirm': 'Already emptied by {name}. Open again anyway?',
  'COG.Obstacle.Cache.AlreadyEmptiedBy': 'someone',
  'COG.Obstacle.Cache.Refused': 'The GM could not open it.',
  'COG.Obstacle.Cache.NoBox': 'There is nothing in it to open.',
  'COG.Obstacle.Cache.Refusal.not-found': 'Nobody has found it yet.',
  'COG.Obstacle.Cache.Refusal.locked': 'It is locked.',
  'COG.Obstacle.Cache.Refusal.out-of-reach': 'It is out of reach.',
  'COG.Obstacle.Cache.Refusal.already-opened': 'It has already been opened.'
});

/** The GM relay action of an open. */
const OBSTACLE_OPEN_CACHE_RELAY = 'obstacleOpenCache';

const idOf = (v) => String(firstScalar(v, '') ?? '');
const resolveDoc = (uuid) => {
  if (!uuid || typeof uuid !== 'string') return null;
  try { return globalThis.fromUuidSync?.(uuid) ?? null; } catch { return null; }
};
const notify = (level, message) => globalThis.ui?.notifications?.[level]?.(message);

/** The cache behavior a uuid names; null when it is not one. */
function cacheOf(uuid) {
  const doc = resolveDoc(uuid);
  return doc?.type === CACHE_BEHAVIOR_TYPE ? doc : null;
}

/** Whether the party has found a cache: it is not concealed, or somebody found it, or its Region is shown to everyone. */
export const isFoundCache = (behavior) => !hasConcealmentTag(behavior?.system?.tags) || !isHiddenBehavior(behavior);

/** Whether a cache holds a box the GM placed from a loot box item (a hidden spot has none and cannot be opened). */
export const cacheHasBox = (behavior) => behavior?.system?.hasBox === true;

/**
 * The one box view a cache opens as: the same shape as a held box (`boxViews`), keyed by the behavior's id.
 * @param {object} behavior
 */
function boxViewOfCache(behavior) {
  const box = sanitizeLootBox(behavior.system?.box);
  const name = behavior.system?.name || behavior.parent?.name || '';
  return { id: behavior.id, name, img: behavior.system?.img ?? '', tier: box.tier, quantity: 1, box };
}

// ---------------------------------------------------------------------------------------------------------------
// The GM side
// ---------------------------------------------------------------------------------------------------------------

/**
 * Why a request may not open the cache, or '' when it may. A Rule Break skips every reason but the box.
 * @returns {'no-box'|'not-found'|'locked'|'out-of-reach'|'already-opened'|''}
 */
function refusalFor(behavior, actor, token, { ruleBreak = false } = {}) {
  if (!cacheHasBox(behavior)) return 'no-box';
  if (ruleBreak) return '';
  if (!isFoundCache(behavior)) return 'not-found';
  if (cacheLockHost(behavior).isLocked()) return 'locked';
  if (!(token && cacheLockHost(behavior).distanceFrom(token) <= SEARCH_REACH_FEET)) return 'out-of-reach';
  if (behavior.system?.state?.opened === true) return 'already-opened';
  return '';
}

/**
 * GM side: open a cache for a crawler. Re-checks the facts, opens its box, marks it opened and springs its linked trap.
 * @param {object} actor the opener
 * @param {object} behavior the cache RegionBehavior
 * @param {{ tokenUuid?: string, ruleBreak?: boolean, choices?: Record<string, string> }} request
 * @param {User|null} [user] the requesting user
 * @param {object} [opts] the table sources, rng, floor and time a test passes to `openBoxViews`
 * @returns {Promise<object>} the open result (`reveals`, `gold`, ...), or `{ error, reveals: [] }`
 */
async function performCacheOpen(actor, behavior, request = {}, user = null, opts = {}) {
  const token = tokenOf(idOf(request.tokenUuid), actor);
  const why = refusalFor(behavior, actor, token, { ruleBreak: request.ruleBreak === true });
  if (why) return { error: why, reveals: [], ruleBreak: request.ruleBreak === true };
  return runKeyed(`cache:${behavior.uuid}`, () => runKeyed(lootBoxQueueKey(actor), async () => {
    // A request that queued behind another one re-reads the state the first one wrote
    const again = refusalFor(behavior, actor, token, { ruleBreak: request.ruleBreak === true });
    if (again) return { error: again, reveals: [], ruleBreak: request.ruleBreak === true };
    const result = await openBoxViews(actor, [boxViewOfCache(behavior)], { ruleBreak: request.ruleBreak === true, choices: request.choices }, user, { ...opts, spend: false });
    if (result.error) return result;
    await behavior.update({ 'system.state.opened': true, 'system.state.openedBy': actor.name ?? '' });
    const trapUuid = behavior.system?.trapUuid;
    if (trapUuid && token?.uuid && !wasPickedOpen(behavior)) await springArmedTrapByUuid(trapUuid, [token.uuid]);
    return result;
  }));
}

registerRelayAction(OBSTACLE_OPEN_CACHE_RELAY, {
  authorize(payload, requester) {
    const actor = resolveActorByUuid(idOf(payload?.actorUuid));
    return Boolean(actor) && Boolean(cacheOf(idOf(payload?.behaviorUuid))) && userOwnsActor(actor, requester);
  },
  async apply(payload, requester) {
    const actor = resolveActorByUuid(idOf(payload?.actorUuid));
    const behavior = cacheOf(idOf(payload?.behaviorUuid));
    if (!actor || !behavior) return { error: 'no-cache', reveals: [], ruleBreak: false };
    return performCacheOpen(actor, behavior, {
      tokenUuid: idOf(payload?.tokenUuid),
      ruleBreak: payload?.ruleBreak === true,
      choices: sanitizeLootBoxChoices(payload?.choices)
    }, requester);
  }
});

// ---------------------------------------------------------------------------------------------------------------
// The opener's client
// ---------------------------------------------------------------------------------------------------------------

/**
 * Open a cache: the Rule Break confirms (out of reach, already emptied), the relay to the GM, the picker when a row asks for a
 * pick, then the show. A locked cache is for the Lock prompt (the Search row opens it first); asking anyway sends the open,
 * and the GM refuses it unless the opener confirmed a Rule Break.
 * @param {object} actor the opener
 * @param {object} behavior the cache RegionBehavior
 * @param {{ token?: object|null, interactive?: boolean, ruleBreak?: boolean, show?: boolean, choices?: Record<string, string>|null }} [options]
 * @returns {Promise<object>} the GM's result, or `{ error }`
 */
export async function openCache(actor, behavior, { token = null, interactive = true, ruleBreak = false, show = true, choices = null } = {}) {
  if (!actor || !behavior) return { error: 'no-cache' };
  if (!cacheHasBox(behavior)) {
    notify('info', text('COG.Obstacle.Cache.NoBox'));
    return { error: 'no-box' };
  }
  const host = cacheLockHost(behavior);
  let broke = ruleBreak === true;
  if (!broke && token) {
    const reach = await confirmReach(actor, token, host, { interactive });
    if (!reach.ok) return { error: 'cancelled' };
    broke = reach.ruleBreak;
  }
  if (behavior.system?.state?.opened === true && ruleBreak !== true) {
    const by = behavior.system.state.openedBy || text('COG.Obstacle.Cache.AlreadyEmptiedBy');
    const verdict = await confirmRuleBreak({
      title: text('COG.Obstacle.Cache.AlreadyTitle'),
      message: text('COG.Obstacle.Cache.AlreadyConfirm', { name: by }),
      options: { interactive }
    });
    if (!verdict.confirmed) return { error: 'cancelled', refusal: verdict.refusal };
    broke = true;
  }
  const answers = sanitizeLootBoxChoices(choices);
  const payload = { actorUuid: actor.uuid, behaviorUuid: behavior.uuid, tokenUuid: token?.uuid ?? '', ruleBreak: broke, choices: answers };
  const ask = async (body) => {
    const reply = await requestRelay(OBSTACLE_OPEN_CACHE_RELAY, body);
    if (reply?.ok) return { result: reply.result ?? {} };
    if (!isNoGmReason(reply?.reason)) notify('warn', text('COG.Obstacle.Cache.Refused'));
    return { failed: { error: reply?.reason ?? 'error' } };
  };
  const sent = await askWithPicks(actor, ask, payload, { answers, interactive });
  if (sent.failed) return sent.failed;
  const { result } = sent;
  if (result.error) {
    const key = `COG.Obstacle.Cache.Refusal.${result.error}`;
    if (text(key) !== key) notify('warn', text(key));
  } else if (show) await showLootBoxReveals(result);
  return result;
}
