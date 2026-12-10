/**
 * src/data/workbench/parts/mob/abilities.mjs
 * What a mob can do beyond its attacks (10.62 section 6, group `abilities`): `mob-mana` (Mana for its spells) and `mob-nature` (an
 * affliction it is made with). Mana is the number the creator stores at `system.mana`; a nature entry is a debuff identifier, compiled
 * pending at Create (`natureLookup`, unchanged), so the created mob holds it with no landing card. Spells, Skills and gear a mob holds
 * are added by the strip's library buttons and drops, not by a part (Question 5131 (a)).
 */
import { registerWorkbenchPart } from '../../registry.mjs';
import { MOB_BENCH_KEY } from '../../kinds/mob.mjs';
import { removeRowAt } from '../stat-rows.mjs';
import { MOB_PART_START, amountAtPlace, wholeAt } from './shared.mjs';

const MANA = 'system.mana';
const NATURE = 'system.nature';
const NOTE = 'COG.Workbench.Mob.Note.';

registerWorkbenchPart({
  id: 'mob-mana',
  group: 'abilities',
  createTypes: [MOB_BENCH_KEY],
  slot: 'socket',
  labelKey: 'COG.Workbench.Part.MobMana.Label',
  hintKey: 'COG.Workbench.Part.MobMana.Hint',
  nameWordKey: 'COG.Workbench.Mob.Word.Arcane',
  mark: { kind: 'sparkle', colour: 'mana' },
  blanks: ['amount'],
  ...amountAtPlace,
  // The first part gives the start amount; another click gives that much more.
  add: (system) => ({ [MANA]: wholeAt(system, MANA) + MOB_PART_START.mana }),
  find: (system) => (wholeAt(system, MANA) > 0 ? [{ path: MANA }] : []),
  remove: () => ({ [MANA]: 0 })
});

const natureOf = (system) => (Array.isArray(system?.nature) ? system.nature : []);
const natureIndex = (place) => Number(String(place).split('.').at(-1));
const debuffValues = (ctx) => (Array.isArray(ctx?.debuffs) ? ctx.debuffs : []).map((entry) => entry?.value).filter((value) => typeof value === 'string' && value);

/** The first debuff of the world's list the mob does not hold yet, else '' (the note says so; a nature names a debuff once). */
const nextDebuff = (system, ctx) => debuffValues(ctx).find((value) => !natureOf(system).includes(value)) ?? '';

registerWorkbenchPart({
  id: 'mob-nature',
  group: 'abilities',
  createTypes: [MOB_BENCH_KEY],
  slot: 'ring',
  labelKey: 'COG.Workbench.Part.MobNature.Label',
  hintKey: 'COG.Workbench.Part.MobNature.Hint',
  mark: { kind: 'dots', colour: 'neutral' },
  blanks: ['debuff'],
  add: (system, ctx) => ({ [NATURE]: [...natureOf(system), nextDebuff(system, ctx)] }),
  addNote: (system, ctx) => (nextDebuff(system, ctx) ? '' : `${NOTE}NatureNoDebuff`),
  find: (system) => natureOf(system).map((entry, index) => ({ path: `${NATURE}.${index}` })),
  blankValue: (system, place, key) => (key === 'debuff' ? (natureOf(system)[natureIndex(place)] ?? '') : undefined),
  setBlank: (system, place, key, value) => {
    if (key !== 'debuff') return undefined;
    const at = natureIndex(place);
    return { [NATURE]: natureOf(system).map((entry, index) => (index === at ? String(value ?? '') : entry)) };
  },
  remove: removeRowAt
});
