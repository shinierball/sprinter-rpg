/**
 * src/data/workbench/parts/rank-parts.mjs
 * The four "At Rank" parts of a spell, a Skill or an attack (group `ranks`): more damage, a bigger area, a surer hit and a bigger
 * heal. Each writes one Rank break, an entry of `system.rankBreaks` stored under an id of its own (`rankBreakKeyFor`), at the first
 * of the book's break Ranks the draft has no break at (`nextBreakRank`). A part finds every break that carries its effect, however
 * it was set (the sheet's card list, a copied item), so a break with several effects is several chips under the break's one line;
 * each chip has the break's Rank and its own amount. A part that makes no sense on this draft is still added and says so in its
 * `addNote` (Directive 2: nothing is refused).
 */
import { resolveAreaShape, getTagDefinition } from '../../tag-definitions.mjs';
import { getPath } from '../../../utils/set-path.mjs';
import { forcedDeletion } from '../../../utils/forced-deletion.mjs';
import { isAuraSwitchedOn } from '../../../utils/area/aura-config.mjs';
import { rankSwitchesAreaOn } from '../../../utils/area/area-geometry.mjs';
import { rankBreakHasEffect } from '../../../utils/skill/rank-breaks.mjs';
import { registerWorkbenchPart } from '../registry.mjs';
import { nextBreakRank, rankBreakEntries, rankBreakKeyFor } from '../rank-breaks.mjs';

/** The dice a new "more damage" break starts with; the part's blank edits it. */
const RANK_DAMAGE_START_DICE = '1d6';
/** The feet a new "bigger area" break adds; the part's blank edits it. */
const RANK_AREA_START_FEET = 5;
/** The to-hit a new "surer hit" break adds. */
const RANK_HIT_START = 1;
/** The Health Bars a new "bigger heal" break adds. */
const RANK_HEAL_START = 1;

/** The map every break is stored in, and the zone a debuff or an element is dropped on (a line at `<prefix><id>`). */
const BREAKS_PATH = 'system.rankBreaks';
const BREAKS_PREFIX = `${BREAKS_PATH}.`;
/** The rank damage parts a copied item may carry: found and listed, edited in Advanced (the bench writes none). */
const RANK_DAMAGE_PARTS_PATH = 'system.rankDamageParts';

const ALL_TYPES = ['spell', 'skill', 'attack'];
const AREA_BONUS_KEYS = ['radiusBonus', 'lineLengthBonus', 'lineWidthBonus', 'splashBonus'];

/** A number of feet or bars typed into a blank: a whole number of 1 or more, else the part's start. */
const positiveWhole = (raw, start) => Math.max(0, Math.trunc(Number(raw)) || 0) || start;
const amountOf = (value) => Math.trunc(Number(value)) || 0;
const idOf = (place) => String(place).slice(BREAKS_PREFIX.length);

/**
 * Which key of `area` a "bigger area" break writes on this draft: `radiusBonus` when the aura is on and the area is off (the aura
 * grows, the area stays off), else `lineLengthBonus` when the area's shape is a length shape (line, wall, rectangle), else
 * `radiusBonus` (burst, blast, cone, and the schema's start shape `burst`).
 * @param {object} system the draft's `system`
 * @returns {'radiusBonus'|'lineLengthBonus'}
 */
function rankAreaKey(system) {
  if (isAuraSwitchedOn({ system }) && system?.area?.hasArea !== true) return 'radiusBonus';
  return resolveAreaShape(system?.area?.shape).def.size === 'length' ? 'lineLengthBonus' : 'radiusBonus';
}

/** The break a new part writes: the update that stores it under a fresh id at the Rank it starts at. */
function addBreak(system, fields) {
  const rank = nextBreakRank(system);
  return { [`${BREAKS_PREFIX}${rankBreakKeyFor(system, rank)}`]: { rank, ...fields } };
}

/** The break at a found place, or an empty one. */
const tierAt = (system, place) => getPath({ system }, place) ?? {};

/**
 * What a "bigger area" break does on this draft, as an `addNote`: it switches the shape's area on (core pp. 206, 208, asked of the
 * engine's own rule, `rankSwitchesAreaOn`), or it grows the aura of a draft whose aura is on and whose area is off. A draft with an
 * area of its own needs no note.
 */
function areaNote(system) {
  const rank = nextBreakRank(system);
  const key = rankAreaKey(system);
  const id = rankBreakKeyFor(system, rank);
  const stand = { system: { ...system, rankBreaks: { ...system?.rankBreaks, [id]: { rank, area: { [key]: RANK_AREA_START_FEET } } } } };
  if (rankSwitchesAreaOn(stand, rank)) {
    const shape = resolveAreaShape(system?.area?.shape).id;
    return { key: 'COG.Workbench.Ability.Note.RankAreaSwitchesOn', data: { rank, feet: RANK_AREA_START_FEET, shape: getTagDefinition(`shape.${shape}`)?.label || shape } };
  }
  if (isAuraSwitchedOn({ system }) && system?.area?.hasArea !== true) {
    return { key: 'COG.Workbench.Ability.Note.RankAreaGrowsAura', data: { rank, feet: RANK_AREA_START_FEET } };
  }
  return '';
}

/**
 * The drop on a break's line: a debuff becomes the break's debuff (a second replaces the first, and the status says so), an element
 * becomes the break's damage type. Anything else is not taken here (the window adds it as it would anywhere else).
 * @param {object} system the draft's `system`
 * @param {object} part the dropped part
 * @param {string} linePath the path of the sentence it was dropped on
 * @returns {{ update: object, key: string, data: object }|null}
 */
function dropOnBreak(system, part, linePath) {
  const path = String(linePath ?? '');
  const tier = path.startsWith(BREAKS_PREFIX) ? system?.rankBreaks?.[idOf(path)] : null;
  if (!tier || typeof tier !== 'object') return null;
  const rank = tier.rank;
  const { debuff, damageType } = part?.offers ?? {};
  if (debuff?.id) {
    const before = String(tier.debuff ?? '');
    return {
      update: { [`${path}.debuff`]: debuff.id },
      key: before && before !== debuff.id ? 'COG.Workbench.Ability.RankBreak.DebuffReplaced' : 'COG.Workbench.Ability.RankBreak.Debuff',
      data: { name: debuff.name ?? debuff.id, rank }
    };
  }
  if (damageType) {
    return { update: { [`${path}.damageType`]: damageType }, key: 'COG.Workbench.Ability.RankBreak.DamageType', data: { type: damageType, rank } };
  }
  return null;
}

/**
 * One "At Rank" part. `effect` reads and writes the one thing it adds to a break, so the part finds, edits and removes it alone.
 * @param {object} def
 * @param {string} def.id
 * @param {string[]} def.createTypes
 * @param {string} def.label lang key stem under `COG.Workbench.Ability.Part`
 * @param {(system: object) => object} def.start the fields a new break starts with besides its Rank
 * @param {(tier: object) => boolean} def.has whether a break carries the effect
 * @param {(tier: object) => string} def.amountKey the blank (besides `rank`) a found break shows
 * @param {(system: object, place: string, key: string) => *} def.read the value of the amount blank
 * @param {(place: string, key: string, value: number|string) => object} def.write the update an amount blank writes
 * @param {(place: string) => object} def.clear the update that takes the effect off the break
 * @param {Function} [def.addNote]
 * @param {Function} [def.extra] more keys of the registration (the drop zone)
 */
function registerRankPart({ id, createTypes, label, start, has, amountKey, read, write, clear, addNote, extra = {} }) {
  registerWorkbenchPart({
    id,
    group: 'ranks',
    createTypes,
    labelKey: `COG.Workbench.Ability.Part.${label}.Label`,
    hintKey: `COG.Workbench.Ability.Part.${label}.Hint`,
    slot: 'socket',
    mark: { kind: 'star', colour: 'gold' },
    blanks: ['rank', amountKey({})],
    blankValue: (system, place, key) => (key === 'rank' ? undefined : read(system, place, key)),
    setBlank: (system, place, key, to) => (key === 'rank' ? { [`${place}.rank`]: Math.max(1, Math.trunc(Number(to)) || 1) } : write(place, key, to)),
    add: (system) => addBreak(system, start(system)),
    ...(addNote ? { addNote } : {}),
    find: (system) => [
      ...rankBreakEntries(system).filter(([, tier]) => has(tier)).map(([key, tier]) => ({ path: `${BREAKS_PREFIX}${key}`, blanks: ['rank', amountKey(tier)] })),
      ...(extra.foundBeside?.(system) ?? [])
    ],
    // A break left with no effect at all goes (its line would vanish from the describer anyway); one with another effect keeps it.
    remove: (system, path) => {
      if (!path.startsWith(BREAKS_PREFIX)) return extra.removeBeside?.(system, path) ?? {};
      const tier = system?.rankBreaks?.[idOf(path)];
      if (!tier) return {};
      const cleared = clear(path);
      const after = structuredClone(tier);
      for (const [field, value] of Object.entries(cleared)) setIn(after, field.slice(path.length + 1), value);
      return rankBreakHasEffect(after) ? cleared : { [`${BREAKS_PREFIX}${idOf(path)}`]: forcedDeletion() };
    },
    ...(extra.keys ?? {})
  });
}

/** Set `value` at the dotted `path` inside `object` (a copy of one break, to see what it would hold). */
function setIn(object, path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  const parent = keys.reduce((cursor, key) => (cursor[key] ??= {}), object);
  parent[last] = value;
}

registerRankPart({
  id: 'rank-damage',
  createTypes: ALL_TYPES,
  label: 'RankDamage',
  start: () => ({ damageDice: RANK_DAMAGE_START_DICE }),
  has: (tier) => String(tier?.damageDice ?? '').trim() !== '',
  amountKey: () => 'dice',
  read: (system, place) => tierAt(system, place).damageDice ?? '',
  write: (place, key, to) => ({ [`${place}.damageDice`]: String(to ?? '').trim() || RANK_DAMAGE_START_DICE }),
  clear: (place) => ({ [`${place}.damageDice`]: '' }),
  extra: {
    // A copied item's rank damage parts (a die from a Rank on) are one chip with no blanks; the bench does not edit them (Advanced does).
    foundBeside: (system) => ((Array.isArray(system?.rankDamageParts) ? system.rankDamageParts : []).some((row) => Number(row?.minRank) > 0)
      ? [{ path: RANK_DAMAGE_PARTS_PATH, blanks: [] }]
      : []),
    removeBeside: (system, path) => (path === RANK_DAMAGE_PARTS_PATH
      ? { [RANK_DAMAGE_PARTS_PATH]: (Array.isArray(system?.rankDamageParts) ? system.rankDamageParts : []).filter((row) => !(Number(row?.minRank) > 0)) }
      : {}),
    keys: { dropZone: BREAKS_PREFIX, drop: dropOnBreak }
  }
});

registerRankPart({
  id: 'rank-area',
  createTypes: ALL_TYPES,
  label: 'RankArea',
  start: (system) => ({ area: { [rankAreaKey(system)]: RANK_AREA_START_FEET } }),
  has: (tier) => AREA_BONUS_KEYS.some((key) => Number(tier?.area?.[key]) > 0),
  // The size shown is the length when the break holds one, else the radius.
  amountKey: (tier) => (Number(tier?.area?.lineLengthBonus) > 0 ? 'lineLength' : 'radius'),
  read: (system, place, key) => tierAt(system, place).area?.[key === 'lineLength' ? 'lineLengthBonus' : 'radiusBonus'] ?? 0,
  write: (place, key, to) => ({ [`${place}.area.${key === 'lineLength' ? 'lineLengthBonus' : 'radiusBonus'}`]: positiveWhole(to, RANK_AREA_START_FEET) }),
  clear: (place) => Object.fromEntries(AREA_BONUS_KEYS.map((key) => [`${place}.area.${key}`, 0])),
  addNote: areaNote
});

registerRankPart({
  id: 'rank-hit',
  createTypes: ALL_TYPES,
  label: 'RankHit',
  start: () => ({ toHitBonus: RANK_HIT_START }),
  has: (tier) => amountOf(tier?.toHitBonus) !== 0,
  amountKey: () => 'amount',
  read: (system, place) => tierAt(system, place).toHitBonus ?? 0,
  write: (place, key, to) => ({ [`${place}.toHitBonus`]: amountOf(to) || RANK_HIT_START }),
  clear: (place) => ({ [`${place}.toHitBonus`]: 0 })
});

registerRankPart({
  id: 'rank-heal',
  createTypes: ['spell', 'skill'],
  label: 'RankHeal',
  start: () => ({ healing: { barsBonus: RANK_HEAL_START } }),
  has: (tier) => amountOf(tier?.healing?.barsBonus) !== 0,
  amountKey: () => 'amount',
  read: (system, place) => tierAt(system, place).healing?.barsBonus ?? 0,
  write: (place, key, to) => ({ [`${place}.healing.barsBonus`]: amountOf(to) || RANK_HEAL_START }),
  clear: (place) => ({ [`${place}.healing.barsBonus`]: 0 }),
  addNote: (system) => (system?.healing?.hasHealing === true ? '' : 'COG.Workbench.Ability.Note.RankHealNone')
});
