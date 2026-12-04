/**
 * The Move button on a damage card's "Forced movement" line (core pp. 69-70): pushes or pulls the token by the rules, with the
 * forced-movement action: it spends none of the creature's movement, and Foundry stops it at a wall and fires the regions it crosses. A held Evade, an Evade that missed the line's gate and an immovable
 * target are Rule Breaks the clicker confirms; the target's reduction only shortens the distance. The write is the chat-card
 * applier `crawlerForcedMove`: the GM, or the owner of the moved token when no GM is connected, moves the token and records
 * it; a player's click goes to the GM through the relay. The GM re-reads the Evade, the immovable state and the reduction from
 * live data and trusts nothing from the clicker but the confirm, the stop it measured at a wall and the point it picked for a
 * slide, which only shorten or confirm. Foundry stops the move at a wall itself; the client first asks the same question to
 * offer Stop, Through (the GM's Rule Break) or Cancel. A slide is picked on the canvas by the GM or the source's owner.
 */
import { runKeyed } from '../../utils/keyed-queue.mjs';
import { firstScalar } from '../../utils/first-scalar.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { getActiveGM } from '../../utils/gm-relay.mjs';
import { confirmRuleBreak, getRuleBreakMode, RULE_BREAK_MODES } from '../../utils/rule-break.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { FORCED_MOVE_KINDS } from '../../utils/row-kinds/forced-move.mjs';
import { FORCED_MOVE_DEGREES, judgeForcedMove } from '../../utils/damage/forced-move-judge.mjs';
import { findEvadeFor } from '../../utils/attack/evade-link.mjs';
import { evadeFailDegree } from '../../utils/attack/evade-degrees.mjs';
import { parseRollContext } from '../../utils/roll/roll-context.mjs';
import { amazingSourceMessage, amazingSuccessFor } from '../../utils/roll/amazing-success.mjs';
import { collectForcedMoveResist } from '../../utils/roll/damage-modifiers.mjs';
import { hasRuleFlag, RULE_FLAGS } from '../../utils/tag/tag-behaviour.mjs';
import { isTrustedEvade } from '../../documents/actor/evade-aftermath.mjs';
import { targetDamageContexts } from '../../documents/actor/damage-math.mjs';
import { forcedMoveCapFeet } from '../../documents/actor/forced-move-card.mjs';
import { forcedMoveActionReady } from '../../utils/combat/forced-move-action.mjs';
import { clampToReach } from '../../utils/combat/forced-move-path.mjs';
import { forcedMoveDestination, moveTokenForced, wallStop } from '../../documents/actor/forced-move-token.mjs';
import { applyCardEffect, canWriteTarget, isAuthoredByGmOrOwnerOf, registerChatApplier } from '../chat-relay.mjs';
import { forcedMoveKey, getForcedMoves, recordForcedMove, sanitizeReasons } from '../forced-move-records.mjs';

const ACTION = 'crawlerForcedMove';
const KINDS = Object.values(FORCED_MOVE_KINDS);
const MAX_BY_DEGREE_JSON = 1024;
const MAX_ROLL_CONTEXT_JSON = 20000;
const MAX_LABEL = 120;
const MAX_FEET = 9999;

const TEXT = Object.freeze({
  'COG.ForcedMove.NoToken': '{target} has no token here to move.',
  'COG.ForcedMove.NoDirection': 'No direction: drag {target}, or use a slide.',
  'COG.ForcedMove.NoDistance': '{target} is not moved: the reduction takes all of the distance.',
  'COG.ForcedMove.OpenScene': 'Open the scene with {target} to slide it.',
  'COG.ForcedMove.SlideOwner': "Only the GM or {source}'s owner picks where {target} slides.",
  'COG.ForcedMove.NoRoom': 'No room before the wall: drag {target}.',
  'COG.ForcedMove.WallTitle': 'A wall in the way',
  'COG.ForcedMove.WallMessage': 'A wall stops {target} after {feet} ft.',
  'COG.ForcedMove.WallStop': 'Stop at the wall',
  'COG.ForcedMove.WallThrough': 'Through the wall',
  'COG.ForcedMove.WallCancel': 'Cancel',
  'COG.ForcedMove.ThroughWall': 'through a wall',
  'COG.ForcedMove.CouldNotMove': '{target} could not be moved.',
  'COG.ForcedMove.StoppedShort': 'Stopped after {feet} ft.',
  'COG.ForcedMove.NoAction': "Forced movement needs the system's movement action, and another module replaced it.",
  'COG.ForcedMove.AlreadyTitle': 'Move again?',
  'COG.ForcedMove.AlreadyMessage': 'Already moved {feet} ft. Move again?',
  'COG.ForcedMove.ConfirmTitle': 'Forced movement: Rule Break',
  'COG.ForcedMove.ConfirmMessage': 'Move {target} {feet} ft as a Rule Break?',
  'COG.ForcedMove.UntrustedCard': 'This card does not hold up: {target} was not moved.',
  'COG.ForcedMove.AlreadyMoved': '{target} was already moved by this card.',
  'COG.ForcedMove.Refused': 'Rule Breaks are refused in this world: {target} was not moved.',
  'COG.ForcedMove.Changed': 'The situation changed: press Move again.',
  'COG.ForcedMove.BlockEvaded': '{target} evaded the attack.',
  'COG.ForcedMove.BlockGate': "{target}'s Evade was {have}; this move needs {need}.",
  'COG.ForcedMove.BlockGateNone': "This move needs {need}; {target}'s Evade did not fail.",
  'COG.ForcedMove.BlockImmovable': '{target} cannot be forcibly moved (core p. 95).',
  'COG.ForcedMove.DegreeFail': 'a Fail',
  'COG.ForcedMove.DegreeMajor': 'a Major Fail',
  'COG.ForcedMove.DegreeCritical': 'a Natural 1',
  'COG.ForcedMove.NeedFail': 'a Fail or worse',
  'COG.ForcedMove.NeedMajor': 'a Major Fail or worse',
  'COG.ForcedMove.NeedCritical': 'a Natural 1'
});
const text = langText(TEXT);

const HAVE_KEY = Object.freeze({ fail: 'DegreeFail', major_fail: 'DegreeMajor', critical_fail: 'DegreeCritical' });
const NEED_KEY = Object.freeze({ fail: 'NeedFail', major_fail: 'NeedMajor', critical_fail: 'NeedCritical' });

const warn = (message) => globalThis.ui?.notifications?.warn?.(message);

/** `{ fail, major_fail, critical_fail }` of `{ feet, label }|null` from the button's JSON; null when it is not that. */
function parseByDegree(raw) {
  if (typeof raw !== 'string' || raw.length > MAX_BY_DEGREE_JSON) return null;
  let data;
  try { data = JSON.parse(raw); } catch { return null; }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const out = {};
  for (const degree of FORCED_MOVE_DEGREES) {
    const m = data[degree];
    const feet = Math.floor(Number(m?.feet));
    out[degree] = m && Number.isFinite(feet) && feet > 0 ? { feet: Math.min(feet, MAX_FEET), label: String(m.label ?? '').slice(0, MAX_LABEL) } : null;
  }
  return out;
}

/** The button and its card as plain params; runs on the clicking client and on the GM's copy of the card. */
function parseForcedMove(button) {
  const data = button?.dataset ?? {};
  const targetUuid = firstScalar(data.targetUuid, '');
  const kind = firstScalar(data.kind, '');
  const byDegree = parseByDegree(data.byDegree);
  if (!targetUuid || !KINDS.includes(kind) || !byDegree) return null;
  const card = button.closest?.('.cog-damage-card') ?? button.closest?.('.cog-chat-card') ?? null;
  const rollContext = card?.dataset?.rollContext;
  return {
    targetUuid,
    kind,
    byDegree,
    sourceTokenUuid: firstScalar(data.sourceTokenUuid, ''),
    sourceMessageId: firstScalar(card?.dataset?.sourceMessageId, ''),
    attackerUuid: firstScalar(card?.dataset?.attackerUuid, ''),
    rollContext: typeof rollContext === 'string' && rollContext.length <= MAX_ROLL_CONTEXT_JSON ? rollContext : null
  };
}

/**
 * What the clicker confirmed or picked: yes or no to the Rule Break, the reasons shown for it (display only), the feet to a wall
 * the clicker measured, and the centre it picked for a slide. Going through a wall is never kept: only the GM's own click, which
 * does not travel through the relay, may ask for it.
 */
function sanitizeChoice(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = { ruleBreak: raw.ruleBreak === true, again: raw.again === true, reasons: sanitizeReasons(raw.reasons) };
  const stop = typeof raw.stopFeet === 'number' ? Math.floor(raw.stopFeet) : 0;
  if (stop > 0) out.stopFeet = Math.min(stop, MAX_FEET);
  const at = raw.slideTo;
  if (at && typeof at === 'object' && Number.isFinite(at.cx) && Number.isFinite(at.cy)) out.slideTo = { cx: at.cx, cy: at.cy };
  return out;
}

/** A token document from its uuid, or null. */
function tokenDocOf(uuid) {
  if (!uuid) return null;
  let doc;
  try { doc = fromUuidSync(uuid); } catch { return null; }
  return doc?.documentName === 'Token' ? doc : null;
}

/** The target's reduction (Rooted in Place style rows) against the hit's own defence context. */
function resistOf(actor, params) {
  if (!parseRollContext(params.rollContext)) return { feet: 0, labels: [] };
  const attackerActor = resolveActorByUuid(params.attackerUuid);
  const isCrit = Boolean(parseRollContext(params.rollContext).isCrit);
  const amazingOn = !isCrit && amazingSuccessFor(amazingSourceMessage(params.sourceMessageId || null), actor).amazing;
  const { defenseContext } = targetDamageContexts({ targetActor: actor, attackerActor, rollContext: params.rollContext, isCrit, amazingOn, targetRows: [], clickTargets: null, parts: [] });
  return collectForcedMoveResist(actor, defenseContext);
}

/** The target's real state now, judged as the click does: its Evade, immovability and reduction, read live. */
function judgeNow(actor, params) {
  const link = params.sourceMessageId
    ? findEvadeFor(globalThis.game.messages, { attackMessageId: params.sourceMessageId, targetUuid: actor.uuid, isTrusted: isTrustedEvade })
    : null;
  const degree = evadeFailDegree(link);
  const resist = resistOf(actor, params);
  const judged = judgeForcedMove({ byDegree: params.byDegree, degree, immovable: hasRuleFlag(actor, RULE_FLAGS.immovable), resistFeet: resist.feet });
  return { ...judged, degree };
}

/** One plain sentence per block, in the confirm's order. */
function blockLines(judged, name) {
  return judged.blocks.map((block) => {
    if (block === 'evaded') return text('COG.ForcedMove.BlockEvaded', { target: name });
    if (block === 'immovable') return text('COG.ForcedMove.BlockImmovable', { target: name });
    const need = text(`COG.ForcedMove.${NEED_KEY[judged.gateDegree] ?? 'NeedMajor'}`);
    return judged.degree === 'none'
      ? text('COG.ForcedMove.BlockGateNone', { target: name, need })
      : text('COG.ForcedMove.BlockGate', { target: name, have: text(`COG.ForcedMove.${HAVE_KEY[judged.degree] ?? 'DegreeFail'}`), need });
  });
}

/** Where Foundry tested walls for this move: on the writing client when it renders the token's scene, so 'here' for the clicker and 'gm' for a relayed move. */
function wallsTestedBy(tokenDoc, ctx) {
  if (!tokenDoc.object) return 'no';
  const writer = globalThis.game?.user?.id;
  return !ctx?.requester?.id || ctx.requester.id === writer ? 'here' : 'gm';
}

/**
 * The writing client's half: re-judge from live data, move the token and record it. Warns nothing: a refusal comes back as
 * `{ refused }` for the clicking client to show, so a relayed refusal reaches the player and not only the GM.
 */
async function moveOnce(target, params, ctx) {
  const tokenDoc = tokenDocOf(params.targetUuid);
  // The result is keyed by the token's uuid, the one the card button and the relay name.
  const base = { targetUuid: params.targetUuid, targetName: target.name };
  if (!tokenDoc) return { ...base, refused: 'no-token' };
  const actor = tokenDoc.actor ?? target;
  // The card is a player's to write: its attacker must be real, the card its GM's or its owner's, a slide's source token that
  // attacker's, and no move farther than the attacker's own rows allow (forged cards, audit A-B1).
  const attacker = resolveActorByUuid(params.attackerUuid);
  if (!isAuthoredByGmOrOwnerOf(ctx?.message, attacker)) return { ...base, refused: 'untrusted-card' };
  if (params.kind === FORCED_MOVE_KINDS.slide && sourceActorOf(params)?.uuid !== attacker.uuid) return { ...base, refused: 'untrusted-card' };
  // An earlier move by this card moves again only when the clicker answered "Move again?" with yes.
  if (getForcedMoves(ctx?.message)[forcedMoveKey(params.targetUuid, params.kind)] && ctx?.choice?.again !== true) return { ...base, refused: 'already-moved' };
  const judged = judgeNow(actor, params);
  const cap = forcedMoveCapFeet(attacker, params.rollContext, params.kind);
  judged.feet = Math.min(judged.feet, cap);
  if (judged.feet <= 0) return { ...base, refused: 'no-distance' };
  if (judged.blocks.length) {
    if (getRuleBreakMode() === RULE_BREAK_MODES.REFUSE) return { ...base, refused: 'rule-break-refused' };
    if (ctx?.choice?.ruleBreak !== true) return { ...base, refused: 'needs-rule-break' };
  }
  // Through a wall is the GM's own click on the GM's own client; a relayed choice never carries it (sanitizeChoice).
  const through = ctx?.choice?.through === true && ctx.requester?.isGM === true && ctx.requester.id === globalThis.game?.user?.id;
  if (through && getRuleBreakMode() === RULE_BREAK_MODES.REFUSE) return { ...base, refused: 'rule-break-refused' };
  // Foundry tests no walls on a client that does not render the scene: the clicker's own measured stop stands in, and only shortens.
  const stopFeet = !through && !tokenDoc.object ? Math.floor(Number(ctx?.choice?.stopFeet)) || 0 : 0;
  const destination = forcedMoveDestination(tokenDoc, tokenDocOf(params.sourceTokenUuid), { kind: params.kind, feet: judged.feet, slideTo: ctx?.choice?.slideTo, stopFeet });
  if (!destination) return { ...base, refused: 'no-direction' };
  const moved = await moveTokenForced(tokenDoc, destination, { ignoreWalls: through, plannedFeet: destination.feet });
  if (!(moved.feet > 0)) return { ...base, refused: 'move-failed' };
  const blocked = judged.blocks.length > 0;
  const own = blockLines(judged, actor.name);
  const asked = blocked ? [...own, ...(ctx?.choice?.reasons ?? []).filter((r) => !own.includes(r))] : [];
  const passed = through ? [text('COG.ForcedMove.ThroughWall')] : [];
  const stopped = moved.feet < destination.feet ? [text('COG.ForcedMove.StoppedShort', { feet: moved.feet })] : [];
  const ruleBreak = blocked || through;
  await recordForcedMove(ctx?.message, {
    tokenUuid: params.targetUuid, targetName: target.name, kind: params.kind, feet: moved.feet,
    ruleBreak, reasons: sanitizeReasons([...asked, ...passed, ...stopped]),
    wallsTested: stopFeet > 0 ? 'player' : wallsTestedBy(tokenDoc, ctx), userId: ctx?.requester?.id ?? ''
  });
  return { ...base, moved: moved.feet, ruleBreak };
}

/** One move at a time per card, way and token: the "already moved" read and the write cannot interleave with a second press. */
function applyForcedMoveTo(target, params, ctx) {
  return runKeyed(`forced-move:${ctx?.message?.id ?? ''}:${params.targetUuid}:${params.kind}`, () => moveOnce(target, params, ctx));
}

/** The actor of the card's source token (the one a slide belongs to), or null. */
const sourceActorOf = (params) => tokenDocOf(params.sourceTokenUuid)?.actor ?? null;

/**
 * Who may send this move to the GM: the owner of the moved token for a push or pull, the owner of the source for a slide (the
 * source picks where it goes, core p. 70). The GM may always.
 */
function mayRequestForcedMove(user, target, params) {
  if (user?.isGM) return true;
  const owner = params.kind === FORCED_MOVE_KINDS.slide ? sourceActorOf(params) : target;
  return Boolean(owner?.testUserPermission?.(user, 'OWNER'));
}

registerChatApplier(ACTION, {
  parse: parseForcedMove,
  apply: applyForcedMoveTo,
  mayRequest: mayRequestForcedMove,
  // The GM writes; with no GM connected the owner of the moved token does (Apply damage's own rule).
  canApplyLocally: (target) => Boolean(globalThis.game?.user?.isGM) || (!getActiveGM() && canWriteTarget(target)),
  targetPolicy: 'button',
  sanitizeChoice
});

const REFUSAL_TEXT = Object.freeze({
  'no-token': 'COG.ForcedMove.NoToken',
  'no-distance': 'COG.ForcedMove.NoDistance',
  'no-direction': 'COG.ForcedMove.NoDirection',
  'move-failed': 'COG.ForcedMove.CouldNotMove',
  'needs-rule-break': 'COG.ForcedMove.Changed',
  'rule-break-refused': 'COG.ForcedMove.Refused',
  'untrusted-card': 'COG.ForcedMove.UntrustedCard',
  'already-moved': 'COG.ForcedMove.AlreadyMoved'
});

/** A plain yes or no question (not a Rule Break). */
async function confirmPlain({ title, message }) {
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  if (typeof DialogV2?.confirm !== 'function') return false;
  return Boolean(await DialogV2.confirm({ window: { title }, content: `<p>${escapeAttr(message)}</p>`, modal: true }));
}

/**
 * The moved token as a card target. The relay's `button` policy pins the one target to the button's own `data-target-uuid`, which
 * is the token's uuid (a linked actor's own uuid would name every token of it), so the target carries that uuid.
 */
const tokenTarget = (tokenDoc, actor) => ({
  uuid: tokenDoc.uuid,
  name: tokenDoc.name || actor.name,
  isOwner: actor.isOwner,
  testUserPermission: (user, level) => actor.testUserPermission?.(user, level)
});

/** Stop, Through (only when `canThrough`) or Cancel at a wall. A closed dialog is Cancel. */
async function askWall({ name, feet, canThrough }) {
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  if (typeof DialogV2?.wait !== 'function') return 'cancel';
  const buttons = [
    { action: 'stop', label: text('COG.ForcedMove.WallStop'), default: true },
    ...(canThrough ? [{ action: 'through', label: text('COG.ForcedMove.WallThrough') }] : []),
    { action: 'cancel', label: text('COG.ForcedMove.WallCancel') }
  ];
  const answer = await DialogV2.wait({
    window: { title: text('COG.ForcedMove.WallTitle') },
    content: `<p>${escapeAttr(text('COG.ForcedMove.WallMessage', { target: name, feet }))}</p>`,
    buttons,
    modal: true,
    rejectClose: false
  });
  return answer === 'stop' || answer === 'through' ? answer : 'cancel';
}

/** Whether this client can pick a point on the token's own scene. */
function canPickOn(tokenDoc) {
  return typeof globalThis.canvas?.regions?.placeRegion === 'function' && tokenDoc.parent?.id === globalThis.canvas.scene?.id;
}

/**
 * Pick where a slide ends: a circle the size of the token follows the pointer, held within `feet` of the token's centre.
 * @returns {Promise<{ cx: number, cy: number }|null>} the picked centre, or null when the pick was dismissed
 */
async function pickSlide(tokenDoc, feet) {
  const grid = tokenDoc.parent.grid;
  const centre = tokenDoc.getCenterPoint();
  const from = { cx: centre.x, cy: centre.y };
  const reach = feet * (grid.size / grid.distance);
  const radius = (Math.max(Number(tokenDoc.width) || 1, Number(tokenDoc.height) || 1) * grid.size) / 2;
  const placed = await globalThis.canvas.regions.placeRegion(
    { name: tokenDoc.name, shapes: [{ type: 'circle', x: centre.x, y: centre.y, radius }] },
    {
      create: false,
      allowRotation: false,
      // Foundry moves the preview to `position` (snapped) after this runs, so holding the point in reach is all it does.
      onMove: ({ position }) => {
        const held = clampToReach({ cx: position.x, cy: position.y }, from, reach);
        position.x = held.cx;
        position.y = held.cy;
      }
    }
  );
  const shape = placed?.shapes?.[0];
  if (!shape || !Number.isFinite(Number(shape.x)) || !Number.isFinite(Number(shape.y))) return null;
  return clampToReach({ cx: Number(shape.x), cy: Number(shape.y) }, from, reach);
}

/** The click: guard, judge, confirm every block once, find a wall, then hand the move to the writing client. */
async function forcedMoveFlow(button, message) {
  const params = parseForcedMove(button);
  if (!params) return;
  const tokenDoc = tokenDocOf(params.targetUuid);
  const actor = tokenDoc?.actor ?? null;
  if (!tokenDoc || !actor) { warn(text('COG.ForcedMove.NoToken', { target: tokenDoc?.name ?? '' })); return; }
  const name = tokenDoc.name || actor.name;
  const slide = params.kind === FORCED_MOVE_KINDS.slide;
  const target = tokenTarget(tokenDoc, actor);
  if (!mayRequestForcedMove(globalThis.game?.user, target, params)) {
    // A slide belongs to the source's owner; for the rest, no dialogs: the relay's own warning says who may
    if (slide) warn(text('COG.ForcedMove.SlideOwner', { source: sourceActorOf(params)?.name ?? '', target: name }));
    else await applyCardEffect(ACTION, { message, button, params, targets: [target] });
    return;
  }
  if (slide && !canPickOn(tokenDoc)) { warn(text('COG.ForcedMove.OpenScene', { target: name })); return; }

  const judged = judgeNow(actor, params);
  if (judged.feet <= 0) { warn(text('COG.ForcedMove.NoDistance', { target: name })); return; }
  const sourceDoc = tokenDocOf(params.sourceTokenUuid);
  if (!slide && !forcedMoveDestination(tokenDoc, sourceDoc, { kind: params.kind, feet: judged.feet })) {
    warn(text('COG.ForcedMove.NoDirection', { target: name }));
    return;
  }
  const earlier = getForcedMoves(message)[forcedMoveKey(params.targetUuid, params.kind)];
  if (earlier && !await confirmPlain({ title: text('COG.ForcedMove.AlreadyTitle'), message: text('COG.ForcedMove.AlreadyMessage', { feet: earlier.feet }) })) return;

  const choice = { ruleBreak: false, reasons: [], ...(earlier ? { again: true } : {}) };
  if (judged.blocks.length) {
    const lines = blockLines(judged, name);
    const res = await confirmRuleBreak({
      title: text('COG.ForcedMove.ConfirmTitle'),
      message: text('COG.ForcedMove.ConfirmMessage', { target: name, feet: judged.feet }),
      reason: lines.join(' '),
      detailLines: lines
    });
    if (!res.confirmed) {
      if (res.refusal === 'policy') warn(text('COG.ForcedMove.Refused', { target: name }));
      return;
    }
    choice.ruleBreak = true;
    choice.reasons = sanitizeReasons(lines);
  }
  if (slide) {
    const picked = await pickSlide(tokenDoc, judged.feet);
    if (!picked) return;
    choice.slideTo = picked;
  }
  const destination = forcedMoveDestination(tokenDoc, sourceDoc, { kind: params.kind, feet: judged.feet, slideTo: choice.slideTo });
  if (!destination) { warn(text(slide ? 'COG.ForcedMove.CouldNotMove' : 'COG.ForcedMove.NoDirection', { target: name })); return; }

  // Foundry will stop the move at a wall without a word: ask first, where this client renders the scene to know.
  const wall = wallStop(tokenDoc, destination);
  if (wall?.constrained) {
    if (!wall.stop) { warn(text('COG.ForcedMove.NoRoom', { target: name })); return; }
    const canThrough = Boolean(globalThis.game?.user?.isGM) && getRuleBreakMode() !== RULE_BREAK_MODES.REFUSE;
    const answer = await askWall({ name, feet: wall.stopFeet, canThrough });
    if (answer === 'cancel') return;
    if (answer === 'through') choice.through = true;
    else if (wall.stopFeet > 0) choice.stopFeet = wall.stopFeet;
  }
  const { results } = await applyCardEffect(ACTION, { message, button, params, targets: [target], choice });
  const refused = results[0]?.refused;
  if (refused) warn(text(REFUSAL_TEXT[refused] ?? 'COG.ForcedMove.CouldNotMove', { target: name }));
}

/**
 * @param {Event} event
 * @param {HTMLElement} button the Move button
 * @param {ChatMessage} message the damage card
 */
export async function handleForcedMove(event, button, message) {
  if (!forcedMoveActionReady()) { warn(text('COG.ForcedMove.NoAction')); return; }
  // A second press waits for the first, then reads the record it left and asks "Move again?" (a double click moves once).
  const { targetUuid = '', kind = '' } = button?.dataset ?? {};
  await runKeyed(`forced-move-click:${message?.id ?? ''}:${targetUuid}:${kind}`, () => forcedMoveFlow(button, message));
}
