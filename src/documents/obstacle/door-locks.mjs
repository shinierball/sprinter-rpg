/**
 * Locks on doors (core book pp. 59, 195). A crawler facing a locked door may pick it (Lockpicking, p. 195), bash it (a
 * Strength Stat Check at `10 + Floor`, p. 59), use a key, or open it anyway as a Rule Break (Directive 2). Pick and bash are
 * rolled as obstacle checks: the active GM's client settles the card, recomputing the Difficulty from the wall and checking
 * the roller is in reach, so nothing a player's client says unlocks a door. A key and Open anyway are narrow relays that
 * re-check their own facts on the GM. Anything that hurts (the debuffs a failed bash lands) is a GM button that reads the
 * card's degree when pressed (D13).
 */
import { langText } from '../../utils/lang-text.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { firstScalar } from '../../utils/first-scalar.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { registerRelayAction, requestRelay } from '../../utils/gm-relay.mjs';
import { getCurrentFloor } from '../../utils/floor/current-floor.mjs';
import { confirmRuleBreak, withRuleBreak } from '../../utils/rule-break.mjs';
import { difficultyFor } from '../../utils/roll/check-difficulty.mjs';
import { effectiveCheck, applyShifts } from '../../utils/roll/check-assists.mjs';
import { readObstacleResult } from '../../utils/obstacle/obstacle-result.mjs';
import { wallLockHost, cacheLockHost, isLockedDoor } from '../../utils/obstacle/lock-host.mjs';
import { CACHE_BEHAVIOR_TYPE } from '../../data/rules/trap-rules.mjs';
import { LOCK_TAGS } from '../../data/tag-vocabulary.mjs';
import { registerObstacleCheckKind } from '../../data/rules/obstacle-rules.mjs';
import { SEARCH_REACH_FEET } from '../../data/rules/detect-rules.mjs';
import {
  LOCKPICKING_QUERY, LOCKPICKING_IDENTIFIER, LOCKPICK_SILENT_RANK, LOCKPICK_REKEY_RANK, lockTierOf, lockDifficultySpec, bashDifficultySpec, lockpickSeconds, needsLockpicks
} from '../../data/rules/lock-rules.mjs';
import { COG_ROLL_OUTCOMES, COG_OUTCOME_CONFIG, degreeRank, evaluateRollOutcome } from '../session/roll-outcomes.mjs';
import { getItemAllTags } from '../active-tags.mjs';
import { skillByQuery } from '../actor/skill-by-query.mjs';
import { applyCondition } from '../actor/actor-conditions.mjs';
import { advanceDungeonTime } from '../actor/actor-environment.mjs';
import { tokenOf } from './obstacle-detect.mjs';
import { cardDegree, retireButtons, springArmedTrapByUuid } from './trap-spring.mjs';
import { SECONDS_PER_MINUTE } from '../../utils/time/day-clock.mjs';
import { gmWhisper } from '../../utils/owner-recipients.mjs';

const text = langText({
  'COG.Obstacle.Lock.Opens': 'The lock gives.',
  'COG.Obstacle.Lock.Holds': 'The lock holds.',
  'COG.Obstacle.Lock.Breaks': 'The lock breaks and the door swings open.',
  'COG.Obstacle.Lock.Takes': 'Takes {minutes} minute(s).',
  'COG.Obstacle.Lock.NotLocked': 'That door is not locked.',
  'COG.Obstacle.Lock.TooFar': '{name} is too far from the door.',
  'COG.Obstacle.Lock.PickedNote': '{name} picked the lock.',
  'COG.Obstacle.Lock.PickNoise': 'The picking is audible to anyone nearby.',
  'COG.Obstacle.Lock.BashNote': '{name} bashed the door.',
  'COG.Obstacle.Lock.BashNoise': 'The bashing is loud: anyone nearby hears it.',
  'COG.Obstacle.Lock.OutOfReach': '{name} was out of reach: a Rule Break.',
  'COG.Obstacle.Lock.Rekeyed': 'The lock was altered: its key no longer works.',
  'COG.Obstacle.Lock.Time': 'Advance time {minutes} min',
  'COG.Obstacle.Lock.TimeDone': 'The clock ran on {minutes} minute(s).',
  'COG.Obstacle.Lock.Land': 'Land {debuffs} on {name}',
  'COG.Obstacle.Lock.Landed': '{name}: {degree}, {debuffs} landed.',
  'COG.Obstacle.Lock.NothingLands': '{name}: {degree}, nothing lands.',
  'COG.Obstacle.Lock.KeyUsed': '{name} unlocked the door with a key.',
  'COG.Obstacle.Lock.NoKey': '{name} holds no key for this lock.',
  'COG.Obstacle.Lock.OpenedAnyway': '{name} opened the locked door as a Rule Break.',
  'COG.Obstacle.Lock.AskGm': '{name} opens the locked door as a Rule Break. Allow?',
  'COG.Obstacle.Lock.AskTitle': 'Open the lock anyway',
  'COG.Obstacle.Lock.Refused': 'The GM did not allow it. The door stays locked.',
  'COG.Obstacle.Lock.ReachConfirm': '{name} is {feet} ft from the door. Try anyway?',
  'COG.Obstacle.Lock.ReachTitle': 'Out of reach',
  'COG.Obstacle.Lock.NoActor': 'No skill rolls the pick: this crawler has no Lockpicking and no stand-in.',
  'COG.Obstacle.Lock.RelayFailed': 'The GM could not be reached.',
  'COG.Obstacle.Lock.AnywayTitle': 'Open anyway',
  'COG.Obstacle.Lock.AnywayConfirm': 'Open the locked door anyway as a Rule Break? The GM is asked first.',
  'COG.Obstacle.Lock.ReachConfirmCache': '{name} is {feet} ft away. Try anyway?',
  'COG.Obstacle.Lock.NotLockedCache': 'That is not locked.',
  'COG.Obstacle.Lock.TooFarCache': '{name} is too far from it.',
  'COG.Obstacle.Lock.BreaksCache': 'The lock breaks.',
  'COG.Obstacle.Lock.KeyUsedCache': '{name} unlocked it with a key.',
  'COG.Obstacle.Lock.OpenedAnywayCache': '{name} opened the lock as a Rule Break.',
  'COG.Obstacle.Lock.AskGmCache': '{name} opens the lock as a Rule Break. Allow?'
});

const PICK_KIND = 'pick';
const BASH_KIND = 'bash';
const KEY_RELAY = 'obstacleUseKey';
const OPEN_ANYWAY_RELAY = 'obstacleOpenAnyway';
const STRENGTH = 'str';

const degreeLabel = (outcome) => COG_OUTCOME_CONFIG[outcome]?.label ?? outcome;
const isSuccess = (outcome) => degreeRank(outcome) >= degreeRank(COG_ROLL_OUTCOMES.SUCCESS);
const isMajorFail = (outcome) => { const r = degreeRank(outcome); return r >= 0 && r <= degreeRank(COG_ROLL_OUTCOMES.MAJOR_FAILURE); };
const rankIn = (actor, identifier) => Math.max(0, Number(actor?.getSkillRank?.(identifier)) || 0);

/** The lock host of the door wall or the cache a uuid names; null when it names neither. */
function lockHostOf(uuid) {
  if (!uuid || typeof uuid !== 'string') return null;
  let doc;
  try { doc = globalThis.fromUuidSync?.(uuid) ?? null; } catch { doc = null; }
  if (doc?.type === CACHE_BEHAVIOR_TYPE) return cacheLockHost(doc);
  return doc && Number(doc.door) > 0 ? wallLockHost(doc) : null;
}

/** A line about the lock's holder in the cache's own words when the host is a cache, else the door's. */
const lockText = (host, key, data) => text(host?.kind === 'cache' ? `${key}Cache` : key, data);

// ---------------------------------------------------------------------------------------------------------------
// What an actor has and how far it is
// ---------------------------------------------------------------------------------------------------------------

/** Whether the actor holds proper lockpicking tools: an item with the tag `item.lockpicks` (a tag, never a name). */
function actorHasLockpicks(actor) {
  return Array.from(actor?.items ?? []).some((item) => getItemAllTags(item).has(LOCK_TAGS.lockpicks));
}

/** Whether the actor holds a key for a lock: an item tagged `item.key` whose identifier equals the lock's key id. */
function actorHasKey(actor, keyId) {
  const id = String(keyId ?? '').trim();
  return Boolean(id) && Array.from(actor?.items ?? []).some((item) => getItemAllTags(item).has(LOCK_TAGS.key) && String(item.system?.identifier ?? '').trim() === id);
}

/** The token of an actor that a uuid names, when it is the actor's own. */
const ownToken = (tokenUuid, actor) => tokenOf(tokenUuid, actor);

/**
 * Everything the Lock prompt shows and the rolls use, worked out once: the lock, its tier, both Difficulties, the pick's time,
 * whether tools are missing, whether the actor has a key and how far the token is from the door.
 * @param {object} actor
 * @param {object|null} token the actor's TokenDocument
 * @param {ReturnType<typeof wallLockHost>} host
 */
export function lockOptions(actor, token, host) {
  const lock = host.read();
  const tier = lockTierOf(lock);
  const floor = getCurrentFloor();
  const rank = rankIn(actor, LOCKPICKING_IDENTIFIER);
  const feet = token ? host.distanceFrom(token) : Infinity;
  return {
    lock, tier, floor, rank,
    pick: difficultyFor(lockDifficultySpec(lock, tier, { floor }), { floor }),
    bash: difficultyFor(bashDifficultySpec(tier, { floor }), { floor }),
    pickSeconds: lockpickSeconds(floor, rank),
    noLockpicks: needsLockpicks(tier, actorHasLockpicks(actor)),
    canAlter: rank >= LOCKPICK_REKEY_RANK && Boolean(lock.keyId),
    hasKey: actorHasKey(actor, lock.keyId),
    feet,
    outOfReach: !(feet <= SEARCH_REACH_FEET)
  };
}

/**
 * Whether the token is within reach of the door; out of it, ask the Rule Break confirm (Directive 2). Resolves with
 * `{ ok, ruleBreak }`: `ok` false only when the player declined.
 */
export async function confirmReach(actor, token, host, { interactive } = {}) {
  const feet = token ? host.distanceFrom(token) : Infinity;
  if (feet <= SEARCH_REACH_FEET) return { ok: true, ruleBreak: false };
  const shown = Number.isFinite(feet) ? Math.round(feet) : 0;
  const verdict = await confirmRuleBreak({
    title: text('COG.Obstacle.Lock.ReachTitle'),
    message: lockText(host, 'COG.Obstacle.Lock.ReachConfirm', { name: actor.name ?? '', feet: shown }),
    options: { interactive }
  });
  return { ok: verdict.confirmed, ruleBreak: verdict.ruleBreak };
}

// ---------------------------------------------------------------------------------------------------------------
// Rolling
// ---------------------------------------------------------------------------------------------------------------

/**
 * Roll a pick of a lock: Lockpicking against the lock's Difficulty (p. 195), with Disadvantage "No lockpicks" unless the lock
 * is crude or the actor holds tools (Rank 15 lifts it, by the skill's own row). Rank 10 may ask to alter the lock.
 * @param {object} actor
 * @param {ReturnType<typeof wallLockHost>} host
 * @param {{ alter?: boolean, ruleBreak?: boolean, tokenUuid?: string }} [options]
 * @returns {Promise<object|null>} the card
 */
async function rollPickLock(actor, host, { alter = false, ruleBreak = false, tokenUuid = '' } = {}) {
  const skill = skillByQuery(actor, LOCKPICKING_QUERY);
  if (!skill) return null;
  const { lock, tier, floor, noLockpicks } = lockOptions(actor, null, host);
  return actor.rollSkill(skill, {
    obstacle: { kind: PICK_KIND, targetUuid: host.uuid, tokenUuid, victimUuid: actor.uuid, alter: alter === true, ruleBreak: ruleBreak === true },
    difficulty: lockDifficultySpec(lock, tier, { floor }),
    ...(noLockpicks ? { situations: [LOCK_TAGS.noLockpicks] } : {})
  });
}

/**
 * Roll a bash of a lock: a Strength Stat Check at `10 + Floor` (p. 59) plus the tier's bash shift.
 * @param {object} actor
 * @param {ReturnType<typeof wallLockHost>} host
 * @param {{ ruleBreak?: boolean, tokenUuid?: string }} [options]
 * @returns {Promise<object|null>} the card
 */
async function rollBash(actor, host, { ruleBreak = false, tokenUuid = '' } = {}) {
  const tier = lockTierOf(host.read());
  return actor.rollStat(STRENGTH, {
    obstacle: { kind: BASH_KIND, targetUuid: host.uuid, tokenUuid, victimUuid: actor.uuid, alter: false, ruleBreak: ruleBreak === true },
    difficulty: bashDifficultySpec(tier, { floor: getCurrentFloor() })
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Settling a pick or a bash (the active GM's client)
// ---------------------------------------------------------------------------------------------------------------

/**
 * What both settles check on the GM: the door is still locked, the roller owns the token and it is in reach (or the
 * reference says Rule Break). Returns the facts, or `{ stop }` with the lines to show instead.
 */
function checkFacts(message, record, ref) {
  const host = lockHostOf(ref.targetUuid);
  const roller = resolveActorByUuid(record.rollerUuid);
  const token = roller ? ownToken(ref.tokenUuid, roller) : null;
  if (!host || !roller || !token) return { stop: null };
  // A card that already carries its result was settled by the write that unlocked the door: a later update leaves it be
  if (!host.isLocked() && readObstacleResult(message)) return { stop: null };
  if (!host.isLocked()) return { stop: { result: { lines: [{ text: lockText(host, 'COG.Obstacle.Lock.NotLocked'), tone: 'neutral' }] } } };
  if (ref.ruleBreak !== true && !(host.distanceFrom(token) <= SEARCH_REACH_FEET)) {
    return { stop: { result: { lines: [{ text: lockText(host, 'COG.Obstacle.Lock.TooFar', { name: roller.name }), tone: 'bad' }] } } };
  }
  return { host, roller, token };
}

/** The degree the card reaches against the Difficulty the GM works out from the door (shifts and assists applied). */
function reachedAgainst(record, spec, floor) {
  const effective = effectiveCheck(record);
  const difficulty = difficultyFor(spec, { floor });
  if (!effective || !difficulty) return null;
  return applyShifts(evaluateRollOutcome({ total: effective.total, d20Result: record.d20, naturals: record.naturals, targetDC: difficulty.value }), record.shifts ?? []);
}

/** The trapped door's linked trap springs on the actor's token when the door is forced or opened unpicked (D5, D7). */
async function springLinkedTrap(lock, token) {
  if (lock.trapUuid && token?.uuid) await springArmedTrapByUuid(lock.trapUuid, [token.uuid]);
}

async function settlePick(message, { record, ref }) {
  if (record.skillIdentifier !== LOCKPICKING_IDENTIFIER) return null;
  const facts = checkFacts(message, record, ref);
  if (!facts.host) return facts.stop;
  const { host, roller } = facts;
  const lock = host.read();
  const tier = lockTierOf(lock);
  const floor = Number(record.floor) || getCurrentFloor();
  const rank = rankIn(roller, LOCKPICKING_IDENTIFIER);
  const reached = reachedAgainst(record, lockDifficultySpec(lock, tier, { floor }), floor);
  if (!reached) return null;
  const minutes = Math.max(1, Math.round(lockpickSeconds(floor, rank) / SECONDS_PER_MINUTE));
  const notes = [];
  const lines = [];
  if (isSuccess(reached)) {
    const rekey = ref.alter === true && rank >= LOCKPICK_REKEY_RANK && Boolean(lock.keyId);
    await host.unlock('picked', { by: roller.name, ...(rekey ? { lock: { keyId: '' } } : {}) });
    lines.push({ text: text('COG.Obstacle.Lock.Opens'), tone: 'good' });
    notes.push(text('COG.Obstacle.Lock.PickedNote', { name: roller.name }));
    if (rank < LOCKPICK_SILENT_RANK) notes.push(text('COG.Obstacle.Lock.PickNoise'));
    if (rekey) notes.push(text('COG.Obstacle.Lock.Rekeyed'));
  } else {
    lines.push({ text: text('COG.Obstacle.Lock.Holds'), tone: 'bad' });
  }
  lines.push({ text: text('COG.Obstacle.Lock.Takes', { minutes }), tone: 'neutral' });
  if (ref.ruleBreak) notes.push(text('COG.Obstacle.Lock.OutOfReach', { name: roller.name }));
  return {
    result: { lines },
    gmCopy: {
      targets: [], notes,
      buttons: [{ kind: PICK_KIND, button: 'time', label: text('COG.Obstacle.Lock.Time', { minutes }), data: { minutes: String(minutes), actorUuid: roller.uuid } }]
    }
  };
}

async function settleBash(message, { record, ref }) {
  if (record.stat !== STRENGTH) return null;
  const facts = checkFacts(message, record, ref);
  if (!facts.host) return facts.stop;
  const { host, roller, token } = facts;
  const lock = host.read();
  const tier = lockTierOf(lock);
  const floor = Number(record.floor) || getCurrentFloor();
  const reached = reachedAgainst(record, bashDifficultySpec(tier, { floor }), floor);
  if (!reached) return null;
  const notes = [];
  const lines = [];
  const buttons = [];
  if (isSuccess(reached)) {
    await host.unlock('broken', { by: roller.name });
    lines.push({ text: lockText(host, 'COG.Obstacle.Lock.Breaks'), tone: 'good' });
    notes.push(text('COG.Obstacle.Lock.BashNote', { name: roller.name }), text('COG.Obstacle.Lock.BashNoise'));
    await springLinkedTrap(lock, token);
  } else {
    lines.push({ text: text('COG.Obstacle.Lock.Holds'), tone: 'bad' });
    if (isMajorFail(reached) && lock.bashFailDebuffs.length) {
      buttons.push({
        kind: BASH_KIND, button: 'land',
        label: text('COG.Obstacle.Lock.Land', { debuffs: lock.bashFailDebuffs.join(', '), name: roller.name }),
        data: { hostUuid: host.uuid, victimUuid: roller.uuid, cardId: message.id }
      });
    }
  }
  if (ref.ruleBreak) notes.push(text('COG.Obstacle.Lock.OutOfReach', { name: roller.name }));
  return { result: { lines }, gmCopy: { targets: [], notes, buttons } };
}

const pickButtons = {
  /** The GM runs the clock on by one pick's minutes. */
  async time(message, data) {
    const minutes = Math.max(0, Math.trunc(Number(data.minutes)) || 0);
    if (minutes) await advanceDungeonTime(minutes * SECONDS_PER_MINUTE, { actorUuid: data.actorUuid });
    await retireButtons(message, (b) => b.button !== 'time', text('COG.Obstacle.Lock.TimeDone', { minutes }));
    return minutes;
  }
};

const bashButtons = {
  /** Land the lock's own fail debuffs on the basher when the card's degree is a Major Fail or worse now. */
  async land(message, data) {
    const host = lockHostOf(data.hostUuid);
    const victim = resolveActorByUuid(data.victimUuid);
    if (!host || !victim) return null;
    const outcome = cardDegree(data.cardId);
    const debuffs = host.read().bashFailDebuffs;
    const lands = outcome !== null && isMajorFail(outcome) && debuffs.length > 0;
    if (lands) for (const id of debuffs) await applyCondition(victim, id);
    const line = text(lands ? 'COG.Obstacle.Lock.Landed' : 'COG.Obstacle.Lock.NothingLands', { name: victim.name, degree: degreeLabel(outcome ?? ''), debuffs: debuffs.join(', ') });
    await retireButtons(message, (b) => b.button !== 'land', line);
    return lands;
  }
};

/** Register the `pick` and `bash` check kinds. Called from `init`. */
export function registerLockCheckKinds() {
  registerObstacleCheckKind({ id: PICK_KIND, settle: settlePick, queueKey: (ref) => `lock:${ref.targetUuid}`, buttons: pickButtons });
  registerObstacleCheckKind({ id: BASH_KIND, settle: settleBash, queueKey: (ref) => `lock:${ref.targetUuid}`, buttons: bashButtons });
}

// ---------------------------------------------------------------------------------------------------------------
// A key and Open anyway: narrow relays that re-check on the GM
// ---------------------------------------------------------------------------------------------------------------

const idOf = (v) => String(firstScalar(v, '') ?? '');
const ownsActor = (actor, requester) => Boolean(actor) && (requester?.isGM === true || actor.testUserPermission?.(requester, 'OWNER') === true);

/** The facts a relay re-checks: the actor, the locked door, and that the actor's token is in reach (or the Rule Break was confirmed). */
function relayFacts(payload, requester) {
  const actor = resolveActorByUuid(idOf(payload?.actorUuid));
  const host = lockHostOf(idOf(payload?.hostUuid));
  if (!ownsActor(actor, requester) || !host || !host.isLocked()) return null;
  const token = ownToken(idOf(payload?.tokenUuid), actor);
  if (payload?.ruleBreak !== true && !(token && host.distanceFrom(token) <= SEARCH_REACH_FEET)) return null;
  return { actor, host, token };
}

const say = (content, ruleBreak) => globalThis.ChatMessage?.create?.(ruleBreak ? withRuleBreak({ content, whisper: gmWhisper() }) : { content, whisper: gmWhisper() });

registerRelayAction(KEY_RELAY, {
  authorize(payload, requester) {
    const facts = relayFacts(payload, requester);
    return Boolean(facts) && actorHasKey(facts.actor, facts.host.read().keyId);
  },
  async apply(payload, requester) {
    const facts = relayFacts(payload, requester);
    if (!facts || !actorHasKey(facts.actor, facts.host.read().keyId)) return false;
    await facts.host.unlock('picked', { by: facts.actor.name });
    await say(`<p>${escapeAttr(lockText(facts.host, 'COG.Obstacle.Lock.KeyUsed', { name: facts.actor.name }))}</p>`, payload?.ruleBreak === true);
    return true;
  }
});

/** Ask the GM at their own client whether a player may open a locked door anyway; a GM requester needs no asking. */
async function gmAllows(actor, requester, host) {
  if (requester?.isGM === true) return true;
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  if (typeof DialogV2?.confirm !== 'function') return false;
  try {
    return Boolean(await DialogV2.confirm({
      window: { title: text('COG.Obstacle.Lock.AskTitle') },
      content: `<p>${escapeAttr(lockText(host, 'COG.Obstacle.Lock.AskGm', { name: actor.name ?? '' }))}</p>`,
      rejectClose: false
    }));
  } catch { return false; }
}

registerRelayAction(OPEN_ANYWAY_RELAY, {
  authorize(payload, requester) {
    const actor = resolveActorByUuid(idOf(payload?.actorUuid));
    const host = lockHostOf(idOf(payload?.hostUuid));
    return ownsActor(actor, requester) && Boolean(host?.isLocked());
  },
  async apply(payload, requester) {
    const actor = resolveActorByUuid(idOf(payload?.actorUuid));
    const host = lockHostOf(idOf(payload?.hostUuid));
    if (!ownsActor(actor, requester) || !host?.isLocked() || !(await gmAllows(actor, requester, host))) return false;
    await host.unlock('picked', { open: true, by: actor.name });
    await say(`<p>${escapeAttr(lockText(host, 'COG.Obstacle.Lock.OpenedAnyway', { name: actor.name }))}</p>`, true);
    await springLinkedTrap(host.read(), ownToken(idOf(payload?.tokenUuid), actor));
    return true;
  }
});

/**
 * Unlock with a key the actor holds (no check). The GM re-checks the key, the reach and the lock.
 * @returns {Promise<boolean>}
 */
async function useKey(actor, host, { tokenUuid = '', ruleBreak = false } = {}) {
  const reply = await requestRelay(KEY_RELAY, { actorUuid: actor.uuid, hostUuid: host.uuid, tokenUuid, ruleBreak });
  return reply.ok === true && reply.result === true;
}

/**
 * Open a locked door anyway: the caller has confirmed the Rule Break; the GM is asked and their answer is final.
 * @returns {Promise<boolean>}
 */
async function openAnyway(actor, host, { tokenUuid = '' } = {}) {
  const reply = await requestRelay(OPEN_ANYWAY_RELAY, { actorUuid: actor.uuid, hostUuid: host.uuid, tokenUuid, ruleBreak: true });
  if (reply.ok !== true) {
    globalThis.ui?.notifications?.warn?.(text('COG.Obstacle.Lock.RelayFailed'));
    return false;
  }
  if (reply.result !== true) globalThis.ui?.notifications?.info?.(text('COG.Obstacle.Lock.Refused'));
  return reply.result === true;
}

/**
 * Carry out what the Lock prompt chose: pick, bash, key or open anyway. Pick, bash and key ask the reach Rule Break confirm when
 * the token is out of reach; Open anyway is itself the Rule Break and asks its own confirm.
 * @param {'pick'|'bash'|'key'|'anyway'} action
 * @param {{ actor: object, token: object|null, host: ReturnType<typeof wallLockHost>, alter?: boolean }} ctx
 * @returns {Promise<object|boolean|null>} the card, or whether the relay did it, or null when nothing happened
 */
export async function runLockAction(action, { actor, token, host, alter = false }) {
  const tokenUuid = token?.uuid ?? '';
  if (action === 'anyway') {
    const verdict = await confirmRuleBreak({ title: text('COG.Obstacle.Lock.AnywayTitle'), message: text('COG.Obstacle.Lock.AnywayConfirm') });
    return verdict.confirmed ? openAnyway(actor, host, { tokenUuid }) : null;
  }
  if (!['pick', 'bash', 'key'].includes(action)) return null;
  const reach = await confirmReach(actor, token, host);
  if (!reach.ok) return null;
  if (action === 'pick') return rollPickLock(actor, host, { alter, ruleBreak: reach.ruleBreak, tokenUuid });
  if (action === 'bash') return rollBash(actor, host, { ruleBreak: reach.ruleBreak, tokenUuid });
  return useKey(actor, host, { tokenUuid, ruleBreak: reach.ruleBreak });
}

// ---------------------------------------------------------------------------------------------------------------
// The public API
// ---------------------------------------------------------------------------------------------------------------

/** The actor's own token on the viewed scene, for a call from code. */
const tokenUuidOf = (actor) => actor?.getActiveTokens?.()?.[0]?.document?.uuid ?? '';

/**
 * Pick a door's lock from a macro: `game.cog.obstacles.pickLock(actor, wallUuid)`. Nothing when the wall
 * is not a locked door, or the player declined the reach confirm.
 */
export async function pickLockFromApi(actor, wallUuid, options = {}) {
  const host = lockHostOf(wallUuid);
  if (!actor || !host || !isLockedDoor(host.doc)) return null;
  const tokenUuid = options.tokenUuid ?? tokenUuidOf(actor);
  const reach = await confirmReach(actor, ownToken(tokenUuid, actor), host);
  return reach.ok ? rollPickLock(actor, host, { alter: options.alter === true, ruleBreak: reach.ruleBreak, tokenUuid }) : null;
}

/** Bash a door from a macro: `game.cog.obstacles.bash(actor, wallUuid)`. */
export async function bashFromApi(actor, wallUuid, options = {}) {
  const host = lockHostOf(wallUuid);
  if (!actor || !host || !isLockedDoor(host.doc)) return null;
  const tokenUuid = options.tokenUuid ?? tokenUuidOf(actor);
  const reach = await confirmReach(actor, ownToken(tokenUuid, actor), host);
  return reach.ok ? rollBash(actor, host, { ruleBreak: reach.ruleBreak, tokenUuid }) : null;
}
