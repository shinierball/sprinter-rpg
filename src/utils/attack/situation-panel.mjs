/**
 * What the GM's attack-situations window shows (pure data, no DOM): the situation lines the GM can set, how a scene and
 * the controlled tokens stand on each (off, on, or mixed across tokens), and every mark in force. Writes are not here:
 * the window calls `setMark` / `clearMark` / `clearMarks` in `situation-marks.mjs`. Core rulebook p. 83: the GM and the
 * player decide the modifiers; pp. 84-85: cover, darkness, weather, ground, high ground and unseen parties.
 */
import { MARK_KINDS, MARK_LIFETIMES, SITUATION_SIDES, DETECTED_ONLY } from '../../data/rules/attack-situation-rules.mjs';
import { STOCK_SITUATIONS } from '../../data/tag-vocabulary.mjs';
import { getTagDefinition } from '../../data/tag-definitions.mjs';
import { RULE_FLAGS, tagsWithFlag, getTagBehaviour } from '../tag/tag-behaviour.mjs';
import { marksInForce, defaultLifetime } from './situation-marks.mjs';
import { attackText } from './attack-text.mjs';

const BAND_KEYS = Object.freeze({ bright: 'Bright', dim: 'Dim', dark: 'Dark' });
/** The lines the Unseen and Light controls already cover, so a tag line for them would say the same thing twice. */
const COVERED_BY_KIND = Object.freeze([STOCK_SITUATIONS.darkness, STOCK_SITUATIONS.dimLight, STOCK_SITUATIONS.unseenAttacker, STOCK_SITUATIONS.unseenTarget]);
const SITUATION_PREFIX = 'situation.';

const W = (key, data) => attackText(`COG.AttackSituation.Window.${key}`, data);
const tagLabel = (tag) => getTagDefinition(tag)?.label ?? tag;

/** The key a line is picked and written by: a tag mark by its tag, the other kinds by kind. */
export const lineKey = (kind, tag) => (kind === MARK_KINDS.tag ? `tag:${tag}` : kind);

/** The mark of this kind (and tag) in force on a document, or undefined. */
export function markFor(doc, kind, tag, now) {
  return marksInForce(doc, now).find((m) => m.kind === kind && (kind !== MARK_KINDS.tag || m.tag === tag));
}

/** Every situation tag the GM can set as a tag mark: universal, in the situation namespace, not read from sizes and positions, not covered by Unseen or Light. Sorted by label. */
function settableSituations() {
  return [...tagsWithFlag(RULE_FLAGS.universal)]
    .filter((tag) => tag.startsWith(SITUATION_PREFIX) && !DETECTED_ONLY.includes(tag) && !COVERED_BY_KIND.includes(tag) && Object.keys(getTagBehaviour(tag)?.rows ?? {}).length > 0)
    .map((tag) => ({ tag, label: tagLabel(tag), side: SITUATION_SIDES[tag] ?? 'target' }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

const lifetimeOptions = (values, selected) => values.map((value) => ({ value, label: W(`Until.${value}`), selected: value === selected }));
const SCENE_LIFETIMES = Object.freeze([MARK_LIFETIMES.cleared, MARK_LIFETIMES.round, MARK_LIFETIMES.combat]);
const TOKEN_LIFETIMES = Object.freeze([MARK_LIFETIMES.moved, MARK_LIFETIMES.round, MARK_LIFETIMES.combat, MARK_LIFETIMES.cleared]);

/** One line over a set of documents: its state, the lifetime shown (the GM's pick, else the marks' shared one, else the default) and its options. */
function lineOver(docs, scope, kind, tag, picked, now) {
  const marks = docs.map((d) => markFor(d, kind, tag, now));
  const set = marks.filter(Boolean);
  const state = set.length === 0 ? 'off' : set.length === docs.length ? 'on' : 'mixed';
  const shared = set.length && set.every((m) => m.until === set[0].until) ? set[0].until : null;
  const until = picked[`${scope}:${lineKey(kind, tag)}`] ?? shared ?? defaultLifetime(docs[0], kind);
  return {
    scope, kind, tag: tag ?? '', state, checked: state === 'on', mixed: state === 'mixed',
    until, lifetimes: lifetimeOptions(scope === 'scene' ? SCENE_LIFETIMES : TOKEN_LIFETIMES, until)
  };
}

function lightOver(docs, scope, picked, now) {
  const line = lineOver(docs, scope, MARK_KINDS.light, undefined, picked, now);
  const bands = docs.map((d) => markFor(d, MARK_KINDS.light, undefined, now)?.band ?? '');
  const value = bands.every((b) => b === bands[0]) ? bands[0] : 'mixed';
  const options = [{ value: '', label: W('Light.Map') }, ...Object.entries(BAND_KEYS).map(([band, key]) => ({ value: band, label: W(`Light.${key}`) }))];
  if (value === 'mixed') options.push({ value: 'mixed', label: W('Light.Mixed') });
  return { ...line, value, options: options.map((o) => ({ ...o, selected: o.value === value })) };
}

/** The words for one mark: its tag's label, "Unseen", or "Light: <band>". */
export const markLabel = (m) => (m.kind === MARK_KINDS.tag ? tagLabel(m.tag) : m.kind === MARK_KINDS.unseen ? W('Unseen') : W('Light.Row', { band: W(`Light.${BAND_KEYS[m.band]}`) }));

function inForceList(scene, now) {
  const rows = [];
  const add = (doc, id, name) => {
    for (const m of marksInForce(doc, now)) {
      const label = markLabel(m);
      rows.push({ docId: id, name, kind: m.kind, tag: m.tag ?? '', label, until: W(`Until.${m.until}`) });
    }
  };
  if (scene) add(scene, 'scene', scene.name ?? '');
  for (const t of scene?.tokens ?? []) add(t, t.id, t.name ?? '');
  return rows;
}

/**
 * The window's data.
 * @param {{ scene: object|null, tokens?: object[], picked?: Record<string, string>, now?: object }} spec
 *   `tokens` are TokenDocuments; `picked` the lifetimes the GM chose, by `<scope>:<lineKey>`
 */
export function situationPanel({ scene, tokens = [], picked = {}, now } = {}) {
  const settable = settableSituations();
  const sceneSection = scene ? {
    name: scene.name ?? '',
    lines: settable.map((s) => ({ ...s, ...lineOver([scene], 'scene', MARK_KINDS.tag, s.tag, picked, now), tip: W('Tip.Scene') })),
    light: lightOver([scene], 'scene', picked, now)
  } : null;
  const tokenSection = tokens.length ? {
    count: tokens.length,
    lines: settable.map((s) => ({
      ...s, ...lineOver(tokens, 'tokens', MARK_KINDS.tag, s.tag, picked, now),
      label: W(s.side === 'attacker' ? 'ItsAttacks' : 'AgainstIt', { label: s.label }),
      tip: W(s.side === 'attacker' ? 'Tip.Attacker' : 'Tip.Target')
    })),
    unseen: { label: W('Unseen'), tip: W('Tip.Unseen'), ...lineOver(tokens, 'tokens', MARK_KINDS.unseen, undefined, picked, now) },
    light: lightOver(tokens, 'tokens', picked, now)
  } : null;
  return { scene: sceneSection, tokens: tokenSection, inForce: inForceList(scene, now) };
}
