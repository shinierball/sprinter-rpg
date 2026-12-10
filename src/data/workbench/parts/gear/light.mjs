/**
 * src/data/workbench/parts/gear/light.mjs
 * The gear kind's Light (10.58 section 6): the item sheds light while carried (`system.light`), as a lantern does. The radii are the
 * whole of it: an item with a radius is a light source (the `emits-light` flag is derived from them), so nothing else is written.
 */
import { registerWorkbenchPart } from '../../registry.mjs';
import { DEFAULT_LIGHT } from '../../../../documents/actor/light-source.mjs';

/** The dim radius per foot of bright light a new Light starts with, taken from the defaults a bare light source has. */
const DIM_PER_BRIGHT = DEFAULT_LIGHT.dim / DEFAULT_LIGHT.bright;

const LIGHT_PATH = 'system.light';
const ONE_FIELD = 'COG.Workbench.Note.OneField';

const hasLight = (system) => Number(system?.light?.bright) > 0 || Number(system?.light?.dim) > 0;

registerWorkbenchPart({
  id: 'light',
  group: 'fields',
  createTypes: ['gear'],
  labelKey: 'COG.Workbench.Gear.Part.Light.Label',
  hintKey: 'COG.Workbench.Gear.Part.Light.Hint',
  slot: 'tip',
  mark: { kind: 'bulb', colour: 'gold' },
  blanks: ['radius'],
  // The blank is the bright radius; the dim one follows it by the defaults' ratio (never 0: the x takes the part off).
  blankValue: (system, place, key) => (key === 'radius' ? Number(system?.light?.bright) || 0 : undefined),
  setBlank: (system, place, key, value) => {
    if (key !== 'radius') return undefined;
    const bright = Math.max(1, Math.trunc(Number(value) || 0));
    return { 'system.light.bright': bright, 'system.light.dim': bright * DIM_PER_BRIGHT };
  },
  add: (system) => (hasLight(system) ? {} : { 'system.light.bright': DEFAULT_LIGHT.bright, 'system.light.dim': DEFAULT_LIGHT.dim }),
  addNote: (system) => (hasLight(system) ? ONE_FIELD : ''),
  find: (system) => (hasLight(system) ? [{ path: LIGHT_PATH }] : []),
  remove: () => ({ 'system.light.bright': 0, 'system.light.dim': 0 })
});
