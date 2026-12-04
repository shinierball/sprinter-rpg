/** The `declare` kind of the roll arrays, registered at import: a row that only offers the situations its condition names. */
import { registerCoreKind, pricedAs } from './registry.mjs';
import { getTagDefinition } from '../../data/tag-definitions.mjs';

const SITUATION_PREFIX = 'situation.';

/** The labels of the situation tags a row's condition names (a tag's label, never the row's text). */
function offeredLabels(row) {
  const cond = row?.condition ?? {};
  const tags = [...(cond.all ?? []), ...(cond.any ?? [])].filter(t => typeof t === 'string' && t.startsWith(SITUATION_PREFIX));
  return [...new Set(tags)].map(t => getTagDefinition(t)?.label || t);
}

// Adds nothing to any roll. `getOfferedSituations` already offers the situations a row's condition references, so this
// kind only gives a Skill, gear or buff a row to hang the offer on (the Double Tap maneuver).
registerCoreKind('checkModifiers', {
  id: 'declare',
  label: 'COG.Rows.Kind.Roll.declare.Label',
  hint: 'COG.Rows.Kind.Roll.declare.Hint',
  fields: ['option'],
  // `markOn` of the maneuver this row offers: whether ticking it marks the Skill that carries the row on any roll, or only on an Amazing Success
  option: {
    label: 'COG.Rows.Kind.Roll.declare.OptionLabel',
    choices: ['always', 'amazing'],
    default: 'always',
    labels: { always: 'COG.Rows.Kind.Roll.declare.Option.always', amazing: 'COG.Rows.Kind.Roll.declare.Option.amazing' }
  },
  appraise: () => pricedAs(0, 'other'),
  apply: {},
  summarize(row) {
    const labels = offeredLabels(row);
    const line = labels.length ? `Offers ${labels.join(', ')}` : 'Offers a situation';
    return row?.option === 'amazing' ? `${line}; marks on an Amazing Success` : line;
  }
});
