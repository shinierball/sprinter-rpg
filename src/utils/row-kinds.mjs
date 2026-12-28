/**
 * Row kinds: the public face. The registry and its query API live in `row-kinds/registry.mjs`; each array's core kinds
 * register themselves at import from the file beside it (`row-kinds/<array>.mjs`). The imports below load those files in a
 * fixed order, so the registry is always seeded before engine code reads it. Everything importers need is re-exported here.
 */
export {
  MAX_SNAPSHOT_TEXT, ROW_ARRAYS, ROW_KINDS, warnRowKindOnce, _resetRowKindWarnings, registerRowKind, getRowKind, kindOf, rowKindOf,
  listRowKinds, rowKindErrors, applyRowKind, isNumericRowField, SNAPSHOT_TEXT_LIMIT, damagePartOf
} from './row-kinds/registry.mjs';
import './row-kinds/damage.mjs';
import './row-kinds/defense.mjs';
import './row-kinds/forced-move.mjs';
import './row-kinds/trigger.mjs';
export { addWaivableRollPenalty } from './row-kinds/check.mjs';
import './row-kinds/declare.mjs';
import './row-kinds/craft.mjs';
import './row-kinds/craft-space.mjs';
import './row-kinds/craft-salvage.mjs';
import './row-kinds/vehicle.mjs';
import './row-kinds/trade.mjs';
import './row-kinds/descriptors.mjs';
export { tableRowEntry } from './row-kinds/box.mjs';
import './row-kinds/magic.mjs';
import './row-kinds/requirement.mjs';
import './row-kinds/reaction.mjs';
import './row-kinds/generator-trigger.mjs';
import './row-kinds/generator-disarm.mjs';
