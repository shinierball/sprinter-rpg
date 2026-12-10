/**
 * src/data/workbench/parts/gear/shield.mjs
 * The gear kind's shield behaviours (10.58 section 6): Splash guard widens the owner's line attacks that are not spells by a Splash
 * (an `areaBonus` row of `attackModifiers`), and Line attack only asks the wearer to have such an attack (a `hasAction` requirement,
 * one Rule Break on equip when they have none). Both read the same query, so it lives here.
 */
import { registerWorkbenchPart } from '../../registry.mjs';
import { amountIn, appendRow, removeRowAt, rowsWhere } from '../stat-rows.mjs';

/** A line that is not a spell (Question 3047 a): the attacks a shield's Splash and its requirement are about. */
const LINE_NOT_SPELL = Object.freeze({ all: Object.freeze(['shape.line']), any: Object.freeze([]), none: Object.freeze(['kind.spell']) });

/** The feet of Splash a new Splash guard adds: one grid square, the smallest a map can show; the `amount` blank edits it. */
const SPLASH_GUARD_START_FEET = 5;

const query = () => ({ all: [...LINE_NOT_SPELL.all], any: [...LINE_NOT_SPELL.any], none: [...LINE_NOT_SPELL.none] });

registerWorkbenchPart({
  id: 'splash-guard',
  group: 'fields',
  createTypes: ['gear'],
  labelKey: 'COG.Workbench.Gear.Part.SplashGuard.Label',
  hintKey: 'COG.Workbench.Gear.Part.SplashGuard.Hint',
  slot: 'tip',
  mark: { kind: 'blast', colour: 'neutral' },
  blanks: ['amount'],
  ...amountIn('value'),
  // `scope: 'owner'`: a gear item's rows reach only its own attacks otherwise, and the guard is for the wielder's Skills.
  add: (system) => appendRow(system, 'attackModifiers', { kind: 'areaBonus', option: 'splash', value: SPLASH_GUARD_START_FEET, advantage: 'advantage', scope: 'owner', condition: query() }),
  find: (system) => rowsWhere(system, 'attackModifiers', (row) => row?.kind === 'areaBonus'),
  remove: removeRowAt
});

registerWorkbenchPart({
  id: 'line-attack-only',
  group: 'fields',
  createTypes: ['gear'],
  labelKey: 'COG.Workbench.Gear.Part.LineAttackOnly.Label',
  hintKey: 'COG.Workbench.Gear.Part.LineAttackOnly.Hint',
  slot: 'grip',
  add: (system) => appendRow(system, 'requirements', { kind: 'hasAction', query: query(), label: '' }),
  find: (system) => rowsWhere(system, 'requirements', (row) => row?.kind === 'hasAction'),
  remove: removeRowAt
});
