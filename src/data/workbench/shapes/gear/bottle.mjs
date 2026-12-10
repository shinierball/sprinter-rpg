/**
 * src/data/workbench/shapes/gear/bottle.mjs
 * The drink on gear (10.58 section 4): gear a crawler drinks or sprays once (`usage.consumable` and at least one outcome row) is drawn
 * as the loot bottle, the same geometry registered a second time for the `gear` create type. Only its `tip` moves: the loot bottle's
 * own tip is the cork's top (y 0), which leaves no room for the spread of nine tip marks, so the gear bottle's tip is on the axis.
 * It has no noun of its own: the suggested name uses the slot's label.
 */
import { AXIS_Y } from '../../geometry.mjs';
import { BOTTLE } from '../loot/bottle.mjs';
import { registerGearShape } from './props.mjs';

const CONSUMABLE_TAG = 'usage.consumable';
/** Where marks gather on the gear bottle. */
const GEAR_BOTTLE_TIP = Object.freeze([320, AXIS_Y]);

registerGearShape({
  id: 'bottle-gear',
  matches: (system) => Array.isArray(system?.tags) && system.tags.includes(CONSUMABLE_TAG) && Array.isArray(system?.outcomes) && system.outcomes.length > 0,
  nounKey: null,
  draw: (options) => ({ ...BOTTLE.draw(options), tip: [...GEAR_BOTTLE_TIP] })
});
