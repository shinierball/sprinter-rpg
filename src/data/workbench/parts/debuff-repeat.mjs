/**
 * src/data/workbench/parts/debuff-repeat.mjs
 * What a debuff leads to (10.60 section 6.1, group `stacking`): "Becomes" (`repeat: { mode: 'promote', into }`, the pair turns into
 * another debuff when it lands again) and "Also applies" (`alsoApplies`, debuffs that land with it). Each names a debuff by a pick
 * blank (the identifier). A debuff has one repeat mode, so adding Becomes over Stacks replaces it, with a note.
 */
import { registerWorkbenchPart } from '../registry.mjs';

const PROMOTE = 'promote';
/** The mode a debuff returns to when Becomes is removed (the schema's default). */
const REFRESH = 'refresh';

const mode = (system) => String(system?.repeat?.mode ?? REFRESH);
const alsoList = (system) => (Array.isArray(system?.alsoApplies) ? [...system.alsoApplies] : []);
const first = (ctx) => String(ctx?.debuffs?.[0]?.value ?? '');

registerWorkbenchPart({
  id: 'becomes',
  group: 'stacking',
  createTypes: ['debuff'],
  labelKey: 'COG.Workbench.Part.Becomes.Label',
  hintKey: 'COG.Workbench.Part.Becomes.Hint',
  slot: 'tip',
  mark: { kind: 'burst', colour: 'neutral' },
  nameWordKey: 'COG.Workbench.NameWord.Becomes',
  blanks: ['debuff'],
  blankValue: (system, place, key) => (key === 'debuff' ? String(system?.repeat?.into ?? '') : undefined),
  setBlank: (system, place, key, value) => (key === 'debuff' ? { 'system.repeat.into': value } : undefined),
  add: (system, ctx) => ({ 'system.repeat.mode': PROMOTE, 'system.repeat.into': mode(system) === PROMOTE ? system.repeat.into : first(ctx) }),
  // Another repeat mode is replaced; no debuff in the world leaves the name empty (the check says so).
  addNote: (system, ctx) => (mode(system) !== REFRESH && mode(system) !== PROMOTE ? 'COG.Workbench.Note.OneRepeat' : (first(ctx) ? '' : 'COG.Workbench.Note.NoDebuffToPick')),
  find: (system) => (mode(system) === PROMOTE ? [{ path: 'system.repeat.into' }] : []),
  remove: () => ({ 'system.repeat.mode': REFRESH, 'system.repeat.into': '' })
});

/** `system.alsoApplies.<index>` to its index, or -1. */
const indexOf = (place) => {
  const index = Number(String(place ?? '').split('.')[2]);
  return Number.isInteger(index) ? index : -1;
};

registerWorkbenchPart({
  id: 'also-applies',
  group: 'stacking',
  createTypes: ['debuff'],
  labelKey: 'COG.Workbench.Part.AlsoApplies.Label',
  hintKey: 'COG.Workbench.Part.AlsoApplies.Hint',
  slot: 'tip',
  mark: { kind: 'burst', colour: 'neutral', offset: [0, 34] },
  blanks: ['debuff'],
  blankValue: (system, place, key) => (key === 'debuff' ? (alsoList(system)[indexOf(place)] ?? '') : undefined),
  setBlank: (system, place, key, value) => {
    if (key !== 'debuff') return undefined;
    const list = alsoList(system);
    list[indexOf(place)] = value;
    return { 'system.alsoApplies': list };
  },
  add: (system, ctx) => (first(ctx) ? { 'system.alsoApplies': [...alsoList(system), first(ctx)] } : {}),
  addNote: (system, ctx) => (first(ctx) ? '' : 'COG.Workbench.Note.NoDebuffToPick'),
  find: (system) => alsoList(system).map((id, index) => ({ path: `system.alsoApplies.${index}` })),
  remove: (system, place) => ({ 'system.alsoApplies': alsoList(system).filter((id, index) => index !== indexOf(place)) })
});
