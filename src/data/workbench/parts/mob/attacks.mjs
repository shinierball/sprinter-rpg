/**
 * src/data/workbench/parts/mob/attacks.mjs
 * A mob's attacks (10.62 section 6, group `attacks`): `mob-attack` (a new attack row, and the drop zone of every attack's sentence), the
 * modifiers that change one attack (`mob-attack-range`, `-area.<shape>`, `-rider`, `-save`, `-cooldown`, `-pierce`, `-class.<tag>`) and
 * `mob-multiplier` (a trait). A modifier lands on its target attack: the row whose sentence it was dropped on (`mob-attack`'s `drop`),
 * else the last attack; with none it first adds a blank attack (`newAttackRow()`) and its note says so (never refused, Directive 2).
 * An attack is written as a whole `system.attacks` list of copies (the host takes a whole list uncoerced, so every row is a copy of the
 * creator's own row with only the values below changed; the controls the host coerces are written by path).
 */
import { getPath } from '../../../../utils/set-path.mjs';
import { localiseKey as t } from '../../../../utils/lang-text.mjs';
import { slugifyIdentifier } from '../../../../utils/identifier.mjs';
import { listAreaShapes } from '../../../../utils/area/area-geometry.mjs';
import { tagCatalog } from '../../../../utils/tag/tag-list.mjs';
import { ATTACK_RIDER_LISTS, newAttackRow, newTraitRow } from '../../../mob-creator/draft.mjs';
import { registerWorkbenchFamily, registerWorkbenchPart } from '../../registry.mjs';
import { MOB_BENCH_KEY } from '../../kinds/mob.mjs';
import { colourKey } from '../elements.mjs';
import { MOB_PART_START } from './shared.mjs';

const ATTACKS = 'system.attacks';
const TRAITS = 'system.traits';

/** The moments a rider lands at, by the key the creator's rider pick list uses (`ATTACK_RIDER_LISTS`): the glue's `moments` list. */
export const MOB_MOMENTS = Object.freeze(Object.keys(ATTACK_RIDER_LISTS));

/** The tag family an attack's class is one of (the creator's attack tag list edits the same `tags`). */
const WEAPON_CLASS_PREFIX = 'weaponClass.';

/** What a new cooldown starts at: one round. */
const START_COOLDOWN = Object.freeze({ value: 1, unit: 'rounds' });

const NOTE = 'COG.Workbench.Mob.Note.';
const ATTACK_PATH = /^system\.attacks\.(\d+)(?:\.|$)/;
/** An attack's rider entry: its list's path inside the row and its place in that list. */
const RIDER_PATH = /^system\.attacks\.(\d+)\.(.+)\.(\d+)$/;

const attacksOf = (system) => (Array.isArray(system?.attacks) ? system.attacks : []);
const indexOfPath = (path) => {
  const match = ATTACK_PATH.exec(String(path ?? ''));
  return match ? Number(match[1]) : -1;
};
/** The row index of a place `system.attacks.<i>.<field>`, else -1. */
const rowOf = (place) => indexOfPath(place);

/** The attack a modifier lands on: the one whose sentence it was dropped on, else the last one; -1 when there is none. */
function targetOf(system, linePath) {
  const list = attacksOf(system);
  const dropped = indexOfPath(linePath);
  return dropped >= 0 && dropped < list.length ? dropped : list.length - 1;
}

/**
 * The update that changes one attack: the whole list as copies, `change(row)` run on the target's copy. With no attack a blank one is
 * added first and changed.
 * @param {object} system the spec
 * @param {string} linePath the sentence the part was dropped on ('' for a click)
 * @param {(row: object) => void} change
 * @returns {{ 'system.attacks': object[] }}
 */
function modifyAttack(system, linePath, change) {
  const list = structuredClone(attacksOf(system));
  let at = targetOf(system, linePath);
  if (at < 0) {
    list.push(newAttackRow());
    at = 0;
  }
  change(list[at]);
  return { [ATTACKS]: list };
}

/** The same, for the entry at `place` of one rider list (`system.attacks.<i>.<list path>.<j>`). */
function modifyRider(system, place, change) {
  const match = RIDER_PATH.exec(String(place ?? ''));
  const list = structuredClone(attacksOf(system));
  const row = match ? list[Number(match[1])] : null;
  if (!row || !Array.isArray(getPath(row, match[2]))) return {};
  change(row, match[2], Number(match[3]));
  return { [ATTACKS]: list };
}

/** The list at `path` inside an attack row, made when the row has none. */
function listIn(row, path) {
  const keys = path.split('.');
  const last = keys.pop();
  const holder = keys.reduce((cursor, key) => (cursor[key] ??= {}), row);
  if (!Array.isArray(holder[last])) holder[last] = [];
  return holder[last];
}

/** The debuff a rider or a save starts with: the first of the world's list (the pick's own order), else '' (the note says so). */
const firstDebuff = (ctx) => (Array.isArray(ctx?.debuffs) ? ctx.debuffs : []).find((entry) => typeof entry?.value === 'string' && entry.value)?.value ?? '';
const hasDebuffs = (ctx) => firstDebuff(ctx) !== '';

/** The note of a part that lands on an attack: the attack it added, and a debuff the world lacks. */
function modifierNote(system, ctx, needsDebuff) {
  const noAttack = attacksOf(system).length === 0;
  const noDebuff = needsDebuff && !hasDebuffs(ctx);
  if (noAttack && noDebuff) return `${NOTE}AttackAddedNoDebuff`;
  if (noAttack) return `${NOTE}AttackAdded`;
  return noDebuff ? `${NOTE}NoDebuff` : '';
}

/** What each modifier part does to the attack row it lands on, by part id (`mob-attack`'s `drop` reads it). */
const MODIFIERS = new Map();

/**
 * One modifier part: `change(row, ctx)` is the whole of what it writes to its attack; `found(row)` says whether a row carries it; `path`
 * is the place inside the row it is found at; `clear(place)` is the update that undoes it at a found place (a path inside the row).
 */
function registerModifier({ id, change, found, path, clear, needsDebuff = false, ...def }) {
  MODIFIERS.set(id, { change, needsDebuff });
  return {
    id,
    group: 'attacks',
    createTypes: [MOB_BENCH_KEY],
    slot: 'tip',
    add: (system, ctx) => modifyAttack(system, '', (row) => change(row, ctx)),
    addNote: (system, ctx) => modifierNote(system, ctx, needsDebuff),
    find: (system) => attacksOf(system).flatMap((row, index) => (found(row) ? [{ path: `${ATTACKS}.${index}${path ? `.${path}` : ''}` }] : [])),
    remove: (system, place) => (rowOf(place) >= 0 ? clear(String(place)) : {}),
    ...def
  };
}

const registerPart = (def) => registerWorkbenchPart(registerModifier(def));

/** The status line of a modifier dropped on an attack's sentence: which attack it went to. */
function dropOnAttack(system, dropped, linePath, ctx) {
  const modifier = MODIFIERS.get(dropped?.id);
  const index = indexOfPath(linePath);
  const row = attacksOf(system)[index];
  if (!modifier || !row) return null;
  const attack = String(row.name ?? '').trim() || t('COG.Workbench.Mob.AttackNumber', { number: index + 1 });
  return {
    update: modifyAttack(system, linePath, (target) => modifier.change(target, ctx)),
    key: modifier.needsDebuff && !hasDebuffs(ctx) ? `${NOTE}DroppedNoDebuff` : 'COG.Workbench.Mob.DropModifier',
    data: { part: t(dropped.labelKey, dropped.labelData), attack }
  };
}

// ---- the attack itself ----

registerWorkbenchPart({
  id: 'mob-attack',
  group: 'attacks',
  createTypes: [MOB_BENCH_KEY],
  slot: 'strike',
  labelKey: 'COG.Workbench.Part.MobAttack.Label',
  hintKey: 'COG.Workbench.Part.MobAttack.Hint',
  mark: { kind: 'slash', colour: 'neutral' },
  dropZone: `${ATTACKS}.`,
  drop: dropOnAttack,
  add: (system) => ({ [ATTACKS]: [...structuredClone(attacksOf(system)), newAttackRow()] }),
  // Drawn in its damage type's colour.
  find: (system) => attacksOf(system).map((row, index) => ({ path: `${ATTACKS}.${index}`, colour: colourKey(row?.damageType) })),
  remove: (system, place) => ({ [ATTACKS]: structuredClone(attacksOf(system)).filter((row, index) => index !== rowOf(place)) })
});

// ---- the modifiers ----

registerPart({
  id: 'mob-attack-range',
  labelKey: 'COG.Workbench.Part.MobAttackRange.Label',
  hintKey: 'COG.Workbench.Part.MobAttackRange.Hint',
  blanks: ['rangeFeet'],
  path: 'rangeFeet',
  change: (row) => { row.rangeFeet = Number(row.rangeFeet) > 0 ? row.rangeFeet : MOB_PART_START.rangeFeet; },
  found: (row) => Number(row?.rangeFeet) > 0,
  clear: (place) => ({ [place]: 0 })
});

/** One area part per registered shape: its size field is the radius, or the length for a length shape. */
function areaPart({ id, label, size }) {
  const key = size === 'length' ? 'lineLength' : 'radius';
  const partId = `mob-attack-area.${slugifyIdentifier(id)}`;
  return registerModifier({
    id: partId,
    labelKey: 'COG.Workbench.Part.MobAttackArea.Label',
    labelData: { shape: label },
    hintKey: 'COG.Workbench.Part.MobAttackArea.Hint',
    mark: { kind: 'ring', colour: 'neutral' },
    slot: 'ring',
    blanks: [key],
    path: 'area',
    change: (row) => {
      row.area = { ...newAttackRow().area, ...row.area, shape: id };
      if (!(Number(row.area[key]) > 0)) row.area[key] = MOB_PART_START.areaFeet;
    },
    found: (row) => row?.area?.shape === id,
    clear: (place) => ({ [`${place}.shape`]: '', [`${place}.radius`]: 0, [`${place}.lineLength`]: 0 })
  });
}

registerWorkbenchFamily({ id: 'mob-attack-areas', createTypes: [MOB_BENCH_KEY], parts: () => listAreaShapes().map(areaPart) });

/** The riders as the bench finds them: each entry of the five lists, at its own place. */
function ridersFound(system) {
  return attacksOf(system).flatMap((row, index) => Object.values(ATTACK_RIDER_LISTS).flatMap((listPath) => (
    (Array.isArray(getPath(row, listPath)) ? getPath(row, listPath) : []).map((entry, at) => ({ path: `${ATTACKS}.${index}.${listPath}.${at}` }))
  )));
}

const momentOf = (listPath) => MOB_MOMENTS.find((moment) => ATTACK_RIDER_LISTS[moment] === listPath) ?? '';

registerWorkbenchPart({
  ...registerModifier({
    id: 'mob-attack-rider',
    labelKey: 'COG.Workbench.Part.MobAttackRider.Label',
    hintKey: 'COG.Workbench.Part.MobAttackRider.Hint',
    blanks: ['debuff', 'moment'],
    needsDebuff: true,
    path: '',
    change: (row, ctx) => {
      const list = listIn(row, ATTACK_RIDER_LISTS.onHitDebuffs);
      const named = (Array.isArray(ctx?.debuffs) ? ctx.debuffs : []).map((entry) => entry?.value).filter((value) => typeof value === 'string' && value);
      list.push(named.find((value) => !list.includes(value)) ?? named[0] ?? '');
    },
    found: () => false,
    clear: () => ({})
  }),
  find: ridersFound,
  blankValue: (system, place, key) => {
    const match = RIDER_PATH.exec(String(place));
    if (!match) return undefined;
    if (key === 'moment') return momentOf(match[2]);
    return key === 'debuff' ? (getPath(attacksOf(system)[Number(match[1])], match[2]) ?? [])[Number(match[3])] ?? '' : undefined;
  },
  setBlank: (system, place, key, value) => {
    if (key === 'debuff') return modifyRider(system, place, (row, listPath, at) => { getPath(row, listPath)[at] = String(value ?? ''); });
    if (key !== 'moment' || !MOB_MOMENTS.includes(value)) return undefined;
    // The entry moves from its list to the other (once there).
    return modifyRider(system, place, (row, listPath, at) => {
      const [entry] = getPath(row, listPath).splice(at, 1);
      const target = listIn(row, ATTACK_RIDER_LISTS[value]);
      if (!target.includes(entry)) target.push(entry);
    });
  },
  remove: (system, place) => modifyRider(system, place, (row, listPath, at) => { getPath(row, listPath).splice(at, 1); })
});

// ---- the save, the cooldown, piercing, the class ----

/** A contest control's place `system.attacks.<i>.contest` and the field each blank of the save is. */
const SAVE_FIELD = Object.freeze({ stat: 'targetStat', debuff: 'onFailDebuff', amount: 'customDC' });

registerWorkbenchPart({
  ...registerModifier({
    id: 'mob-attack-save',
    labelKey: 'COG.Workbench.Part.MobAttackSave.Label',
    hintKey: 'COG.Workbench.Part.MobAttackSave.Hint',
    blanks: ['stat', 'debuff', 'amount'],
    needsDebuff: true,
    path: 'contest',
    change: (row, ctx) => {
      row.contest = { ...row.contest, hasContest: true, targetStat: 'dex', onFailDebuff: firstDebuff(ctx) };
    },
    found: (row) => row?.contest?.hasContest === true,
    clear: (place) => ({ [`${place}.hasContest`]: false, [`${place}.targetStat`]: 'dex', [`${place}.customDC`]: 0, [`${place}.onFailDebuff`]: '' })
  }),
  // The creator's field names differ from the blanks' (`stat` is `targetStat`; 0 is the rules' DC).
  blankValue: (system, place, key) => (SAVE_FIELD[key] ? (getPath({ system }, `${place}.${SAVE_FIELD[key]}`) ?? '') : undefined),
  setBlank: (system, place, key, value) => (SAVE_FIELD[key] ? { [`${place}.${SAVE_FIELD[key]}`]: value } : undefined)
});

registerPart({
  id: 'mob-attack-cooldown',
  labelKey: 'COG.Workbench.Part.MobAttackCooldown.Label',
  hintKey: 'COG.Workbench.Part.MobAttackCooldown.Hint',
  mark: { kind: 'hourglass', colour: 'neutral' },
  blanks: ['amount', 'unit'],
  path: 'cooldown',
  change: (row) => {
    if (!(Number(row.cooldown?.value) > 0)) row.cooldown = { ...START_COOLDOWN };
  },
  found: (row) => Number(row?.cooldown?.value) > 0,
  clear: (place) => ({ [`${place}.value`]: 0, [`${place}.unit`]: '' }),
  blankValue: (system, place, key) => (key === 'amount' ? (getPath({ system }, `${place}.value`) ?? '') : undefined),
  setBlank: (system, place, key, value) => (key === 'amount' ? { [`${place}.value`]: value } : undefined)
});

registerPart({
  id: 'mob-attack-pierce',
  labelKey: 'COG.Workbench.Part.MobAttackPierce.Label',
  hintKey: 'COG.Workbench.Part.MobAttackPierce.Hint',
  path: 'ignoreDR',
  change: (row) => { row.ignoreDR = true; },
  found: (row) => row?.ignoreDR === true,
  clear: (place) => ({ [place]: false })
});

/** One class part per registered `weaponClass.*` tag; the attack holds one class, so a new one replaces the old. */
function classPart({ id: tag, label }) {
  const name = tag.slice(WEAPON_CLASS_PREFIX.length);
  const partId = `mob-attack-class.${slugifyIdentifier(name)}`;
  const isClass = (id) => String(id).startsWith(WEAPON_CLASS_PREFIX);
  return registerModifier({
    id: partId,
    labelKey: 'COG.Workbench.Part.MobAttackClass.Label',
    labelData: { name: label || name },
    hintKey: 'COG.Workbench.Part.MobAttackClass.Hint',
    path: 'tags',
    change: (row) => { row.tags = [...(Array.isArray(row.tags) ? row.tags : []).filter((id) => !isClass(id)), tag]; },
    found: (row) => Array.isArray(row?.tags) && row.tags.includes(tag),
    clear: () => ({}),
    // The tags are a list the host takes whole: the attack's own tags without this one.
    remove: (system, place) => {
      const list = structuredClone(attacksOf(system));
      const row = list[rowOf(place)];
      if (!row) return {};
      row.tags = (Array.isArray(row.tags) ? row.tags : []).filter((id) => id !== tag);
      return { [ATTACKS]: list };
    }
  });
}

registerWorkbenchFamily({
  id: 'mob-attack-classes',
  createTypes: [MOB_BENCH_KEY],
  parts: () => tagCatalog().filter((tag) => String(tag?.id).startsWith(WEAPON_CLASS_PREFIX)).map(classPart)
});

// ---- the multiplier ----

registerWorkbenchPart({
  id: 'mob-multiplier',
  group: 'attacks',
  createTypes: [MOB_BENCH_KEY],
  slot: 'strike',
  labelKey: 'COG.Workbench.Part.MobMultiplier.Label',
  hintKey: 'COG.Workbench.Part.MobMultiplier.Hint',
  mark: { kind: 'sparkle', colour: 'neutral' },
  blanks: ['damageType', 'value'],
  // The `value` blank is the trait's `multiplier` (a decimal).
  blankValue: (system, place, key) => (key === 'value' ? (getPath({ system }, `${place}.multiplier`) ?? '') : undefined),
  setBlank: (system, place, key, value) => (key === 'value' ? { [`${place}.multiplier`]: value } : undefined),
  add: (system) => ({ [TRAITS]: [...structuredClone(Array.isArray(system?.traits) ? system.traits : []), newTraitRow('damageMultiplier')] }),
  find: (system) => (Array.isArray(system?.traits) ? system.traits : []).flatMap((row, index) => (row?.type === 'damageMultiplier' ? [{ path: `${TRAITS}.${index}` }] : [])),
  remove: (system, place) => ({ [TRAITS]: structuredClone(Array.isArray(system?.traits) ? system.traits : []).filter((row, index) => String(index) !== String(place).split('.').at(-1)) })
});
