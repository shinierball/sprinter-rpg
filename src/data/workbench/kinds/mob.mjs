/**
 * src/data/workbench/kinds/mob.mjs
 * The mob's kind (10.62 sections 4, 5, 9, 11): the Workbench over a `MobDraft`'s spec (`Actor` type `mob`, regular and boss). Its bin order, the costume it is
 * drawn as when no creature drawing is picked, what the draft says that changes the drawing, its suggested name's last word, and its
 * "Start from" (the mob picker). The key is `Actor:mob` (D3): a bare `mob` could be an Item type a module registers. The window's side
 * (the strip, the cards, the lists) is `src/apps/workbench/kinds/mob.mjs`.
 */
import { registerWorkbenchKind } from '../kinds.mjs';
import { COSTUME_SHAPE } from '../shapes/mob/costume.mjs';
import { creatureTypeTagOf } from '../../mob-creator/draft.mjs';
import { hbSlots, isBossTierId } from '../../mob-creation-rules.mjs';
import { sanitizeSizeId } from '../../sizes.mjs';
import { isMobCreatorSpec } from '../mob-specs.mjs';

/** The registry key of the mob's kind, parts and shapes (an Actor kind: 10.57 section 6.13, 10.62 D3). */
export const MOB_BENCH_KEY = 'Actor:mob';

/** The kinds of held thing the drawing counts, in the order `held` lists them: the item types, with a weapon told from other gear. */
const MOB_HELD_KINDS = Object.freeze(['spell', 'skill', 'buff', 'debuff', 'weapon', 'gear', 'loot']);

/**
 * How many of each kind of thing the mob holds (`system.items`): a weapon is a `gear` item flagged `isWeapon`. An attack another mob
 * lent is not a held thing here (it is an attack sentence).
 * @param {object} system the spec
 * @returns {Record<string, number>}
 */
function heldCounts(system) {
  const counts = Object.fromEntries(MOB_HELD_KINDS.map((kind) => [kind, 0]));
  for (const item of Array.from(system?.items ?? [])) {
    const kind = item?.type === 'gear' && item.system?.isWeapon ? 'weapon' : item?.type;
    if (Object.hasOwn(counts, kind)) counts[kind] += 1;
  }
  return counts;
}

/** The prefix of the weapon class tags an attack row carries (`weaponClass.natural`); the drawing reads the first one's last word. */
const WEAPON_CLASS_PREFIX = 'weaponclass.';

/**
 * The class of the mob's attacks the hands are drawn for: the first `weaponClass.*` tag on an attack row, lower case ('' for none).
 * The registry spells the tag with a capital (`weaponClass.Natural`), so it is read without regard to case.
 * @param {object} system the spec
 * @returns {string}
 */
function attackClassOf(system) {
  for (const row of Array.from(system?.attacks ?? [])) {
    const tag = Array.from(row?.tags ?? []).map((id) => String(id).toLowerCase()).find((id) => id.startsWith(WEAPON_CLASS_PREFIX));
    if (tag) return tag.slice(WEAPON_CLASS_PREFIX.length);
  }
  return '';
}

/**
 * What the draft says that changes the drawing: the size (the figure's scale), how many Health Bars it has (the strip over its
 * head), whether it is a boss (a larger gold-edged spot), what it holds (`held`, a small prop each) and its attacks' weapon class
 * (the hands).
 * @param {object} system the spec
 * @returns {{ size: string, bars: number, boss: boolean, held: Record<string, number>, attackClass: string }}
 */
function mobDrawOptions(system) {
  const derived = hbSlots({ level: system?.level, bossTier: system?.bossTier, floor: system?.designFloor });
  const bars = Number.isInteger(system?.bars) && system.bars > 0 ? system.bars : derived;
  return { size: sanitizeSizeId(system?.size) || 'tiny', bars, boss: isBossTierId(system?.bossTier), held: heldCounts(system), attackClass: attackClassOf(system) };
}

registerWorkbenchKind({
  createType: MOB_BENCH_KEY,
  documentName: 'Actor',
  groups: ['attacks', 'stats', 'defense', 'body', 'billing', 'abilities', 'rewards'],
  fallbackShape: COSTUME_SHAPE,
  drawOptions: mobDrawOptions,
  /** The creature type tag's label, else the typed creature type, else '' (the window's "Mob"). */
  nameNoun(system, tagLabel) {
    const tag = creatureTypeTagOf(Array.isArray(system?.tags) ? system.tags : []);
    if (tag) return tagLabel(tag);
    return String(system?.creatureType ?? '').trim() || '';
  },
  words: {
    title: 'COG.Workbench.Mob.Title',
    stageHint: 'COG.Workbench.Mob.StageHint',
    startHint: 'COG.Workbench.Mob.StartHint',
    startStarted: 'COG.Workbench.Mob.StartStarted',
    startNotItem: 'COG.Workbench.Mob.DropNotItem',
    noTarget: 'COG.Workbench.Mob.NoTarget',
    drawing: 'COG.Workbench.Mob.Drawing',
    nameFallback: 'COG.Workbench.Mob.NameFallback'
  },
  /**
   * The mob picker opens in pick mode (`libraryOpeners.mobSpecs`) with the example set `rehearsal-room` listed first. `accepts` is the creator spec
   * an example set holds; a compiled mob document (a pick of a world or canon mob, or a mob dropped on the bench) is never accepted here: the window
   * reads it through `mobSpecFromActor`, a lossy copy into a new draft (Principle 3's one reader).
   */
  startFrom: { library: 'mobSpecs', options: { listFirstSet: 'rehearsal-room' }, accepts: isMobCreatorSpec }
});
