/**
 * src/utils/item-check/rules/technique.mjs
 * A technique applies to the attacks whose tags match its `appliesToQuery`; an empty query matches none. "Empty" is the
 * engine's own reading (`isNonEmptyTagQuery`, which `isTechniqueApplicable` asks): a query with only `none` entries names a group and applies.
 */
import { registerItemRule, finding } from '../registry.mjs';
import { isNonEmptyTagQuery } from '../../tag/tag-query.mjs';

registerItemRule('technique', (item) => (isNonEmptyTagQuery(item.system?.appliesToQuery) ? [] : [finding('techniqueItem.no-applies-to', 'warning', 'system.appliesToQuery')]));
