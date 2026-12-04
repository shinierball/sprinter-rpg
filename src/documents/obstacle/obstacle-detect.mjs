/**
 * Finding hidden traps, doors and caches (core book pp. 189-196, 258, 269): the search a crawler rolls from the Search
 * window, the settle the active GM's client runs on that card, and the passive reveals (Escape Plan, Find Trap) a crawler gets
 * by walking. The player's card is rolled against the plain Unopposed Difficulty and names nothing hidden: the GM's client
 * reads the map, works out each obstacle's own Difficulty, reveals what the card's degree reaches and writes the player's
 * lines and the GM's copy. Detection never blocks anything (Directive 2): a second search is allowed, the GM decides.
 */
import { langText } from '../../utils/lang-text.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { isActiveGM } from '../../utils/gm-relay.mjs';
import { isMigrationWrite } from '../migrations/world-migration.mjs';
import { partyMembers } from '../../utils/combat/party.mjs';
import { getCurrentFloor } from '../../utils/floor/current-floor.mjs';
import { effectiveCheck, applyShifts } from '../../utils/roll/check-assists.mjs';
import { difficultyFor } from '../../utils/roll/check-difficulty.mjs';
import { tokenLightBand } from '../../utils/attack/situation-marks.mjs';
import { obstaclesNear, centreAtPosition } from '../../utils/obstacle/obstacles-in-reach.mjs';
import { hiddenOf, isSecretDoor, revealedDoorUpdate } from '../../utils/obstacle/hidden-door-flag.mjs';
import { readObstacleResult, withObstacleResult } from '../../utils/obstacle/obstacle-result.mjs';
import { OBSTACLE_CHECKS, OBSTACLE_CHECK_KINDS, TRAP_CONCEALMENT, obstacleDifficultySpec, registerObstacleCheckKind } from '../../data/rules/obstacle-rules.mjs';
import {
  SEARCH_REACH_FEET, SEARCH_SCAN_FEET, PASSIVE_REVEAL_THROTTLE_MS, checkSkillIdentifier, concealmentIdOf, hasConcealmentTag, isMagicalTags,
  meetsConcealment, canDetect, perceptionPenalty, passiveRevealMatches, findTrapApproachFeet
} from '../../data/rules/detect-rules.mjs';
import { COG_OUTCOME_CONFIG, degreeRank, evaluateRollOutcome } from '../session/roll-outcomes.mjs';
import { skillByQuery } from '../actor/skill-by-query.mjs';
import { gmWhisper } from '../../utils/owner-recipients.mjs';

const text = langText({
  'COG.Obstacle.Search.NothingFound': 'Nothing turns up.',
  'COG.Obstacle.Search.FoundTrap': 'You notice a trap.',
  'COG.Obstacle.Search.FoundCache': 'You notice a hiding place.',
  'COG.Obstacle.Search.FoundDoor': 'You notice a hidden door.',
  'COG.Obstacle.Search.NameTrap': 'Trap',
  'COG.Obstacle.Search.NameCache': 'Hiding place',
  'COG.Obstacle.Search.NameHiddenDoor': 'Hidden door',
  'COG.Obstacle.Search.Earlier': '{name} searched here {minutes} minutes ago.',
  'COG.Obstacle.Search.EarlierNow': '{name} searched here just now.',
  'COG.Obstacle.Search.Lowered': 'The card changed after it was settled: {from} to {to}. Nothing found stays found.',
  'COG.Obstacle.Search.Penalty': '{key} {amount}',
  'COG.Obstacle.Search.PenaltyHalved': '{key} {amount} (halved)',
  'COG.Obstacle.Search.PenaltyLight': 'light',
  'COG.Obstacle.Search.PenaltyClutter': 'clutter',
  'COG.Obstacle.Search.PenaltyWindow': 'short window',
  'COG.Obstacle.Search.PenaltyRange': 'range',
  'COG.Obstacle.Search.HudDoor': 'Your HUD marks a hidden door.',
  'COG.Obstacle.Search.HudTrap': 'Your HUD marks a trap.',
  'COG.Obstacle.Search.NoticeNote': '{name} is at a hidden spot. Ask for a Perception check?',
  'COG.Obstacle.Search.NoticeAsk': 'Ask for a check',
  'COG.Obstacle.Search.NoticeLine': 'The GM asks you for a Perception check.',
  'COG.Obstacle.Search.NoticeLook': 'Look around'
});

/** The Passive Skills that reveal as a crawler walks, by `system.identifier` (pp. 191, 192). */
const ESCAPE_PLAN = 'escape-plan';
const FIND_TRAP = 'find-trap';

const SEARCH_KIND = 'search';
const NOTICE_KIND = 'notice';
const SETTLE_NOTE_LIMIT = 5;
const MINUTE_MS = 60_000;
/** How far back the GM's copies are read for earlier searches of the same place. Table tooling. */
const EARLIER_SEARCH_WINDOW_MS = 60 * MINUTE_MS;

const listOf = (coll) => (!coll ? [] : (Array.isArray(coll.contents) ? coll.contents : Array.from(coll.values?.() ?? coll)));
const REGION_VISIBILITY_ALWAYS = () => globalThis.CONST?.REGION_VISIBILITY?.ALWAYS ?? 2;
const resolveDoc = (uuid) => {
  if (!uuid || typeof uuid !== 'string') return null;
  try { return globalThis.fromUuidSync?.(uuid) ?? null; } catch { return null; }
};

// ---------------------------------------------------------------------------------------------------------------
// Facts about a placed obstacle
// ---------------------------------------------------------------------------------------------------------------

/** Whether a trap or cache behavior is still hidden: nobody has found it and its Region is not shown to everyone. */
export function isHiddenBehavior(behavior) {
  const region = behavior?.parent;
  if (region && Number(region.visibility) === REGION_VISIBILITY_ALWAYS()) return false;
  return listOf(behavior?.system?.state?.found).length === 0;
}

/** What a settle needs to know about one obstacle in reach, or null when this check cannot be about it. */
function candidateOf(kind, doc) {
  if (kind === 'door') {
    const hidden = hiddenOf(doc);
    return {
      kind, doc, uuid: doc.uuid, name: text('COG.Obstacle.Search.NameHiddenDoor'), foundText: hidden.foundText,
      spec: obstacleDifficultySpec(hidden), concealmentId: concealmentIdOf([hidden.concealment]), bonus: hidden.obviousBonus,
      notice: hidden.notice, magical: false
    };
  }
  const sys = doc.system;
  const trap = kind === 'trap';
  const source = trap ? sys.trap : sys;
  return {
    kind, doc, uuid: doc.uuid, name: sys.name || doc.parent?.name || text(trap ? 'COG.Obstacle.Search.NameTrap' : 'COG.Obstacle.Search.NameCache'),
    foundText: source.foundText ?? '', spec: sys.findSpec ?? obstacleDifficultySpec(source), concealmentId: concealmentIdOf(sys.tags),
    bonus: Number(source.obviousBonus) || 0, notice: source.notice ?? {}, magical: isMagicalTags(sys.tags)
  };
}

/** The hidden obstacles within reach as candidates: armed hidden traps, concealed caches not yet found, secret doors. */
function hiddenCandidates(near) {
  return [
    ...near.traps.filter((b) => b.system?.state?.armed !== false && isHiddenBehavior(b)).map((b) => candidateOf('trap', b)),
    ...near.caches.filter((b) => hasConcealmentTag(b.system?.tags) && isHiddenBehavior(b)).map((b) => candidateOf('cache', b)),
    ...near.doors.filter(isSecretDoor).map((w) => candidateOf('door', w))
  ];
}

/** What a check may find of a candidate: Detect Trap finds traps; Perception and Investigation find doors, caches and an obvious trap (p. 269). */
function checkReaches(check, candidate) {
  if (candidate.kind === 'trap') {
    if (check.finds.includes('trap')) return true;
    return check.finds.includes('trap-obvious') && candidate.concealmentId === 'obvious';
  }
  return check.finds.includes(candidate.kind);
}

/** The Modified Rank an actor has in a skill by identifier; 0 when it has none (gear and buffs that grant the skill count). */
const rankIn = (actor, identifier) => Math.max(0, Number(actor?.getSkillRank?.(identifier)) || 0);

/** The token a uuid names, and whether it belongs to the roller. */
export function tokenOf(uuid, roller) {
  const token = resolveDoc(uuid);
  return token && token.actor?.uuid === roller?.uuid ? token : null;
}

const labelOf = (outcome) => COG_OUTCOME_CONFIG[outcome]?.label ?? outcome;

// ---------------------------------------------------------------------------------------------------------------
// Revealing
// ---------------------------------------------------------------------------------------------------------------

/**
 * Make a hidden obstacle known to the party: a trap or cache Region is shown to everyone and records who found it; a secret
 * door becomes an ordinary door (Question 1864: everyone sees what anyone found). A cache that is the notice area of a hidden
 * door finds the door too. Runs on a GM client.
 * @param {{ kind: 'trap'|'cache'|'door', doc: object }} target
 * @param {{ finder?: object|null, warn?: string[] }} [options] `warn` the actors owed Detect Trap Rank 15's Advantage (p. 189)
 */
export async function revealObstacle(target, { finder = null, warn = [] } = {}) {
  if (target.kind === 'door') return target.doc.update(revealedDoorUpdate());
  const behavior = target.doc;
  const found = [...new Set([...listOf(behavior.system?.state?.found), finder?.uuid ?? 'gm'])];
  await behavior.update({
    'system.state.found': found,
    ...(warn.length ? { 'system.state.warned': [...new Set([...listOf(behavior.system?.state?.warned), ...warn])] } : {})
  });
  const region = behavior.parent;
  if (region && Number(region.visibility) !== REGION_VISIBILITY_ALWAYS()) await region.update({ visibility: REGION_VISIBILITY_ALWAYS() });
  const door = target.kind === 'cache' ? resolveDoc(behavior.system?.doorUuid) : null;
  if (door && isSecretDoor(door)) await door.update(revealedDoorUpdate());
}

// ---------------------------------------------------------------------------------------------------------------
// Earlier searches (Question 1892)
// ---------------------------------------------------------------------------------------------------------------

/**
 * The earlier searches of any of these obstacles, read from the GM copies still in the chat log: who rolled and how long ago.
 * A second search is never a Rule Break; this only tells the GM.
 * @param {Iterable<object>} messages the chat log
 * @param {string[]} uuids the obstacles in reach now
 * @param {{ now?: number, exceptId?: string }} [options] `exceptId` the card being settled
 * @returns {{ name: string, minutes: number }[]} newest first
 */
function priorSearches(messages, uuids, { now = Date.now(), exceptId = '' } = {}) {
  const wanted = new Set(uuids);
  const out = [];
  for (const message of messages ?? []) {
    const result = readObstacleResult(message);
    if (result?.kind !== SEARCH_KIND || !result.sourceMessageId || result.sourceMessageId === exceptId) continue;
    if (!result.targets.some((t) => wanted.has(t.uuid))) continue;
    const at = Number(message.timestamp) || 0;
    if (!at || now - at > EARLIER_SEARCH_WINDOW_MS) continue;
    out.push({ name: message.speaker?.alias ?? '', minutes: Math.max(0, Math.floor((now - at) / MINUTE_MS)), at });
  }
  return out.sort((a, b) => b.at - a.at).slice(0, SETTLE_NOTE_LIMIT).map(({ name, minutes }) => ({ name, minutes }));
}

// ---------------------------------------------------------------------------------------------------------------
// The search settle (runs on the active GM's client)
// ---------------------------------------------------------------------------------------------------------------

/** The Perception penalty lines as readable text for the GM's copy. */
function penaltyTexts(penalty) {
  return penalty.lines.map((line) => text(line.halved ? 'COG.Obstacle.Search.PenaltyHalved' : 'COG.Obstacle.Search.Penalty', {
    key: text(`COG.Obstacle.Search.Penalty${line.key[0].toUpperCase()}${line.key.slice(1)}`), amount: line.amount
  }));
}

/** The light the GM has set where the search happened, else the scene's own band: a hint when no light penalty was typed. */
function lightHint(token) {
  const band = tokenLightBand(token);
  return band ? `${band[0].toUpperCase()}${band.slice(1)}` : '';
}

/**
 * Settle a search card: work out each hidden obstacle's own Difficulty, reveal those the card's degree finds and report.
 * @param {object} message the player's card
 * @param {{ record: object, ref: object, prior: string|null, outcome: string }} ctx
 */
async function settleSearch(message, { record, ref, prior, outcome }) {
  const check = OBSTACLE_CHECKS[ref.checkId];
  const roller = resolveActorByUuid(record.rollerUuid);
  const token = roller ? tokenOf(ref.tokenUuid, roller) : null;
  if (!check || !token) return null;
  // The card must have rolled the skill the check names, found by its identity tag, never by its name
  if (!record.skillIdentifier || record.skillIdentifier !== checkSkillIdentifier(check)) return null;
  const effective = effectiveCheck(record);
  if (!effective) return null;
  const floor = Number(record.floor) || getCurrentFloor();
  const rank = rankIn(roller, checkSkillIdentifier(check));
  const feet = ref.scope === 'area' ? SEARCH_SCAN_FEET : SEARCH_REACH_FEET;
  const candidates = hiddenCandidates(obstaclesNear(token, { feet })).filter((c) => checkReaches(check, c));
  const perceives = check.halving !== null;

  const targets = [];
  const foundNow = [];
  for (const c of candidates) {
    const difficulty = difficultyFor(c.spec, { floor });
    if (!difficulty) continue;
    const penalty = perceives ? perceptionPenalty(c.notice, rank, check.halving) : { total: 0, lines: [] };
    const bonus = TRAP_CONCEALMENT[c.concealmentId]?.obviousBonus ? c.bonus : 0;
    const total = effective.total + bonus + penalty.total;
    const reached = applyShifts(evaluateRollOutcome({ total, d20Result: record.d20, naturals: record.naturals, targetDC: difficulty.value }), record.shifts ?? []);
    const found = canDetect(check, rank, { magical: c.magical }) && meetsConcealment(reached, c.concealmentId);
    if (found) foundNow.push(c);
    targets.push({
      uuid: c.uuid, kind: c.kind, name: c.name, difficulty, needed: (TRAP_CONCEALMENT[c.concealmentId] ?? {}).needed ?? '',
      margin: total - difficulty.value, found, penalties: penaltyTexts(penalty),
      light: perceives && !(Number(c.notice?.light) || 0) ? lightHint(token) : ''
    });
  }

  const warn = check.partyAdvantageRank !== null && rank >= check.partyAdvantageRank ? partyMembers(roller).map((a) => a.uuid).filter(Boolean) : [];
  for (const c of foundNow) await revealObstacle(c, { finder: roller, warn: c.kind === 'trap' ? warn : [] });

  // The player's lines: what was found before stays; what is found now is added; nothing found says so, whatever is there.
  const before = readObstacleResult(message);
  const kept = (before?.lines ?? []).filter((l) => l.tone === 'good');
  const added = foundNow.map((c) => ({ text: c.foundText || text(`COG.Obstacle.Search.Found${c.kind[0].toUpperCase()}${c.kind.slice(1)}`), tone: 'good' }));
  const lines = [...kept, ...added];
  if (!lines.length) lines.push({ text: text('COG.Obstacle.Search.NothingFound'), tone: 'neutral' });

  const gmBefore = before?.gmCopyId ? readObstacleResult(globalThis.game?.messages?.get?.(before.gmCopyId)) : null;
  const earlier = (gmBefore?.targets ?? []).filter((t) => t.found && !targets.some((n) => n.uuid === t.uuid));
  const notes = priorSearches(globalThis.game?.messages, candidates.map((c) => c.uuid), { exceptId: message.id })
    .map((p) => text(p.minutes < 1 ? 'COG.Obstacle.Search.EarlierNow' : 'COG.Obstacle.Search.Earlier', { name: p.name, minutes: p.minutes }));
  if (degreeRank(prior) > degreeRank(outcome)) notes.push(text('COG.Obstacle.Search.Lowered', { from: labelOf(prior), to: labelOf(outcome) }));
  return { result: { lines }, gmCopy: { targets: [...earlier, ...targets], notes, buttons: [] } };
}

// ---------------------------------------------------------------------------------------------------------------
// Rolling a search
// ---------------------------------------------------------------------------------------------------------------

/**
 * Roll a search for an actor: the skill the check names, against the plain Unopposed Difficulty (pp. 189, 194, 196), with the
 * check's scan situation ticked for "The whole area" or "While moving" (Detect Trap has Disadvantage then, p. 189). The card
 * carries the check, the scope and the searching token and nothing about what is hidden.
 * @param {object} actor
 * @param {{ checkId: string, scope?: 'spot'|'area', moving?: boolean, tokenUuid?: string, gmRequired?: boolean }} options
 * @returns {Promise<object|null>} the card, or null when nothing was rolled
 */
export async function rollSearch(actor, { checkId, scope = 'spot', moving = false, tokenUuid = '', gmRequired = false } = {}) {
  const check = OBSTACLE_CHECKS[checkId];
  const skill = check ? skillByQuery(actor, check.query) : null;
  if (!skill) return null;
  const area = scope === 'area' ? 'area' : 'spot';
  const scan = (area === 'area' || moving === true) && check.scanSituation;
  return actor.rollSkill(skill, {
    obstacle: { kind: SEARCH_KIND, checkId, scope: area, tokenUuid, ruleBreak: false },
    difficulty: { mode: 'unopposed' },
    ...(gmRequired ? { gmRequired: true } : {}),
    ...(scan ? { situations: [check.scanSituation] } : {})
  });
}

/**
 * The public search: roll a search for an actor's token from code (a macro, a module).
 * @param {object} actor
 * @param {{ checkId?: string, scope?: 'spot'|'area', moving?: boolean, tokenUuid?: string }} [options] `tokenUuid` defaults to the actor's token on the viewed scene
 */
export async function searchFromApi(actor, options = {}) {
  const tokenUuid = options.tokenUuid ?? actor?.getActiveTokens?.()?.[0]?.document?.uuid ?? '';
  return rollSearch(actor, { checkId: options.checkId ?? 'detect-trap', scope: options.scope, moving: options.moving, tokenUuid });
}

// ---------------------------------------------------------------------------------------------------------------
// Passive reveals (Escape Plan p. 191, Find Trap p. 192)
// ---------------------------------------------------------------------------------------------------------------

/** The non-GM owners of an actor: the people a whisper to a crawler goes to. */
function playerOwnerIds(actor) {
  return listOf(globalThis.game?.users).filter((u) => u && !u.isGM && actor?.testUserPermission?.(u, 'OWNER')).map((u) => u.id);
}

async function whisperOwners(actor, line) {
  const whisper = playerOwnerIds(actor);
  if (!whisper.length) return null;
  return globalThis.ChatMessage.create({ content: `<p>${escapeAttr(line)}</p>`, whisper, speaker: { alias: actor.name } });
}

/** When each token last ran its passive reveals, by token uuid. */
const lastPassive = new Map();

/**
 * Reveal what a crawler's Passive Skills show as it moves: hidden doors Escape Plan passes (p. 191) within the scan reach, and
 * armed hidden traps Find Trap shows from Rank 10 (p. 192), then whisper the crawler. Runs on the active GM's client after a
 * crawler token moves, at most once per second per token.
 * @param {object} tokenDoc the moved TokenDocument
 * @param {number} now the time in milliseconds
 * @param {{ x?: number, y?: number }} at where the move ends, from the update's `changes`
 * @returns {Promise<{ skipped?: string, doors?: number, traps?: number }>}
 */
async function runPassiveReveals(tokenDoc, now, at) {
  const readers = { centre: (token) => centreAtPosition(token, at) };
  if (!isActiveGM()) return { skipped: 'not-active-gm' };
  const actor = tokenDoc?.actor;
  if (!actor || actor.type !== 'crawler') return { skipped: 'not-a-crawler' };
  const last = lastPassive.get(tokenDoc.uuid);
  if (last !== undefined && now - last < PASSIVE_REVEAL_THROTTLE_MS) return { skipped: 'throttled' };
  lastPassive.set(tokenDoc.uuid, now);

  const planRank = rankIn(actor, ESCAPE_PLAN);
  const trapRank = rankIn(actor, FIND_TRAP);
  const approach = findTrapApproachFeet(trapRank);
  if (planRank < 1 && !approach) return { doors: 0, traps: 0 };

  const doorsInReach = planRank >= 1
    ? obstaclesNear(tokenDoc, { feet: SEARCH_SCAN_FEET, readers }).doors.filter((wall) => isSecretDoor(wall) && passiveRevealMatches(planRank, hiddenOf(wall)))
    : [];
  const trapsInReach = approach
    ? obstaclesNear(tokenDoc, { feet: approach, readers }).traps.filter((b) => b.system?.state?.armed !== false && b.system?.trap?.trigger === 'enter' && isHiddenBehavior(b))
    : [];
  for (const wall of doorsInReach) await revealObstacle({ kind: 'door', doc: wall }, { finder: actor });
  for (const behavior of trapsInReach) await revealObstacle({ kind: 'trap', doc: behavior }, { finder: actor });
  if (doorsInReach.length) await whisperOwners(actor, text('COG.Obstacle.Search.HudDoor'));
  if (trapsInReach.length) await whisperOwners(actor, text('COG.Obstacle.Search.HudTrap'));
  return { doors: doorsInReach.length, traps: trapsInReach.length };
}

// ---------------------------------------------------------------------------------------------------------------
// Notice areas (Question 1860): a crawler entering a hidden spot gives the GM an "Ask for a check" line
// ---------------------------------------------------------------------------------------------------------------

/** The GM's whisper: a crawler is at a hidden spot, with the button that asks them for a Perception check. */
async function postNoticeToGM(tokenDoc, actor) {
  const whisper = gmWhisper();
  const result = {
    kind: NOTICE_KIND,
    notes: [text('COG.Obstacle.Search.NoticeNote', { name: actor.name })],
    buttons: [{ kind: NOTICE_KIND, button: 'ask', label: text('COG.Obstacle.Search.NoticeAsk'), data: { tokenUuid: tokenDoc.uuid } }]
  };
  return globalThis.ChatMessage.create(withObstacleResult({ content: '', whisper, speaker: { alias: actor.name } }, result));
}

/** The GM pressed Ask: whisper the crawler's owners a button that rolls Perception as a Check the GM called for (no Action, p. 85). */
export async function askForPerception(_message, data) {
  const token = resolveDoc(data?.tokenUuid);
  const actor = token?.actor;
  if (!actor) return null;
  const result = {
    kind: NOTICE_KIND,
    lines: [{ text: text('COG.Obstacle.Search.NoticeLine'), tone: 'neutral' }],
    buttons: [{ kind: NOTICE_KIND, button: 'look', label: text('COG.Obstacle.Search.NoticeLook'), data: { tokenUuid: token.uuid }, forPlayers: true }]
  };
  const whisper = playerOwnerIds(actor);
  if (!whisper.length) return null;
  return globalThis.ChatMessage.create(withObstacleResult({ content: '', whisper, speaker: { alias: actor.name } }, result));
}

/** The crawler pressed Look around: roll Perception for the token, called for by the GM. */
async function lookAround(_message, data) {
  const token = resolveDoc(data?.tokenUuid);
  const actor = token?.actor;
  if (!actor || actor.isOwner !== true) return null;
  return rollSearch(actor, { checkId: 'perception', scope: 'spot', tokenUuid: token.uuid, gmRequired: true });
}

/**
 * A token moved into a `cache` Region: when it is a crawler and the spot is still hidden, tell the GM (once, from the active
 * GM's client). Core fires the Region event on every client.
 * @param {{ data?: { token?: object } }} event the Region event
 * @param {object} behavior the cache behavior
 */
export async function onCacheNoticeMoveIn(event, behavior) {
  if (!isActiveGM()) return null;
  const tokenDoc = event?.data?.token;
  const actor = tokenDoc?.actor;
  if (!actor || actor.type !== 'crawler') return null;
  if (!hasConcealmentTag(behavior?.system?.tags) || !isHiddenBehavior(behavior)) return null;
  return postNoticeToGM(tokenDoc, actor);
}

// ---------------------------------------------------------------------------------------------------------------
// Registration
// ---------------------------------------------------------------------------------------------------------------

/** Register the `search` and `notice` check kinds. Called from `init`. */
export function registerSearchCheckKinds() {
  registerObstacleCheckKind({ id: SEARCH_KIND, settle: settleSearch });
  registerObstacleCheckKind({ id: NOTICE_KIND, settle: async () => null, buttons: { ask: askForPerception, look: lookAround } });
  return Object.keys(OBSTACLE_CHECK_KINDS).includes(SEARCH_KIND);
}

let hooksRegistered = false;

/** Register the passive-reveal hook (once): a crawler token's move runs its Passive Skills. Called from the ready hook. */
export function registerObstacleDetectHooks() {
  if (hooksRegistered) return;
  hooksRegistered = true;
  globalThis.Hooks?.on?.('updateToken', (tokenDoc, changes, options) => {
    if (isMigrationWrite(options)) return undefined;
    if (changes?.x === undefined && changes?.y === undefined) return undefined;
    return runPassiveReveals(tokenDoc, Date.now(), { x: changes.x, y: changes.y }).catch((err) => console.warn('Sprinter RPG | Passive reveal failed', err));
  });
}
