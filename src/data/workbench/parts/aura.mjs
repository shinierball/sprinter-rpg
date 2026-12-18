/**
 * src/data/workbench/parts/aura.mjs
 * The aura: a persistent circle around the wielder, written to the gear item's own `system.aura` (switch, radius, whom it
 * affects), never to `area`, so a weapon with an aura still swings as a single-target attack and one with both an attack shape
 * and an aura is both. Drawn as a ring around the weapon, in the colour of its periodic damage. What the aura does to those
 * inside it is written by dropping an element or a debuff on its sentence (`aura-drop.mjs`). Removing the part switches the aura
 * off and clears what the part and its drops wrote. The same part serves a spell and a Skill: they keep the same block, and only
 * whom a new aura affects starts differently (`AURA_START_FILTER`).
 */
import { AURA_SWITCH_KEY, auraConfigOf, isAuraSwitchedOn } from '../../../utils/area/aura-config.mjs';
import { clearStatSize } from '../stat-radius-fields.mjs';
import { registerWorkbenchPart } from '../registry.mjs';
import { auraDropAt } from '../aura-drop.mjs';
import { colourKey } from './elements.mjs';

/**
 * Whom a new aura affects, by the type being made: a weapon's or other gear's aura burns whoever stands near the wielder, while
 * the shipped aura spells and Skills are mostly for allies. A type not listed starts at enemies. The Affects blank changes it.
 */
const AURA_START_FILTER = Object.freeze({ weapon: 'enemies', gear: 'enemies', spell: 'allies', skill: 'allies' });

/** The filter a new aura starts with on a draft of this create type. */
const startFilterFor = (createType) => AURA_START_FILTER[createType] ?? 'enemies';

/** The radius a new aura starts with, in feet; the part's blank edits it. */
export const AURA_START_RADIUS_FEET = 10;

/** The path of the aura's radius: where the part is found, so it is linked to the radius sentence the describer writes. */
const AURA_RADIUS_PATH = 'system.aura.radius';

/** The start of every line the describer writes for the aura (what an element, a debuff or a gem may be dropped on). */
const AURA_LINES = 'system.aura.';

/** The aura's Affects and periodic-damage lines, which carry a blank of their own (the describer writes each at its field). */
const AFFECTS_LINE = 'system.aura.targetFilter';
const PERIODIC_LINE = 'system.aura.periodicDamageFormula';

/** The draft as the gear item the aura readers take. */
const asGear = (system) => ({ type: 'gear', system });

registerWorkbenchPart({
  id: 'aura',
  group: 'fields',
  createTypes: ['weapon', 'gear', 'spell', 'skill'],
  labelKey: 'COG.Workbench.Part.Aura.Label',
  hintKey: 'COG.Workbench.Part.Aura.Hint',
  slot: 'ring',
  mark: { kind: 'ring', colour: 'neutral' },
  blanks: ['radius'],
  lineBlanks: [{ line: AFFECTS_LINE, key: 'targetFilter' }, { line: PERIODIC_LINE, key: 'dice', field: PERIODIC_LINE }],
  // Every aura line takes an element, a debuff or a gem dropped on it (`aura-drop.mjs`).
  dropZone: AURA_LINES,
  drop: auraDropAt('aura'),
  // The filter starts by type (`AURA_START_FILTER`): the schema's default is allies, a weapon's aura starts at enemies.
  add: (_system, ctx) => ({
    [`system.aura.${AURA_SWITCH_KEY}`]: true,
    'system.aura.radius': AURA_START_RADIUS_FEET,
    'system.aura.targetFilter': startFilterFor(ctx?.createType)
  }),
  // An aura however it arrived (the switch on the sheet, a copied weapon), ringed in its periodic damage's colour.
  find: (system) => {
    if (!isAuraSwitchedOn(asGear(system))) return [];
    const block = auraConfigOf(asGear(system));
    const colour = block.hasPeriodicDamage && block.periodicDamageType ? colourKey(block.periodicDamageType) : '';
    return [{ path: AURA_RADIUS_PATH, ...(colour ? { colour } : {}) }];
  },
  // Off, and everything the part and the drops on it wrote goes back to its default.
  remove: () => ({
    [`system.aura.${AURA_SWITCH_KEY}`]: false,
    'system.aura.radius': 0,
    ...clearStatSize('aura'),
    'system.aura.targetFilter': 'allies',
    'system.aura.hasPeriodicDamage': false,
    'system.aura.periodicDamageFormula': '',
    'system.aura.periodicDamageType': '',
    'system.aura.inflictedDebuffs': [],
    // The attack bonus and resistances an element or gem dropped on the aura wrote (10.57h C2).
    'system.aura.attackBonus': 0,
    'system.aura.grantedResistances': [],
    'system.aura.grantedBuffs': []
  })
});
