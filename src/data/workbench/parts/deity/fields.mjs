/**
 * src/data/workbench/parts/deity/fields.mjs
 * The deity's field parts (group `fields`): a rival god (one part with a `deity` pick blank, not a family per deity) and the
 * patronage flag, which makes the god one a Bard may take as patron.
 */
import { registerWorkbenchPart } from '../../registry.mjs';

const RIVALS = 'system.rivals';
const rivalsOf = (system) => (Array.isArray(system?.rivals) ? system.rivals.map((rival) => String(rival)) : []);
const indexOf = (place) => Number(String(place).slice(RIVALS.length + 1));

registerWorkbenchPart({
  id: 'rival',
  group: 'fields',
  createTypes: ['deity'],
  slot: 'tag',
  labelKey: 'COG.Workbench.Deity.Part.Rival.Label',
  hintKey: 'COG.Workbench.Deity.Part.Rival.Hint',
  mark: { kind: 'tagNone', colour: 'neutral' },
  blanks: ['deity'],
  blankValue: (system, place, key) => (key === 'deity' ? (rivalsOf(system)[indexOf(place)] ?? '') : undefined),
  setBlank: (system, place, key, to) => {
    const at = indexOf(place);
    const list = rivalsOf(system);
    if (key !== 'deity' || !Number.isInteger(at) || at < 0 || at >= list.length || !String(to ?? '').trim()) return {};
    list[at] = String(to).trim().toLowerCase();
    return { [RIVALS]: list };
  },
  // The first deity in name order that is not this one and not already a rival (rivals.mjs compares lower-cased).
  add: (system, ctx) => {
    const own = String(system?.identifier ?? '').toLowerCase();
    const listed = rivalsOf(system).map((rival) => rival.toLowerCase());
    const first = (ctx?.deities ?? []).map((deity) => String(deity.value).toLowerCase()).find((id) => id && id !== own && !listed.includes(id));
    return first ? { [RIVALS]: [...rivalsOf(system), first] } : {};
  },
  addNote: (system, ctx) => {
    const own = String(system?.identifier ?? '').toLowerCase();
    const listed = rivalsOf(system).map((rival) => rival.toLowerCase());
    return (ctx?.deities ?? []).some((deity) => deity.value && String(deity.value).toLowerCase() !== own && !listed.includes(String(deity.value).toLowerCase())) ? '' : 'COG.Workbench.Deity.Note.NoRival';
  },
  find: (system) => rivalsOf(system).map((rival, index) => ({ path: `${RIVALS}.${index}` })),
  remove: (system, path) => {
    const at = indexOf(path);
    const list = rivalsOf(system);
    if (!Number.isInteger(at) || at < 0 || at >= list.length) return {};
    list.splice(at, 1);
    return { [RIVALS]: list };
  }
});

registerWorkbenchPart({
  id: 'patronage',
  group: 'fields',
  createTypes: ['deity'],
  slot: 'tip',
  labelKey: 'COG.Workbench.Deity.Part.Patronage.Label',
  hintKey: 'COG.Workbench.Deity.Part.Patronage.Hint',
  mark: { kind: 'rays', colour: 'holy' },
  add: () => ({ 'system.patronage': true }),
  find: (system) => (system?.patronage === true ? [{ path: 'system.patronage' }] : []),
  remove: () => ({ 'system.patronage': false })
});
