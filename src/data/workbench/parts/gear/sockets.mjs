/**
 * src/data/workbench/parts/gear/sockets.mjs
 * The gear kind's own socket part (10.58 section 6): Night lens, which gives the wearer darkvision (`system.senses.darkvision`, feet).
 * The stat, Skill and guard gems and Evade are the shared parts that gear also offers; this one is gear's alone.
 */
import { getPath } from '../../../../utils/set-path.mjs';
import { registerWorkbenchPart } from '../../registry.mjs';

/** The feet of darkvision a new Night lens gives; the `radius` blank edits it. */
const NIGHT_LENS_START_FEET = 30;

const ONE_FIELD = 'COG.Workbench.Note.OneField';
const DARKVISION_PATH = 'system.senses.darkvision';

const feet = (system) => Number(system?.senses?.darkvision) || 0;
const hasLens = (system) => feet(system) > 0 || system?.senses?.darkvisionUnlimited === true;

registerWorkbenchPart({
  id: 'night-lens',
  group: 'sockets',
  createTypes: ['gear'],
  labelKey: 'COG.Workbench.Gear.Part.NightLens.Label',
  hintKey: 'COG.Workbench.Gear.Part.NightLens.Hint',
  slot: 'socket',
  mark: { kind: 'lens', colour: 'neutral' },
  nameWordKey: 'COG.Workbench.Gear.NameWord.NightLens',
  blanks: ['radius'],
  // The place is the field itself: the blank edits the feet, and never lets them reach 0 (the x takes the part off).
  blankValue: (system, place, key) => (key === 'radius' ? getPath({ system }, place) : undefined),
  setBlank: (system, place, key, value) => (key === 'radius' ? { [place]: Math.max(1, Math.trunc(Number(value) || 0)) } : undefined),
  add: (system) => (hasLens(system) ? {} : { [DARKVISION_PATH]: NIGHT_LENS_START_FEET }),
  addNote: (system) => (hasLens(system) ? ONE_FIELD : ''),
  find: (system) => (hasLens(system) ? [{ path: DARKVISION_PATH }] : []),
  remove: () => ({ [DARKVISION_PATH]: null, 'system.senses.darkvisionUnlimited': false })
});
