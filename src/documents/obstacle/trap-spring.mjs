/**
 * Springing a placed trap (core book pp. 192, 268-269). A token moving into an armed trap's Region stops there (on its own
 * client) and the active GM's client posts the Sprung card: who is in it, what Find Trap flagged, and the GM's buttons. Ask
 * whispers the victim's owners an Avoid button that rolls the trap's avoid check (an Evade, a Stat Check, a Skill Check) as a
 * Check the GM called for; Land reads the avoid card's degree at the moment it is pressed and posts one ordinary damage card
 * per victim, with the Injuries riding on its Apply; Ignore leaves the trap armed. Nothing hurts without a GM button, and no
 * button refuses anyone (Directive 2). Only the GM's client writes documents.
 */
import { langText } from '../../utils/lang-text.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { isActiveGM } from '../../utils/gm-relay.mjs';
import { runKeyed } from '../../utils/keyed-queue.mjs';
import { isMarkerActor } from '../../utils/area/marker.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { difficultyFor } from '../../utils/roll/check-difficulty.mjs';
import { buildRollContext } from '../../utils/roll/roll-context.mjs';
import { readCheckRecord, effectiveCheck } from '../../utils/roll/check-assists.mjs';
import { plainDamageCardHtml } from '../../utils/damage/plain-damage-card.mjs';
import { readObstacleResult, obstacleResultPatch, withObstacleResult } from '../../utils/obstacle/obstacle-result.mjs';
import { registerObstacleCheckKind } from '../../data/rules/obstacle-rules.mjs';
import { trapEffectsFor, springsFor, findTrapWarningSeconds, TRAP_SPRING_WINDOW_MS, TRAP_BEHAVIOR_TYPE, TELEPORT_BEHAVIOR_TYPE } from '../../data/rules/trap-rules.mjs';
import { COG_ROLL_OUTCOMES, COG_OUTCOME_CONFIG } from '../session/roll-outcomes.mjs';
import { rollEvade } from '../actor/combat-targeting.mjs';
import { skillByQuery } from '../actor/skill-by-query.mjs';
import { getCurrentFloor, decrementFloorTimer } from '../actor/actor-environment.mjs';
import { zoneNoticeRecipients } from '../../models/region-behaviors/zero-zone-behavior.mjs';
import { regionVisibility } from '../../utils/obstacle/region-data.mjs';
import { isForcedMovement } from '../../utils/combat/forced-move-action.mjs';
import { gmWhisper } from '../../utils/owner-recipients.mjs';
import { tokensInRegion as tokensStandingIn, tokensNearRegion } from '../../utils/area/region-shapes.mjs';

const text = langText({
  'COG.Obstacle.Trap.Click': 'Click.',
  'COG.Obstacle.Trap.Sprung': '{name} sprang on {victims}.',
  'COG.Obstacle.Trap.Warning': '{victim}\'s HUD flagged it {seconds} second(s) before (often too late to react).',
  'COG.Obstacle.Trap.Teleported': 'Teleported.',
  'COG.Obstacle.Trap.Alarm': 'Alarm: nearby Mobs are alerted.',
  'COG.Obstacle.Trap.MoreVictims': '{count} more in the area are not listed here.',
  'COG.Obstacle.Trap.Ask': 'Ask {victim} to avoid',
  'COG.Obstacle.Trap.Land': 'Land on {victim}',
  'COG.Obstacle.Trap.Ignore': 'Ignore',
  'COG.Obstacle.Trap.Collapse': 'Take {hours} hour(s) off the collapse clock',
  'COG.Obstacle.Trap.AvoidPrompt': 'Avoid {name}',
  'COG.Obstacle.Trap.AvoidButton': 'Avoid',
  'COG.Obstacle.Trap.Warned': 'Warned by {name}',
  'COG.Obstacle.Trap.Ignored': 'Ignored: the trap is still armed.',
  'COG.Obstacle.Trap.Landed': '{victim}: {degree} landed.',
  'COG.Obstacle.Trap.Nothing': '{victim}: {degree}, nothing lands.',
  'COG.Obstacle.Trap.AvoidResult': '{victim} rolled {degree} against {name}.',
  'COG.Obstacle.Trap.NoSkill': 'No skill matches this trap\'s avoid check.',
  'COG.Obstacle.Trap.DamageTitle': '{name} hits {victim}',
  'COG.Obstacle.Trap.CollapseDone': 'The collapse clock ran down {hours} hour(s).',
  'COG.Obstacle.Trap.Splash': '{name} (Splash)'
});

/** The card kind and the damage card's attack type for a trap. */
const AVOID_KIND = 'avoid';
const TRAP_ATTACK_TYPE = 'trap';

/** A Sprung card lists at most this many victims: two buttons each, and a card carries at most 20 buttons (tooling, not a rule). */
const MAX_LISTED_VICTIMS = 9;

/** The feet of Splash around a trap's Region (`splash`; a missing or unreadable value is none). */
const splashFeetOf = (trap) => Math.max(0, Math.trunc(Number(trap?.splash)) || 0);

/**
 * Whether this victim takes the Splash of this trap: the trap has Splash and the victim's token stands outside its Region (the
 * Splash is the ring around it, pp. 83-84). Read where the victim stands when the question is asked.
 * @param {object} behavior the trap behaviour document
 * @param {Actor} actor the victim
 * @returns {boolean}
 */
function isSplashVictim(behavior, actor) {
  const region = behavior.parent;
  if (!(splashFeetOf(behavior.system.trap) > 0) || !region) return false;
  const scene = region.parent?.tokens;
  const tokens = Array.from(scene?.contents ?? scene ?? []).filter((token) => token.actor?.uuid === actor.uuid);
  return tokens.length > 0 && !tokens.some((token) => tokensStandingIn(region).some((inside) => inside.id === token.id));
}

/** One spring per trap and token inside the spring window (a token may re-enter while it animates). */
const recentSprings = new Map();

/** A victim's name on a card: marked "(Splash)" when the trap's Splash reaches them. */
const victimLabel = (behavior, actor) => (isSplashVictim(behavior, actor) ? text('COG.Obstacle.Trap.Splash', { name: actor.name ?? '' }) : (actor.name ?? ''));

const degreeLabel = (outcome) => COG_OUTCOME_CONFIG[outcome]?.label ?? outcome;

/** The trap behaviour document of a uuid, or null. */
export async function behaviorOf(uuid) {
  const doc = uuid ? await globalThis.fromUuid?.(uuid) : null;
  return doc?.type === TRAP_BEHAVIOR_TYPE ? doc : null;
}

/**
 * A trap that only sounds an alarm gives no "Click." line: the table has nothing to hear.
 * @param {{ effects?: { alarm?: boolean, dice?: string } }} trap
 */
const isAlarmOnly = (trap) => trap?.effects?.alarm === true && String(trap?.effects?.dice ?? '').trim() === '0';

// ---------------------------------------------------------------------------------------------------------------
// What lands
// ---------------------------------------------------------------------------------------------------------------

/**
 * Post the damage card of one victim for the degree of their avoid check: the trap's damage dice and Injuries for that
 * degree, bound to the victim, nothing applied until the GM presses Apply (the fall card's path). Nothing is posted for a
 * degree that lands nothing.
 * @param {Actor} actor the victim
 * @param {object} behavior the trap behaviour document
 * @param {string} outcome a `COG_ROLL_OUTCOMES` id
 * @param {{ splash?: boolean }} [options] `splash`: the victim stands in the trap's Splash, so the damage is halved, rounded down (p. 83); the debuffs of the degree land whole
 * @returns {Promise<ChatMessage|null>}
 */
async function landTrapEffects(actor, behavior, outcome, { splash = false } = {}) {
  const sys = behavior.system;
  const { dice, damageType, debuffs } = trapEffectsFor(sys.trap.effects, outcome, { floor: getCurrentFloor() });
  if (!dice && !debuffs.length) return null;
  const roll = dice ? await new Roll(dice).evaluate() : null;
  const rolled = Math.max(0, Number(roll?.total) || 0);
  const total = splash ? Math.floor(rolled / 2) : rolled;
  const name = sys.name || behavior.name || '';
  const content = plainDamageCardHtml({
    attackerUuid: '',
    attackType: TRAP_ATTACK_TYPE,
    itemName: name,
    title: text('COG.Obstacle.Trap.DamageTitle', { name, victim: splash ? text('COG.Obstacle.Trap.Splash', { name: actor.name ?? '' }) : (actor.name ?? '') }),
    parts: roll ? [{ type: damageType, finalDamage: total, baseTotal: total, formula: dice }] : [],
    rollContext: buildRollContext({ actor: null, phase: 'damage', other: actor }),
    debuffs,
    boundTargetUuid: actor.uuid
  });
  return globalThis.ChatMessage.create({ speaker: { alias: name }, content, rolls: roll ? [roll] : [] });
}

/**
 * A trap that does not rearm is spent once it has landed: it stops being armed, shows to everyone (a sprung pit is obvious)
 * and switches off the Teleport Token behaviours that share its Region, and only those, so a zero zone beside it keeps working.
 * @param {object} behavior the trap behaviour document
 */
async function spendTrap(behavior) {
  if (behavior.system.trap.rearm !== 'once') return;
  await behavior.update({ 'system.state.armed': false });
  const region = behavior.parent;
  await region?.update?.({ visibility: regionVisibility().ALWAYS });
  await disableTeleportBehaviors(region);
}

/**
 * Switch off the Teleport Token behaviours of a Region, and only those, so a zero zone or another behaviour sharing it keeps
 * working. A spent or disarmed trap does this.
 * @param {object} region
 */
export async function disableTeleportBehaviors(region) {
  for (const sibling of region?.behaviors ?? []) {
    if (sibling.type === TELEPORT_BEHAVIOR_TYPE && !sibling.disabled) await sibling.update({ disabled: true });
  }
}

/**
 * Switch the Teleport Token behaviours of a Region back on, and only those: the GM re-arms a trap.
 * @param {object} region
 */
export async function enableTeleportBehaviors(region) {
  for (const sibling of region?.behaviors ?? []) {
    if (sibling.type === TELEPORT_BEHAVIOR_TYPE && sibling.disabled) await sibling.update({ disabled: false });
  }
}

/** Take buttons off a card and add a line, once their job is done (the card's own result is rewritten). */
export async function retireButtons(message, keep, line) {
  const result = readObstacleResult(message);
  if (!result || typeof message.update !== 'function') return;
  await message.update(obstacleResultPatch({ ...result, buttons: result.buttons.filter(keep), notes: line ? [...result.notes, line] : result.notes }));
}

// ---------------------------------------------------------------------------------------------------------------
// The avoid check
// ---------------------------------------------------------------------------------------------------------------

/**
 * Roll a victim's avoid check against a trap, as a Check the GM called for (it spends no Action, p. 85). Evade turns off p. 80's
 * Floor bonus and double damage (a trap is no Mob's Attack) and links no attack; a Stat Check is `10 + Floor` and a Skill Check
 * Unopposed (p. 59) unless the trap types its own Difficulty. A victim the Detect Trap Rank 15 warning covers rolls with Advantage.
 * @param {Actor} actor the victim
 * @param {object} behavior the trap behaviour document
 * @returns {Promise<ChatMessage|null>}
 */
async function rollTrapAvoid(actor, behavior) {
  const sys = behavior.system;
  const avoid = sys.trap.avoid;
  const name = sys.name || behavior.name || '';
  const obstacle = { kind: AVOID_KIND, targetUuid: behavior.uuid, victimUuid: actor.uuid };
  const common = { obstacle, gmRequired: true, extraAdvantages: sys.state.warned.includes(actor.uuid) ? [text('COG.Obstacle.Trap.Warned', { name })] : [] };
  if (avoid.mode === 'evade') {
    const floor = getCurrentFloor();
    return rollEvade(actor, { ...common, targetDC: difficultyFor(sys.avoidSpec, { floor })?.value, attackerName: name, floor });
  }
  if (avoid.mode === 'skill') {
    const query = avoid.query;
    const hasQuery = Boolean(query?.all?.length || query?.any?.length || query?.none?.length);
    const skill = hasQuery ? skillByQuery(actor, query) : null;
    if (!skill) {
      globalThis.ui?.notifications?.warn?.(text('COG.Obstacle.Trap.NoSkill'));
      return null;
    }
    return actor.rollSkill(skill, { ...common, difficulty: sys.avoidSpec });
  }
  if (avoid.mode === 'none') return null;
  return actor.rollStat(avoid.stat || 'dex', { ...common, difficulty: sys.avoidSpec });
}

/** The degree of an avoid card at this moment: after its rerolls, shifts and assists. Null when it has none yet. */
export function cardDegree(cardId) {
  const card = cardId ? globalThis.game?.messages?.get?.(cardId) : null;
  const outcome = card ? effectiveCheck(readCheckRecord(card))?.outcome : null;
  return outcome && outcome !== COG_ROLL_OUTCOMES.PENDING ? outcome : null;
}

/**
 * Settle an avoid card (the active GM's client): the victim's Detect Trap Rank 15 Advantage is used up, and the GM's copy
 * offers Land, which reads the card's degree when pressed. Nothing hurts here (D13).
 */
async function settleAvoid(message, { record, ref, outcome }) {
  const behavior = await behaviorOf(ref.targetUuid);
  if (!behavior || !ref.victimUuid || ref.victimUuid !== record.rollerUuid) return null;
  const victim = resolveActorByUuid(ref.victimUuid);
  if (!victim) return null;
  const warned = behavior.system.state.warned;
  if (warned.includes(victim.uuid)) await behavior.update({ 'system.state.warned': warned.filter((uuid) => uuid !== victim.uuid) });
  const name = behavior.system.name || behavior.name || '';
  return {
    result: { lines: [] },
    gmCopy: {
      lines: [],
      notes: [text('COG.Obstacle.Trap.AvoidResult', { victim: victim.name, degree: degreeLabel(outcome), name })],
      buttons: [{ kind: AVOID_KIND, button: 'land', label: text('COG.Obstacle.Trap.Land', { victim: victimLabel(behavior, victim) }), data: { behaviorUuid: behavior.uuid, victimUuid: victim.uuid, cardId: message.id } }]
    }
  };
}

const buttons = {
  /** The GM asks a victim to avoid: their owners (and the GMs) get an Avoid button. */
  async ask(message, data) {
    const behavior = await behaviorOf(data.behaviorUuid);
    const victim = resolveActorByUuid(data.victimUuid);
    if (!behavior || !victim) return null;
    const name = behavior.system.name || behavior.name || '';
    const result = {
      lines: [{ text: text('COG.Obstacle.Trap.AvoidPrompt', { name }), tone: 'bad' }],
      kind: AVOID_KIND,
      buttons: [{ kind: AVOID_KIND, button: 'avoid', label: text('COG.Obstacle.Trap.AvoidButton'), data: { behaviorUuid: behavior.uuid, victimUuid: victim.uuid }, forPlayers: true }]
    };
    return globalThis.ChatMessage.create(withObstacleResult({
      content: `<p>${escapeAttr(victim.name)}</p>`,
      whisper: [...new Set([...gmWhisper(), ...zoneNoticeRecipients(victim)])],
      speaker: { alias: name }
    }, result));
  },

  /** The victim's owners (or a GM) roll the avoid check. */
  async avoid(message, data) {
    const behavior = await behaviorOf(data.behaviorUuid);
    const victim = resolveActorByUuid(data.victimUuid);
    if (!behavior || !victim) return null;
    if (!globalThis.game?.user?.isGM && !victim.isOwner) return null;
    return rollTrapAvoid(victim, behavior);
  },

  /** Land the trap's effects on a victim for the avoid card's degree now; a Fail when no card exists yet (the GM's call, p. 269). */
  async land(message, data) {
    const behavior = await behaviorOf(data.behaviorUuid);
    const victim = resolveActorByUuid(data.victimUuid);
    if (!behavior || !victim) return null;
    const outcome = cardDegree(data.cardId) ?? COG_ROLL_OUTCOMES.FAILURE;
    const card = await landTrapEffects(victim, behavior, outcome, { splash: isSplashVictim(behavior, victim) });
    await spendTrap(behavior);
    const line = text(card ? 'COG.Obstacle.Trap.Landed' : 'COG.Obstacle.Trap.Nothing', { victim: victim.name, degree: degreeLabel(outcome) });
    await retireButtons(message, (b) => !(b.button === 'land' && b.data.victimUuid === data.victimUuid) && !(b.button === 'ask' && b.data.victimUuid === data.victimUuid), line);
    return card;
  },

  /** Nothing lands and the trap stays armed. */
  async ignore(message) {
    await retireButtons(message, () => false, text('COG.Obstacle.Trap.Ignored'));
    return true;
  },

  /** Take the trap's hours off the collapse clock (p. 269). */
  async collapse(message, data) {
    const hours = Math.max(0, Math.trunc(Number(data.hours)) || 0);
    if (hours) await decrementFloorTimer(hours);
    await retireButtons(message, (b) => b.button !== 'collapse', text('COG.Obstacle.Trap.CollapseDone', { hours }));
    return hours;
  }
};

registerObstacleCheckKind({ id: AVOID_KIND, settle: settleAvoid, queueKey: (ref) => `trap:${ref.targetUuid}`, buttons });

// ---------------------------------------------------------------------------------------------------------------
// Springing
// ---------------------------------------------------------------------------------------------------------------

/** The tokens standing in a Region now (empty when the Region cannot say). */
const tokensInRegion = (region) => Array.from(region?.tokens ?? []);

/**
 * Spring a trap on some tokens: the Sprung card goes to the GMs, and the table hears "Click." (or the trap's own spring text)
 * unless the trap only sounds an alarm. A trap whose area is the Region springs on every creature in it (p. 269's collateral damage).
 * @param {object} behavior the trap behaviour document
 * @param {object[]} tokenDocs the tokens that sprang it
 * @param {{ now?: number, avoid?: boolean, cardId?: string }} [options] `avoid: false` leaves out the Ask buttons (a disarm that
 *   went wrong springs it with no avoid check); `cardId` is the check card whose degree Land then reads
 * @returns {Promise<ChatMessage|null>} the GM's card; null when every token had just sprung it
 */
export async function springTrap(behavior, tokenDocs, { now = Date.now(), avoid = true, cardId = '' } = {}) {
  const sys = behavior.system;
  const fresh = [];
  for (const token of tokenDocs) {
    const key = `${behavior.uuid}|${token.uuid}`;
    if (now - (recentSprings.get(key) ?? -Infinity) < TRAP_SPRING_WINDOW_MS) continue;
    recentSprings.set(key, now);
    fresh.push(token);
  }
  if (!fresh.length) return null;
  const everyone = sys.trap.area === 'region' ? [...fresh, ...tokensInRegion(behavior.parent)] : fresh;
  const victims = [];
  for (const token of everyone) {
    const actor = token.actor;
    if (actor && !isMarkerActor(actor) && !victims.some((v) => v.uuid === actor.uuid)) victims.push(actor);
  }
  // Those in the ring of Splash around the Region: the same creatures the trap springs for, listed after the core.
  const splashFeet = splashFeetOf(sys.trap);
  if (splashFeet > 0) {
    for (const token of tokensNearRegion(behavior.parent, splashFeet)) {
      const actor = token.actor;
      if (actor && springsFor(actor.type, sys, { actorUuid: actor.uuid, isMarker: isMarkerActor(actor) }) && !victims.some((v) => v.uuid === actor.uuid)) victims.push(actor);
    }
  }
  await behavior.update({ 'system.state.sprungAt': now });
  const name = sys.name || behavior.name || '';
  const listed = victims.slice(0, MAX_LISTED_VICTIMS);
  const lines = [];
  for (const victim of listed) {
    const seconds = findTrapWarningSeconds(victim.getSkillRank?.('find-trap'));
    if (seconds) lines.push({ text: text('COG.Obstacle.Trap.Warning', { victim: victim.name, seconds }), tone: 'neutral' });
  }
  if ((behavior.parent?.behaviors ?? []).some?.((b) => b.type === TELEPORT_BEHAVIOR_TYPE && !b.disabled)) lines.push({ text: text('COG.Obstacle.Trap.Teleported'), tone: 'neutral' });
  const notes = [];
  if (victims.length > listed.length) notes.push(text('COG.Obstacle.Trap.MoreVictims', { count: victims.length - listed.length }));
  if (sys.trap.effects.alarm) notes.push(text('COG.Obstacle.Trap.Alarm'));
  const cardButtons = [];
  for (const victim of listed) {
    const data = { behaviorUuid: behavior.uuid, victimUuid: victim.uuid };
    if (avoid && sys.trap.avoid.mode !== 'none') cardButtons.push({ kind: AVOID_KIND, button: 'ask', label: text('COG.Obstacle.Trap.Ask', { victim: victimLabel(behavior, victim) }), data });
    cardButtons.push({ kind: AVOID_KIND, button: 'land', label: text('COG.Obstacle.Trap.Land', { victim: victimLabel(behavior, victim) }), data: { ...data, cardId } });
  }
  cardButtons.push({ kind: AVOID_KIND, button: 'ignore', label: text('COG.Obstacle.Trap.Ignore'), data: {} });
  const hours = Number(sys.trap.effects.collapseHours) || 0;
  if (hours > 0) cardButtons.push({ kind: AVOID_KIND, button: 'collapse', label: text('COG.Obstacle.Trap.Collapse', { hours }), data: { hours: String(hours) } });
  if (!isAlarmOnly(sys.trap)) {
    await globalThis.ChatMessage.create({ speaker: { alias: name }, content: `<p>${escapeAttr(sys.trap.springText || text('COG.Obstacle.Trap.Click'))}</p>` });
  }
  return globalThis.ChatMessage.create(withObstacleResult({
    content: `<p><strong>${escapeAttr(text('COG.Obstacle.Trap.Sprung', { name, victims: listed.map((v) => victimLabel(behavior, v)).join(', ') }))}</strong></p>`,
    whisper: gmWhisper(),
    speaker: { alias: name }
  }, { kind: AVOID_KIND, lines, notes, buttons: cardButtons }));
}

/**
 * Put a token that a trap stopped on the grid space it entered (Question 3031 a), not mid-square. Waits for the stopped move's
 * animation, then asks Foundry where the token snaps (`TokenDocument#getSnappedPosition` rounds the top-left corner to the nearest
 * cell, so a 1x1 token lands on the cell under its centre, and a larger token keeps the footprint nearest to where it stopped).
 * Updates only when the token is off that position. Never throws: a failed snap leaves the token stopped.
 * @param {object} token a TokenDocument
 */
async function snapStoppedToken(token) {
  try {
    await token.object?.movementAnimationPromise;
    if (typeof token.getSnappedPosition !== 'function') return;
    const cell = token.getSnappedPosition({ x: token.x, y: token.y });
    if (!cell || !Number.isFinite(cell.x) || !Number.isFinite(cell.y)) return;
    if (cell.x === token.x && cell.y === token.y) return;
    await token.update({ x: cell.x, y: cell.y }, { animate: false });
  } catch (err) {
    console.warn('Sprinter RPG | Snapping a stopped token failed', err);
  }
}

/**
 * A token moved into a trap's Region (every client sees the event). The mover's own client stops the token where it entered; the
 * active GM's client springs the trap. A GM's drag springs it too and is not stopped, and a push or pull carries the creature on past it. A trap that is not armed, springs only
 * from its door or cache (`linked`), or is not sprung by this creature does nothing.
 * @param {{ data?: { token?: object }, user?: { isSelf?: boolean, isGM?: boolean } }} event
 * @param {object} behavior the trap behaviour document
 * @param {{ now?: number }} [options]
 * @returns {Promise<ChatMessage|null|undefined>}
 */
export async function onTrapTokenMoveIn(event, behavior, options = {}) {
  const sys = behavior?.system;
  const token = event?.data?.token;
  const actor = token?.actor;
  if (!sys || !token || !actor || sys.trap.trigger !== 'enter' || sys.state.armed !== true) return undefined;
  if (!springsFor(actor.type, sys, { actorUuid: actor.uuid, isMarker: isMarkerActor(actor) })) return undefined;
  if (event.user?.isSelf === true && event.user.isGM !== true && !isForcedMovement(event.data?.movement)) {
    token.stopMovement?.();
    await snapStoppedToken(token);
  }
  if (!isActiveGM()) return undefined;
  return runKeyed(`trap:${behavior.uuid}`, () => springTrap(behavior, [token], options));
}

/**
 * Spring a trap from a macro or another module: `game.cog.obstacles.springTrap(behaviorUuid, tokenUuids)`. GM only.
 * @param {string} behaviorUuid
 * @param {string[]} tokenUuids
 * @returns {Promise<ChatMessage|null>}
 */
export async function springTrapByUuid(behaviorUuid, tokenUuids) {
  if (!globalThis.game?.user?.isGM) return null;
  const behavior = await behaviorOf(behaviorUuid);
  if (!behavior) return null;
  const tokens = (await Promise.all((Array.isArray(tokenUuids) ? tokenUuids : []).map((uuid) => globalThis.fromUuid?.(uuid)))).filter((t) => t?.actor);
  return tokens.length ? runKeyed(`trap:${behavior.uuid}`, () => springTrap(behavior, tokens)) : null;
}

/**
 * Spring the trap a door or cache is linked to. A trap that is not armed (disarmed, spent, or switched off) stays quiet: only the
 * GM's macro (`springTrapByUuid`) and the disarm card's Spring button can force it.
 * @param {string} behaviorUuid
 * @param {string[]} tokenUuids
 * @returns {Promise<ChatMessage|null>}
 */
export async function springArmedTrapByUuid(behaviorUuid, tokenUuids) {
  const behavior = await behaviorOf(behaviorUuid);
  if (behavior?.system?.state?.armed !== true) return null;
  return springTrapByUuid(behaviorUuid, tokenUuids);
}
