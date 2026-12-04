/**
 * The attack situations the GM sets on a token or a scene (cover, higher ground, Unseen, a light band, weather).
 * A mark is stored as a list in one system flag on the TokenDocument or Scene; this module is the only place that spells
 * the flag. A mark lapses by its lifetime (moved, round, combat, cleared) and is judged on every read, so no hook writes.
 * `gmFacts` is the pure part `attack-facts.mjs` folds into an attack's facts. Core rulebook p. 83: the player and the GM
 * decide the modifiers together; pp. 84-85: cover, darkness, weather, ground, high ground and unseen parties.
 */
import { SITUATION_SIDES, DETECTED_ONLY, MARK_LIFETIMES, MARK_KINDS } from '../../data/rules/attack-situation-rules.mjs';
import { readFlag, writeFlag, clearFlag } from '../flags.mjs';
import { attackText } from './attack-text.mjs';
import { lightBandAt } from './scene-light.mjs';

/** The flag key (on a TokenDocument and on a Scene). Nothing else spells it. */
const SITUATION_MARKS_FLAG = 'attackSituations';

const BANDS = Object.freeze(['bright', 'dim', 'dark']);
const SITUATION_PREFIX = 'situation.';

/**
 * @typedef {{ id: string, kind: 'tag'|'unseen'|'light', tag?: string, band?: 'bright'|'dim'|'dark',
 *   until: 'moved'|'round'|'combat'|'cleared', at?: { x: number, y: number, elevation: number }|null,
 *   combatId?: string, round?: number, setAt: number, by: string }} SituationMark
 */

const isLifetime = (v) => Object.values(MARK_LIFETIMES).includes(v);
const isKind = (v) => Object.values(MARK_KINDS).includes(v);
/** One mark per kind, and per tag for a tag mark: this is the id a write replaces or clears. */
const keyOf = ({ kind, tag }) => (kind === MARK_KINDS.tag ? `${kind}:${tag}` : kind);

/** Stored list to clean marks (Principle 4): a non-array, an unknown kind or lifetime, a tag mark without a situation id, or a light mark without a band is dropped. */
function sanitizeMarks(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const m of raw) {
    if (!m || typeof m !== 'object' || !isKind(m.kind) || !isLifetime(m.until)) continue;
    if (m.kind === MARK_KINDS.tag && !(typeof m.tag === 'string' && m.tag.startsWith(SITUATION_PREFIX))) continue;
    if (m.kind === MARK_KINDS.light && !BANDS.includes(m.band)) continue;
    const at = m.at && [m.at.x, m.at.y].every(Number.isFinite) ? { x: m.at.x, y: m.at.y, elevation: Number(m.at.elevation) || 0 } : null;
    out.push({
      id: typeof m.id === 'string' && m.id ? m.id : keyOf(m),
      kind: m.kind,
      ...(m.kind === MARK_KINDS.tag ? { tag: m.tag } : {}),
      ...(m.kind === MARK_KINDS.light ? { band: m.band } : {}),
      until: m.until,
      at,
      ...(typeof m.combatId === 'string' ? { combatId: m.combatId } : {}),
      ...(Number.isFinite(m.round) ? { round: m.round } : {}),
      setAt: Number(m.setAt) || 0,
      by: typeof m.by === 'string' ? m.by : ''
    });
  }
  return out;
}

const isScene = (doc) => doc?.documentName === 'Scene';

/** A TokenDocument, Token or Scene (or the UUID of a document), as the document; null when it cannot be found. */
function resolveDoc(ref) {
  if (typeof ref === 'string') {
    try { return globalThis.fromUuidSync?.(ref) ?? null; } catch { return null; }
  }
  return ref?.document ?? ref ?? null;
}

/** Is this mark in force now? Pure: `token` is the TokenDocument (null for a scene mark); `combat` the active combat, `combats` looks one up by id. */
function markInForce(mark, { token = null, combat = null, combats = null } = {}) {
  switch (mark.until) {
    case MARK_LIFETIMES.cleared: return true;
    case MARK_LIFETIMES.moved: {
      if (!token || !mark.at) return false;
      return token.x === mark.at.x && token.y === mark.at.y && (Number(token.elevation) || 0) === mark.at.elevation;
    }
    case MARK_LIFETIMES.round: return Boolean(combat) && combat.id === mark.combatId && combat.round === mark.round;
    case MARK_LIFETIMES.combat: return Boolean(mark.combatId) && (combats?.get ? Boolean(combats.get(mark.combatId)) : combat?.id === mark.combatId);
    default: return false;
  }
}

const currentCombat = () => ({ combat: globalThis.game?.combat ?? null, combats: globalThis.game?.combats ?? null });

/** The marks in force on a document (a Token, TokenDocument, Scene, or a UUID). */
export function marksInForce(ref, now = currentCombat()) {
  const doc = resolveDoc(ref);
  if (!doc) return [];
  const token = isScene(doc) ? null : doc;
  return sanitizeMarks(readFlag(doc, SITUATION_MARKS_FLAG)).filter((m) => markInForce(m, { ...now, token }));
}

/** Does an update (`changes`, as `updateToken` / `updateScene` hand it) touch a document's marks: the flag itself (set or removed), or a position a `moved` mark is judged by? */
export function changesMarks(changes) {
  if (!changes || typeof changes !== 'object') return false;
  if (readFlag(changes, SITUATION_MARKS_FLAG) !== undefined || readFlag(changes, `-=${SITUATION_MARKS_FLAG}`) !== undefined) return true;
  return ['x', 'y', 'elevation'].some((k) => k in changes);
}

const isGM = () => globalThis.game?.user?.isGM === true;

function refuse(key) {
  globalThis.ui?.notifications?.warn?.(attackText(key));
  return false;
}

/** The lifetime a mark gets when the GM does not pick one (Unseen and scene marks last until cleared; the rest until the token moves). */
export function defaultLifetime(doc, kind) {
  return isScene(doc) || kind === MARK_KINDS.unseen ? MARK_LIFETIMES.cleared : MARK_LIFETIMES.moved;
}

/**
 * GM write: add or replace a mark (one per kind and tag; a light mark replaces the light mark), stamping its position or
 * combat; lapsed marks are pruned. A refused write (not the GM, a tag the GM cannot set) warns and returns false.
 * @param {object|string} ref a TokenDocument, Token or Scene, or a UUID
 * @param {{ kind?: string, tag?: string, band?: string, until?: string }} spec `kind` defaults to 'tag'
 * @param {{ combat?: object }} [opts]
 * @returns {Promise<boolean>}
 */
export async function setMark(ref, { kind = MARK_KINDS.tag, tag, band, until } = {}, { combat = globalThis.game?.combat ?? null } = {}) {
  if (!isGM()) return refuse('COG.AttackSituation.GmOnly');
  const doc = resolveDoc(ref);
  if (!doc || !isKind(kind)) return false;
  if (kind === MARK_KINDS.tag && !(typeof tag === 'string' && tag.startsWith(SITUATION_PREFIX) && !DETECTED_ONLY.includes(tag))) return refuse('COG.AttackSituation.NotSettable');
  if (kind === MARK_KINDS.light && !BANDS.includes(band)) return false;
  let lifetime = isLifetime(until) ? until : defaultLifetime(doc, kind);
  // Only a token's position can end a mark by moving; a round or combat needs one to run
  if (isScene(doc) && lifetime === MARK_LIFETIMES.moved) lifetime = MARK_LIFETIMES.cleared;
  if ((lifetime === MARK_LIFETIMES.round || lifetime === MARK_LIFETIMES.combat) && !combat) lifetime = MARK_LIFETIMES.cleared;
  const mark = {
    kind,
    ...(kind === MARK_KINDS.tag ? { tag } : {}),
    ...(kind === MARK_KINDS.light ? { band } : {}),
    until: lifetime,
    ...(lifetime === MARK_LIFETIMES.moved ? { at: { x: doc.x, y: doc.y, elevation: Number(doc.elevation) || 0 } } : {}),
    ...(lifetime === MARK_LIFETIMES.round || lifetime === MARK_LIFETIMES.combat ? { combatId: combat.id } : {}),
    ...(lifetime === MARK_LIFETIMES.round ? { round: combat.round } : {}),
    setAt: Date.now(),
    by: String(globalThis.game?.user?.id ?? '')
  };
  mark.id = keyOf(mark);
  const kept = marksInForce(doc, { combat, combats: globalThis.game?.combats ?? null }).filter((m) => m.id !== mark.id);
  await writeFlag(doc, SITUATION_MARKS_FLAG, [...kept, ...sanitizeMarks([mark])]);
  return true;
}

/** GM write: remove one mark by kind and tag. Lapsed marks are pruned in the same write. */
export async function clearMark(ref, { kind = MARK_KINDS.tag, tag } = {}) {
  if (!isGM()) return refuse('COG.AttackSituation.GmOnly');
  const doc = resolveDoc(ref);
  if (!doc) return false;
  const id = keyOf({ kind, tag });
  await writeFlag(doc, SITUATION_MARKS_FLAG, marksInForce(doc).filter((m) => m.id !== id));
  return true;
}

/** GM write: remove every mark on a document. */
export async function clearMarks(ref) {
  if (!isGM()) return refuse('COG.AttackSituation.GmOnly');
  const doc = resolveDoc(ref);
  if (!doc) return false;
  await clearFlag(doc, SITUATION_MARKS_FLAG);
  return true;
}

const sideOf = (tag) => SITUATION_SIDES[tag] ?? 'target';

/**
 * The GM's part of one attack's facts (pure). Scene marks apply to every attack; a token tag mark is read on the side the
 * rules put it (p. 85: the environment is on the target, high ground on the attacker), Unseen on the token's own side, and
 * a light mark on the first target (its own mark before the scene's).
 * @param {{ scene?: object|null, attackerToken?: object|null, targetToken?: object|null, now?: object }} ctx tokens are documents (or placeables)
 * @returns {{ gmSet: Map<string, { on: 'scene'|'target'|'attacker' }>, light: string|null, lightOn: 'target'|'scene'|null, attackerUnseen: boolean, targetUnseen: boolean }}
 */
export function gmFacts({ scene = null, attackerToken = null, targetToken = null, now = currentCombat() } = {}) {
  const gmSet = new Map();
  const settable = (m) => m.kind === MARK_KINDS.tag && !DETECTED_ONLY.includes(m.tag);
  for (const m of marksInForce(scene, now)) if (settable(m)) gmSet.set(m.tag, { on: 'scene' });
  const attackerMarks = marksInForce(attackerToken, now);
  const targetMarks = marksInForce(targetToken, now);
  for (const m of attackerMarks) if (settable(m) && sideOf(m.tag) === 'attacker') gmSet.set(m.tag, { on: 'attacker' });
  for (const m of targetMarks) if (settable(m) && sideOf(m.tag) === 'target') gmSet.set(m.tag, { on: 'target' });
  const onTarget = targetMarks.find((m) => m.kind === MARK_KINDS.light);
  const onScene = marksInForce(scene, now).find((m) => m.kind === MARK_KINDS.light);
  const lightMark = onTarget ?? onScene ?? null;
  return {
    gmSet,
    light: lightMark?.band ?? null,
    lightOn: lightMark ? (onTarget ? 'target' : 'scene') : null,
    attackerUnseen: attackerMarks.some((m) => m.kind === MARK_KINDS.unseen),
    targetUnseen: targetMarks.some((m) => m.kind === MARK_KINDS.unseen)
  };
}

/**
 * The light gates an effect can carry (`''` is none): each lists the bands (p. 69) in which the effect works. `bright` is the
 * "direct light" reading, `lit` is bright or dim, `dark` is darkness only.
 */
export const LIGHT_GATES = Object.freeze({
  bright: Object.freeze(['bright']),
  lit: Object.freeze(['bright', 'dim']),
  dark: Object.freeze(['dark'])
});

/**
 * The band a token stands in: the light the GM has set on the token (else its scene), else what the map's lighting says.
 * One reader for every effect of light. Null when neither can say.
 * @param {object} token a TokenDocument or Token
 * @param {{ detect?: (token: object) => 'bright'|'dim'|'dark'|null }} [readers] `detect` replaces the map reader in tests
 * @returns {'bright'|'dim'|'dark'|null}
 */
export function tokenLightBand(token, { detect = lightBandAt } = {}) {
  if (!token) return null;
  return gmFacts({ scene: token.parent, targetToken: token }).light ?? detect(token.object ?? token);
}

/** Whether an effect with this light gate works in this band. No gate, an unknown gate or an unknown band (null) leaves it working. */
export function lightGateOpen(gate, band) {
  const bands = LIGHT_GATES[gate];
  return !bands || !band || bands.includes(band);
}
