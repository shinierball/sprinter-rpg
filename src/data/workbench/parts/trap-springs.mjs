/**
 * src/data/workbench/parts/trap-springs.mjs
 * The trap's parts (10.60 section 6.2, group `springs`, create type `loot-trap`): what a trap does when a victim fails to avoid it
 * (core book p. 269). Each writes a field of `system.trap` the sheet already writes. One damage type per trap: a second replaces the
 * first, with a note. The debuff a trap lands is one part with many places, one per debuff in the four lists a degree of the avoid
 * check lands (`effects.onSuccess`, `onFail`, `onMajorFail`, `onCriticalFail`), so a new trap's two default injuries are found and
 * drawn; the part's `failDegree` blank moves a debuff between the lists. The bin lists these parts only to a GM or a crawler who
 * makes traps (the kind's `binGroups`); every part already on a draft is drawn and described whoever opens it.
 */
import { getPath } from '../../../utils/set-path.mjs';
import { slugifyIdentifier } from '../../../utils/identifier.mjs';
import { TRAP_CREATE_TYPE } from '../../builders/loot-create-types.mjs';
import { COG_DAMAGE_TYPES } from '../../damage-types.mjs';
import { TRAP_RANK_SETTINGS, TRAP_DEFAULT_DIE_FACES } from '../../rules/trap-rules.mjs';
import { registerWorkbenchFamily, registerWorkbenchPart } from '../registry.mjs';
import { damageMark } from './elements.mjs';

/** The lists a degree of the avoid check lands debuffs from, in the order a victim meets them. */
export const TRAP_DEGREE_LISTS = Object.freeze(['onSuccess', 'onFail', 'onMajorFail', 'onCriticalFail']);
/** The list a new trap debuff lands on: a Fail. */
const FAIL_LIST = 'onFail';

const EFFECTS = 'system.trap.effects';
const listAt = (system, list) => {
  const here = getPath({ system }, `${EFFECTS}.${list}`);
  return Array.isArray(here) ? [...here] : [];
};
const effectsOf = (system) => (system?.trap?.effects && typeof system.trap.effects === 'object' ? system.trap.effects : {});
const firstOf = (list) => String(list?.[0]?.value ?? '');
/** `system.trap.effects.<list>.<index>` split into its list and index; null for any other path. */
const placeOf = (path) => {
  const [list, index] = String(path).slice(`${EFFECTS}.`.length).split('.');
  return TRAP_DEGREE_LISTS.includes(list) && Number.isInteger(Number(index)) ? { list, index: Number(index) } : null;
};

/** The note an added part carries when it replaces the damage type already on the draft. */
const REPLACED_NOTE = 'COG.Workbench.Trap.Note.OneDamageType';

/** @returns {object} the damage part of one damage type (a trap deals one) */
function damagePart(type) {
  const builtIn = COG_DAMAGE_TYPES.includes(type);
  const slug = slugifyIdentifier(type);
  const typeOf = (system) => slugifyIdentifier(effectsOf(system).damageType);
  return {
    id: `trap-damage.${slug}`,
    group: 'springs',
    createTypes: [TRAP_CREATE_TYPE],
    labelKey: 'COG.Workbench.Trap.Part.Damage.Label',
    labelData: { type },
    hintKey: 'COG.Workbench.Trap.Part.Damage.Hint',
    slot: 'strike',
    mark: damageMark(type),
    ...(builtIn ? { nameWordKey: `COG.Workbench.NameWord.${type}` } : { nameWordText: type }),
    blanks: ['dice'],
    add: () => ({ [`${EFFECTS}.damageType`]: type }),
    addNote: (system) => (typeOf(system) && typeOf(system) !== slug ? REPLACED_NOTE : ''),
    // The damage line is the dice's; its dice blank edits `effects.dice`.
    find: (system) => (typeOf(system) === slug ? [{ path: `${EFFECTS}.dice` }] : []),
    remove: () => ({ [`${EFFECTS}.damageType`]: '' })
  };
}

registerWorkbenchFamily({
  id: 'trap-damage',
  createTypes: [TRAP_CREATE_TYPE],
  parts: (ctx) => (ctx?.damageTypes ?? COG_DAMAGE_TYPES).map(damagePart)
});

/** The note a debuff part carries when the world has no debuff to name yet. */
const NO_DEBUFF_NOTE = 'COG.Workbench.Trap.Note.NoDebuffToPick';

registerWorkbenchPart({
  id: 'trap-debuff',
  group: 'springs',
  createTypes: [TRAP_CREATE_TYPE],
  labelKey: 'COG.Workbench.Trap.Part.Debuff.Label',
  hintKey: 'COG.Workbench.Trap.Part.Debuff.Hint',
  slot: 'tip',
  // No name word: a new trap already holds two injuries, and an untouched draft keeps its plain suggested name.
  mark: { kind: 'burst', colour: 'neutral' },
  blanks: ['debuff', 'failDegree'],
  add: (system, ctx) => ({ [`${EFFECTS}.${FAIL_LIST}`]: [...listAt(system, FAIL_LIST), firstOf(ctx?.debuffs)] }),
  addNote: (system, ctx) => (firstOf(ctx?.debuffs) ? '' : NO_DEBUFF_NOTE),
  find: (system) => TRAP_DEGREE_LISTS.flatMap((list) => listAt(system, list).map((id, index) => ({ path: `${EFFECTS}.${list}.${index}` }))),
  // The place is one debuff of one list: the pick edits it in place, and the degree moves it to the end of another list.
  blankValue: (system, place, key) => {
    const at = placeOf(place);
    if (!at) return undefined;
    if (key === 'failDegree') return at.list;
    return key === 'debuff' ? (listAt(system, at.list)[at.index] ?? '') : undefined;
  },
  setBlank: (system, place, key, value) => {
    const at = placeOf(place);
    if (!at) return undefined;
    const here = listAt(system, at.list);
    if (key === 'debuff') return { [`${EFFECTS}.${at.list}`]: here.map((id, index) => (index === at.index ? String(value ?? '').trim() : id)) };
    if (key !== 'failDegree') return undefined;
    const to = TRAP_DEGREE_LISTS.includes(value) ? value : at.list;
    if (to === at.list) return {};
    return { [`${EFFECTS}.${at.list}`]: here.filter((id, index) => index !== at.index), [`${EFFECTS}.${to}`]: [...listAt(system, to), here[at.index] ?? ''] };
  },
  remove: (system, path) => {
    const at = placeOf(path);
    return at ? { [`${EFFECTS}.${at.list}`]: listAt(system, at.list).filter((id, index) => index !== at.index) } : {};
  }
});

registerWorkbenchPart({
  id: 'trap-alarm',
  group: 'springs',
  createTypes: [TRAP_CREATE_TYPE],
  labelKey: 'COG.Workbench.Trap.Part.Alarm.Label',
  hintKey: 'COG.Workbench.Trap.Part.Alarm.Hint',
  slot: 'tip',
  mark: { kind: 'bell', colour: 'gold' },
  nameWordKey: 'COG.Workbench.Trap.NameWord.Alarm',
  add: () => ({ [`${EFFECTS}.alarm`]: true }),
  find: (system) => (effectsOf(system).alarm === true ? [{ path: `${EFFECTS}.alarm` }] : []),
  remove: () => ({ [`${EFFECTS}.alarm`]: false })
});

/** The hours a new collapse part drains from the Time to Floor Collapse. */
const COLLAPSE_START_HOURS = 1;
const collapseHours = (system) => Math.max(0, Math.trunc(Number(effectsOf(system).collapseHours)) || 0);

registerWorkbenchPart({
  id: 'trap-collapse',
  group: 'springs',
  createTypes: [TRAP_CREATE_TYPE],
  labelKey: 'COG.Workbench.Trap.Part.Collapse.Label',
  hintKey: 'COG.Workbench.Trap.Part.Collapse.Hint',
  slot: 'grip',
  mark: { kind: 'hourglass', colour: 'neutral' },
  nameWordKey: 'COG.Workbench.Trap.NameWord.Collapse',
  blanks: ['amount'],
  blankValue: (system, place, key) => (key === 'amount' ? collapseHours(system) : undefined),
  setBlank: (system, place, key, value) => (key === 'amount' ? { [`${EFFECTS}.collapseHours`]: Math.max(0, Math.trunc(Number(value) || 0)) } : undefined),
  add: (system) => ({ [`${EFFECTS}.collapseHours`]: collapseHours(system) || COLLAPSE_START_HOURS }),
  find: (system) => (collapseHours(system) > 0 ? [{ path: `${EFFECTS}.collapseHours` }] : []),
  remove: () => ({ [`${EFFECTS}.collapseHours`]: 0 })
});

/**
 * One part that switches a string mode of the trap: its value, what it writes back on removal, and the line its find places at.
 * @param {object} spec
 * @param {string} spec.id
 * @param {string} spec.lang the lang name under `COG.Workbench.Trap.Part`
 * @param {string} spec.field `area` or `rearm` (the field of `system.trap`)
 * @param {string} spec.on the value that switches it on
 * @param {string} spec.off the value its removal writes (the field's default)
 */
function modePart({ id, lang, field, on, off }) {
  const path = `system.trap.${field}`;
  return {
    id,
    group: 'springs',
    createTypes: [TRAP_CREATE_TYPE],
    labelKey: `COG.Workbench.Trap.Part.${lang}.Label`,
    hintKey: `COG.Workbench.Trap.Part.${lang}.Hint`,
    slot: 'grip',
    nameWordKey: `COG.Workbench.Trap.NameWord.${lang}`,
    add: () => ({ [path]: on }),
    find: (system) => (system?.trap?.[field] === on ? [{ path }] : []),
    remove: () => ({ [path]: off })
  };
}

// The trap's two GM-only settings (R3-7): who a sprung trap hits, and whether it stays armed.
registerWorkbenchPart(modePart({ id: 'trap-area', lang: 'Area', field: 'area', on: 'region', off: 'trigger' }));
registerWorkbenchPart(modePart({ id: 'trap-rearms', lang: 'Rearms', field: 'rearm', on: 'rearms', off: 'once' }));

// The three settings a trap-making Skill's Rank allows (10.60 section 6.2.3). Offered to every viewer who sees the springs; the
// strip's readout says which Rank each takes and Create asks nothing (Directive 2).
const splashFeet = (system) => Math.max(0, Math.trunc(Number(system?.trap?.splash)) || 0);

registerWorkbenchPart({
  id: 'trap-splash',
  group: 'springs',
  createTypes: [TRAP_CREATE_TYPE],
  labelKey: 'COG.Workbench.Trap.Part.Splash.Label',
  hintKey: 'COG.Workbench.Trap.Part.Splash.Hint',
  slot: 'ring',
  mark: { kind: 'blast', colour: 'neutral' },
  blanks: ['amount'],
  blankValue: (system, place, key) => (key === 'amount' ? splashFeet(system) : undefined),
  setBlank: (system, place, key, value) => (key === 'amount' ? { 'system.trap.splash': Math.max(0, Math.trunc(Number(value) || 0)) } : undefined),
  add: (system) => ({ 'system.trap.splash': splashFeet(system) || TRAP_RANK_SETTINGS.splash.feet }),
  find: (system) => (splashFeet(system) > 0 ? [{ path: 'system.trap.splash' }] : []),
  remove: () => ({ 'system.trap.splash': 0 })
});

registerWorkbenchPart({
  id: 'trap-targeted',
  group: 'springs',
  createTypes: [TRAP_CREATE_TYPE],
  labelKey: 'COG.Workbench.Trap.Part.Targeted.Label',
  hintKey: 'COG.Workbench.Trap.Part.Targeted.Hint',
  slot: 'tip',
  mark: { kind: 'bullseye', colour: 'neutral' },
  add: () => ({ 'system.trap.targeted': true }),
  find: (system) => (system?.trap?.targeted === true ? [{ path: 'system.trap.targeted' }] : []),
  remove: () => ({ 'system.trap.targeted': false })
});

registerWorkbenchPart({
  id: 'trap-d10',
  group: 'springs',
  createTypes: [TRAP_CREATE_TYPE],
  labelKey: 'COG.Workbench.Trap.Part.D10.Label',
  hintKey: 'COG.Workbench.Trap.Part.D10.Hint',
  slot: 'strike',
  mark: { kind: 'pips', colour: 'neutral' },
  add: () => ({ 'system.trap.effects.dieFaces': TRAP_RANK_SETTINGS.d10.faces }),
  // A typed formula is used as written, so the die only reaches a blank dice line.
  addNote: (system) => (String(effectsOf(system).dice ?? '').trim() ? 'COG.Workbench.Trap.Note.TypedDice' : ''),
  find: (system) => (Number(effectsOf(system).dieFaces) === TRAP_RANK_SETTINGS.d10.faces ? [{ path: `${EFFECTS}.dieFaces` }] : []),
  remove: () => ({ 'system.trap.effects.dieFaces': TRAP_DEFAULT_DIE_FACES })
});
