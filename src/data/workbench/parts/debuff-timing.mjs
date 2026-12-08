/**
 * src/data/workbench/parts/debuff-timing.mjs
 * How a debuff ends (10.60 section 6.1, group `timing`): the light it deals its damage in (`lightGate`), the debuffs that cure
 * it (`curedBy`), and its escape (`escape`: a check or the Step). Each writes a field the debuff sheet already writes. A debuff has
 * one escape, so adding the other kind replaces the first and says so.
 */
import { getPath } from '../../../utils/set-path.mjs';
import { conditionTagId, debuffIdentifier } from '../../../utils/identifier.mjs';
import { LIGHT_GATES } from '../../../utils/attack/situation-marks.mjs';
import { knownLightGate } from '../../../utils/effects/light-gate-state.mjs';
import { DEBUFF_ESCAPE_DIFFICULTIES } from '../../../models/items/debuff-model.mjs';
import { registerWorkbenchPart } from '../registry.mjs';

/** The light a new light gate asks for: darkness (the sheet's "Only while in" select lists Anywhere first, so a gate is a choice). */
const LIGHT_GATE_START = 'dark';

/** What a new escape check is: a Dex check against the Stat Check Difficulty. */
const ESCAPE_CHECK_START = Object.freeze({ mode: 'check', stats: ['dex'], difficulty: 'stat' });

const ESCAPE_CHECK = 'check';
const ESCAPE_STEP = 'step';
const NO_ESCAPE = '';

/** The drawing of each light: a bulb for the lit ones, a moon for darkness. */
const GATE_MARK = Object.freeze({ bright: 'bulb', lit: 'bulb', dark: 'moon' });

registerWorkbenchPart({
  id: 'light-gate',
  group: 'timing',
  createTypes: ['debuff'],
  labelKey: 'COG.Workbench.Part.LightGate.Label',
  hintKey: 'COG.Workbench.Part.LightGate.Hint',
  slot: 'tip',
  mark: { kind: 'bulb', colour: 'gold' },
  nameWordKey: 'COG.Workbench.NameWord.LightGate',
  blanks: ['lightGate'],
  // The blank is the field itself; a value that is not a gate is not written.
  blankValue: (system, place, key) => (key === 'lightGate' ? (knownLightGate({ system }) || '') : undefined),
  setBlank: (system, place, key, value) => (key === 'lightGate' ? { [place]: Object.hasOwn(LIGHT_GATES, value) ? value : LIGHT_GATE_START } : undefined),
  add: (system) => ({ 'system.lightGate': knownLightGate({ system }) || LIGHT_GATE_START }),
  addNote: (system) => (knownLightGate({ system }) ? 'COG.Workbench.Note.OneField' : ''),
  find: (system) => {
    const gate = knownLightGate({ system });
    return gate ? [{ path: 'system.lightGate', markKind: GATE_MARK[gate] ?? 'bulb' }] : [];
  },
  remove: () => ({ 'system.lightGate': '' })
});

/** The buckets of a `curedBy` query a tag is a cure in (`none` is the sheet's "unless", not a cure). */
const CURE_BUCKETS = Object.freeze(['all', 'any']);

/** The query as stored, with every bucket present. */
function queryOf(system) {
  const stored = system?.curedBy ?? {};
  return { all: [...(stored.all ?? [])], any: [...(stored.any ?? [])], none: [...(stored.none ?? [])] };
}

/** `system.curedBy.<bucket>.<index>` split, or null. */
function cureAt(place) {
  const [, root, bucket, index] = String(place ?? '').split('.');
  return root === 'curedBy' && CURE_BUCKETS.includes(bucket) && Number.isInteger(Number(index)) ? { bucket, index: Number(index) } : null;
}

/** The update for a query: an emptied one is `null` (the schema's "never"). */
const queryUpdate = (query) => ({ 'system.curedBy': query.all.length || query.any.length || query.none.length ? query : null });

registerWorkbenchPart({
  id: 'cured-by',
  group: 'timing',
  createTypes: ['debuff'],
  labelKey: 'COG.Workbench.Part.CuredBy.Label',
  hintKey: 'COG.Workbench.Part.CuredBy.Hint',
  slot: 'grip',
  mark: { kind: 'key', colour: 'neutral' },
  blanks: ['debuff'],
  blankValue: (system, place, key) => {
    const at = cureAt(place);
    return key === 'debuff' && at ? debuffIdentifier(queryOf(system)[at.bucket][at.index]) : undefined;
  },
  setBlank: (system, place, key, value) => {
    const at = cureAt(place);
    if (key !== 'debuff' || !at) return undefined;
    const query = queryOf(system);
    query[at.bucket][at.index] = conditionTagId(value);
    return queryUpdate(query);
  },
  // The first debuff of the world (`ctx.debuffs`, the pick list): nothing is written when the world has none.
  add: (system, ctx) => {
    const first = ctx?.debuffs?.[0]?.value;
    if (!first) return {};
    const query = queryOf(system);
    query.any.push(conditionTagId(first));
    return queryUpdate(query);
  },
  addNote: (system, ctx) => (ctx?.debuffs?.[0]?.value ? '' : 'COG.Workbench.Note.NoDebuffToPick'),
  find: (system) => CURE_BUCKETS.flatMap((bucket) => queryOf(system)[bucket].map((tag, index) => ({ path: `system.curedBy.${bucket}.${index}` }))),
  remove: (system, path) => {
    const at = cureAt(path);
    const query = queryOf(system);
    if (at) query[at.bucket] = query[at.bucket].filter((tag, index) => index !== at.index);
    return queryUpdate(query);
  }
});

/** The escape the draft has, or ''. */
const escapeMode = (system) => String(system?.escape?.mode ?? NO_ESCAPE);

/** The note a second escape carries: a debuff has one. */
const escapeNote = (kind) => (system) => (escapeMode(system) && escapeMode(system) !== kind ? 'COG.Workbench.Note.OneEscape' : '');

/** The blank values of an escape check: its Stat (the first of `stats`) and its Difficulty. */
const escapeCheckBlanks = {
  blankValue: (system, place, key) => {
    if (key === 'stat') return system?.escape?.stats?.[0] ?? '';
    if (key === 'escapeDifficulty') return getPath({ system }, 'system.escape.difficulty') ?? '';
    return undefined;
  },
  setBlank: (system, place, key, value) => {
    if (key === 'stat') return { 'system.escape.stats': [value] };
    if (key === 'escapeDifficulty') return { 'system.escape.difficulty': DEBUFF_ESCAPE_DIFFICULTIES.includes(value) ? value : ESCAPE_CHECK_START.difficulty };
    return undefined;
  }
};

registerWorkbenchPart({
  id: 'escape-check',
  group: 'timing',
  createTypes: ['debuff'],
  labelKey: 'COG.Workbench.Part.EscapeCheck.Label',
  hintKey: 'COG.Workbench.Part.EscapeCheck.Hint',
  slot: 'grip',
  mark: { kind: 'key', colour: 'gold' },
  blanks: ['stat', 'escapeDifficulty'],
  ...escapeCheckBlanks,
  // The mode, Stat and Difficulty only: a Skill or foe's Stat the sheet set stays.
  add: (system) => ({
    'system.escape.mode': ESCAPE_CHECK_START.mode,
    'system.escape.stats': system?.escape?.stats?.length && escapeMode(system) === ESCAPE_CHECK ? system.escape.stats : [...ESCAPE_CHECK_START.stats],
    'system.escape.difficulty': escapeMode(system) === ESCAPE_CHECK ? system.escape.difficulty : ESCAPE_CHECK_START.difficulty
  }),
  addNote: escapeNote(ESCAPE_CHECK),
  find: (system) => (escapeMode(system) === ESCAPE_CHECK ? [{ path: 'system.escape' }] : []),
  remove: () => ({ 'system.escape.mode': NO_ESCAPE })
});

registerWorkbenchPart({
  id: 'escape-step',
  group: 'timing',
  createTypes: ['debuff'],
  labelKey: 'COG.Workbench.Part.EscapeStep.Label',
  hintKey: 'COG.Workbench.Part.EscapeStep.Hint',
  slot: 'grip',
  mark: { kind: 'key', colour: 'neutral' },
  add: () => ({ 'system.escape.mode': ESCAPE_STEP }),
  addNote: escapeNote(ESCAPE_STEP),
  find: (system) => (escapeMode(system) === ESCAPE_STEP ? [{ path: 'system.escape' }] : []),
  remove: () => ({ 'system.escape.mode': NO_ESCAPE })
});
