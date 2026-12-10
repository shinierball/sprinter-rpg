/**
 * Gear sets on the item sheet: the Set pills of a gear sheet, the Tier select of a grant or
 * modifier row, and the collapsed Condition editor of a stat or skill/spell grant row. Everything a template needs
 * (labels, options, `selected` and `disabled` flags, query views) is computed here (CONTRIBUTING §5).
 */
import { langText } from '../../utils/lang-text.mjs';
import { gearSetTag } from '../../data/tag-vocabulary.mjs';
import { GEAR_SET_MAX_SIZE, GEAR_SET_MIN_SIZE, gearSetDefinition, gearSetsInOrder } from '../../data/rules/gear-sets.mjs';
import { gearSetLabel } from '../../utils/item-describer/gear-set-text.mjs';
import { setIdsOfItem, tierOfCondition } from '../../utils/gear/gear-sets.mjs';
import { buildQueryView } from './context-query.mjs';

const text = langText({
  'COG.GearSets.Sheet.PillSized': '{label} ({size} pieces)',
  'COG.GearSets.Sheet.TierAlways': 'Always',
  'COG.GearSets.Sheet.TierOption': 'With {pieces} pieces of {set}'
});

const ALL_BUCKETS = Object.freeze(['all', 'any', 'none']);

/**
 * The item's set view for the sheet: `{ sets, pills, addOptions }`.
 * `sets` are the sets the item names (`{ id, tag, label, size, registered }`, `size` null when no definition exists);
 * `pills` add the display text; `addOptions` are the registered and world sets the item does not name yet (tag values).
 * @param {object} item
 */
export function gearSetsView(item) {
  const sets = setIdsOfItem(item).map((id) => {
    const def = gearSetDefinition(id);
    return { id, tag: gearSetTag(id), label: gearSetLabel(id), size: def ? def.size : null, registered: Boolean(def) };
  });
  const named = new Set(sets.map((s) => s.id));
  return {
    sets,
    pills: sets.map((s) => ({ ...s, text: s.size ? text('COG.GearSets.Sheet.PillSized', { label: s.label, size: s.size }) : s.label })),
    addOptions: gearSetsInOrder().filter((def) => !named.has(def.id)).map((def) => ({ value: gearSetTag(def.id), label: def.label }))
  };
}

/**
 * The Tier controls of one row: a select (Always, then each tier of each set the item names) and the "until next tier"
 * checkbox. The select's value is `<setId>:<pieces>` ('' for Always). Null when the item names no
 * set and the row holds no tier (nothing to choose).
 * @param {object|null|undefined} gearSets `gearSetsView(item)`
 * @param {object|null|undefined} condition the row's stored `condition`
 * @param {string} rowPath the row's document path (`system.grants.2`), which the control carries for its action
 */
export function rowTierView(gearSets, condition, rowPath) {
  const sets = gearSets?.sets ?? [];
  const current = tierOfCondition(condition)[0] ?? null;
  if (!sets.length && !current) return null;
  const options = [{ value: '', label: text('COG.GearSets.Sheet.TierAlways'), selected: !current }];
  for (const set of sets) {
    for (let pieces = GEAR_SET_MIN_SIZE; pieces <= (set.size ?? GEAR_SET_MAX_SIZE); pieces++) {
      options.push({ value: `${set.id}:${pieces}`, label: text('COG.GearSets.Sheet.TierOption', { pieces, set: set.label }), selected: current?.setId === set.id && current.pieces === pieces });
    }
  }
  // A tier the item's own sets do not offer (another set, or a count past the size) stays selectable, as a custom option does
  if (current && !options.some((o) => o.selected)) {
    options.push({ value: `${current.setId}:${current.pieces}`, label: text('COG.GearSets.Sheet.TierOption', { pieces: current.pieces, set: gearSetLabel(current.setId) }), selected: true });
  }
  const size = current ? gearSetDefinition(current.setId)?.size ?? null : null;
  return { rowPath, options, until: Boolean(current && current.until !== null), untilDisabled: !current || (size !== null && current.pieces >= size) };
}

/**
 * The Tier controls plus the collapsed Condition editor of a grant row: `{ tier, query, count }` (`count` is how many tags
 * the condition holds, for the disclosure's summary). Grant conditions read the wearer's own tags
 * (`self.*`), so the role select starts on and offers only that.
 */
export function grantConditionView(gearSets, row, rowPath) {
  const condition = row?.condition;
  const query = buildQueryView(condition, `${rowPath}.condition`, ALL_BUCKETS, { roles: ['self'], defaultRole: 'self' });
  return { tier: rowTierView(gearSets, condition, rowPath), query, count: query.buckets.reduce((n, b) => n + b.tags.length, 0) };
}
