/**
 * src/data/workbench/parts/on-hit.mjs
 * The on-hit families, one part per debuff the world has (`ctx.debuffs`, `[{ value, label }]`, so a homebrew debuff is offered
 * with no code):
 * - `on-hit.<debuff>`: the debuff lands on a hit. Its moment (a blank beside its sentence) is any hit (`onHit.debuffs`), a
 *   failed Evade (`onHit.evadeFail.debuffs`) or a Critical Hit (`onHit.crit.debuffs`). The model gives a weapon one Evade
 *   threshold (`onHit.evadeFail.degree`) for all its Evade-failure debuffs, so none is written here.
 * - `amazing-success.<debuff>`: an `asTriggers` row of type `debuff`. One per item by rule; a second is added with a note and
 *   its row records the Rule Break (Directive 2), never refused.
 */
import { getPath } from '../../../utils/set-path.mjs';
import { asTriggerCount } from '../../../utils/roll/amazing-success.mjs';
import { WEAPON_CAPABLE_TYPES } from '../../../utils/document-types.mjs';
import { registerWorkbenchFamily } from '../registry.mjs';

/** The start of every on-hit part's id (`on-hit.burned`). */
const ON_HIT_PART_PREFIX = 'on-hit.';

/** The moments an on-hit debuff can land at, each the list it is stored in. */
export const ON_HIT_MOMENTS = Object.freeze([
  { id: 'hit', path: 'system.onHit.debuffs' },
  { id: 'evadeFail', path: 'system.onHit.evadeFail.debuffs' },
  { id: 'crit', path: 'system.onHit.crit.debuffs' }
]);

/** The note the window shows when a second Amazing Success trigger is added. */
const SECOND_AS_NOTE = 'COG.Workbench.Note.SecondAmazingSuccess';

/** The list a draft holds at a dotted `system.` path (a copy; empty when it holds none). */
function listAt(system, path) {
  const here = getPath({ system }, path);
  return Array.isArray(here) ? [...here] : [];
}

const momentAt = (path) => ON_HIT_MOMENTS.find((moment) => moment.path === path);

/** @returns {object} the on-hit part for one debuff */
function onHitPart({ value, label }) {
  const hit = ON_HIT_MOMENTS[0];
  const stored = (system, moment) => listAt(system, moment.path);
  return {
    id: `${ON_HIT_PART_PREFIX}${value}`,
    group: 'onHit',
    createTypes: ['weapon', 'spell', 'skill', 'attack'],
    labelKey: 'COG.Workbench.Part.OnHit.Label',
    labelData: { name: label },
    hintKey: 'COG.Workbench.Part.OnHit.Hint',
    slot: 'tip',
    mark: { kind: 'burst', colour: 'neutral', offset: [0, -34] },
    blanks: ['moment'],
    // Dropped on a zone that takes a debuff (the aura), it gives this one.
    offers: { debuff: { id: value, name: label } },
    add: (system) => {
      const list = stored(system, hit);
      return { [hit.path]: list.includes(value) ? list : [...list, value] };
    },
    find: (system) => ON_HIT_MOMENTS.filter((moment) => stored(system, moment).includes(value)).map((moment) => ({ path: moment.path })),
    // The moment is which list the debuff sits in, so it is read and written by the part, not as a field.
    blankValue: (system, place, key) => (key === 'moment' ? momentAt(place)?.id ?? '' : undefined),
    setBlank: (system, place, key, to) => {
      if (key !== 'moment') return undefined;
      const target = ON_HIT_MOMENTS.find((moment) => moment.id === to);
      if (!target || target.path === place) return {};
      const update = {};
      if (momentAt(place)) update[place] = listAt(system, place).filter((id) => id !== value);
      const into = stored(system, target);
      update[target.path] = into.includes(value) ? into : [...into, value];
      return update;
    },
    remove: (system, path) => {
      const paths = momentAt(path) ? [path] : ON_HIT_MOMENTS.map((moment) => moment.path);
      return Object.fromEntries(paths.map((at) => [at, listAt(system, at).filter((id) => id !== value)]));
    }
  };
}

/** The document type a draft of a create type is stored as (a weapon is a gear item; any other create type is its own). */
const itemTypeOf = (createType) => (createType === 'weapon' || createType === undefined ? 'gear' : createType);

/**
 * How many Amazing Success triggers the draft holds that the one-per-item rule counts (the sheet's own rule: field triggers plus
 * Amazing Success damage rows). Only a weapon-capable item is held to it: another create type (a spell) has no such rule, so it is 0.
 */
const countOf = (system, ctx) => {
  const type = itemTypeOf(ctx?.createType);
  return WEAPON_CAPABLE_TYPES.includes(type) ? asTriggerCount({ type, system }) : 0;
};

/** @returns {object} the Amazing Success part for one debuff */
function amazingSuccessPart({ value, label }) {
  const rows = (system) => (Array.isArray(system?.asTriggers) ? system.asTriggers : []);
  return {
    id: `amazing-success.${value}`,
    group: 'onHit',
    createTypes: ['weapon', 'spell', 'skill', 'attack'],
    labelKey: 'COG.Workbench.Part.AmazingSuccess.Label',
    labelData: { name: label },
    hintKey: 'COG.Workbench.Part.AmazingSuccess.Hint',
    slot: 'tip',
    mark: { kind: 'burst', colour: 'gold', offset: [0, 34] },
    add: (system, ctx) => {
      const have = rows(system);
      // The book allows one trigger per weapon; a second is stored with its Rule Break recorded.
      return { 'system.asTriggers': [...have, { type: 'debuff', identifier: value, ...(countOf(system, ctx) ? { ruleBreak: true } : {}) }] };
    },
    addNote: (system, ctx) => (countOf(system, ctx) ? SECOND_AS_NOTE : ''),
    find: (system) => rows(system).flatMap((row, index) => (row?.type === 'debuff' && row.identifier === value ? [{ path: `system.asTriggers.${index}` }] : [])),
    remove: (system, path) => {
      const at = Number(String(path ?? '').split('.').at(-1));
      const have = rows(system);
      return { 'system.asTriggers': Number.isInteger(at) && have[at]?.identifier === value ? have.filter((row, index) => index !== at) : have.filter((row) => row?.identifier !== value) };
    }
  };
}

/** The debuffs of a context: entries with a text `value` (the identifier). */
const debuffsOf = (ctx) => (Array.isArray(ctx?.debuffs) ? ctx.debuffs : []).filter((entry) => typeof entry?.value === 'string' && entry.value);

registerWorkbenchFamily({ id: 'on-hit', createTypes: ['weapon', 'spell', 'skill', 'attack'], parts: (ctx) => debuffsOf(ctx).map(onHitPart) });
registerWorkbenchFamily({ id: 'amazing-success', createTypes: ['weapon', 'spell', 'skill', 'attack'], parts: (ctx) => debuffsOf(ctx).map(amazingSuccessPart) });
