/** Core kinds of `reactions`, registered at import. A kind only reports: `react` pushes one plain entry and writes nothing. */
import { registerCoreKind, pricedAs } from './registry.mjs';
import { tierLevel } from '../../data/rules/value-rules.mjs';
import { PATRON_ATTITUDES } from '../patron/patronage-state.mjs';

const ATTITUDE_LABELS = Object.fromEntries(PATRON_ATTITUDES.map((id) => [id, `COG.Patron.Audition.Attitude.${id}`]));
const TARGETING_OPTIONS = Object.freeze(['enraged', 'dissuaded']);
const TARGETING_LABELS = Object.fromEntries(TARGETING_OPTIONS.map((id) => [id, `COG.Rows.Kind.Reaction.targeting.Option.${id}`]));

const CHECK_OPTIONS = Object.freeze(['advantage', 'disadvantage']);
const CHECK_LABELS = Object.fromEntries(CHECK_OPTIONS.map((id) => [id, `COG.Rows.Kind.Reaction.check.Option.${id}`]));

const capitalized = (word) => (word ? word[0].toUpperCase() + word.slice(1) : '');
const optionOf = (row, fallback = '') => (typeof row.option === 'string' && row.option.trim()) || fallback;
const withNotoriety = (text, row) => (Number(row.notoriety) > 0 ? `${text} (Notoriety ${Math.trunc(Number(row.notoriety))}+)` : text);

/**
 * The handler of one kind: the entry names the kind, the option the row chose (or the kind's default), the row's value, its
 * direction and lapse (so a reader can tell a row the holder reacts with from one others react to, and a row that turns
 * hostile when the item comes off), and where it came from.
 */
function reportInto(kind, defaultOption = '') {
  return (acc, row, ctx) => {
    // `evaluateRows` already drops a disabled row; a caller that hands one in directly gets the same answer
    if (row.disabled === true) return false;
    (acc[kind] ??= []).push({
      kind: row.kind || kind, option: optionOf(row, defaultOption), value: Number(row.value) || 0, reactor: row.reactor || 'bearer', lapse: row.lapse || '',
      label: ctx.label, source: ctx.source, key: ctx.key
    });
  };
}

registerCoreKind('reactions', {
  id: 'attitude',
  label: 'COG.Rows.Kind.Reaction.attitude.Label',
  hint: 'COG.Rows.Kind.Reaction.attitude.Hint',
  fields: ['option'],
  // How others react to the bearer is a minor benefit (core p. 159: a conditional Advantage).
  appraise(row, ctx) { return pricedAs(tierLevel('minor', ctx.prices), 'other'); },
  option: { label: 'COG.Rows.Kind.Reaction.attitude.OptionLabel', choices: [...PATRON_ATTITUDES], default: 'reluctant', labels: ATTITUDE_LABELS },
  apply: { react: reportInto('attitude', 'reluctant') },
  summarize: (row) => withNotoriety(capitalized(optionOf(row, 'reluctant')), row)
});
registerCoreKind('reactions', {
  id: 'targeting',
  label: 'COG.Rows.Kind.Reaction.targeting.Label',
  hint: 'COG.Rows.Kind.Reaction.targeting.Hint',
  fields: ['option'],
  // How others react to the bearer is a minor benefit (core p. 159: a conditional Advantage).
  appraise(row, ctx) { return pricedAs(tierLevel('minor', ctx.prices), 'other'); },
  option: { label: 'COG.Rows.Kind.Reaction.targeting.OptionLabel', choices: [...TARGETING_OPTIONS], default: 'enraged', labels: TARGETING_LABELS },
  apply: { react: reportInto('targeting', 'enraged') },
  summarize: (row) => withNotoriety(capitalized(optionOf(row, 'enraged')), row)
});
registerCoreKind('reactions', {
  id: 'check',
  label: 'COG.Rows.Kind.Reaction.check.Label',
  hint: 'COG.Rows.Kind.Reaction.check.Hint',
  fields: ['option'],
  // How others react to the bearer is a minor benefit (core p. 159: a conditional Advantage).
  appraise(row, ctx) { return pricedAs(tierLevel('minor', ctx.prices), 'other'); },
  option: { label: 'COG.Rows.Kind.Reaction.check.OptionLabel', choices: [...CHECK_OPTIONS], default: 'disadvantage', labels: CHECK_LABELS },
  apply: { react: reportInto('check', 'disadvantage') },
  summarize: (row) => withNotoriety(capitalized(optionOf(row, 'disadvantage')), row)
});
registerCoreKind('reactions', {
  id: 'price',
  label: 'COG.Rows.Kind.Reaction.price.Label',
  hint: 'COG.Rows.Kind.Reaction.price.Hint',
  fields: ['value'],
  // A percent off what is bought is a trade discount: one Stat level a percent (Question 2967 b).
  appraise(row) { return pricedAs(Math.max(0, Math.trunc(Number(row.value) || 0)), 'stat'); },
  apply: { react: reportInto('price') },
  summarize: (row) => withNotoriety(`${Math.trunc(Number(row.value) || 0)}% off`, row)
});
registerCoreKind('reactions', {
  id: 'note',
  label: 'COG.Rows.Kind.Reaction.note.Label',
  hint: 'COG.Rows.Kind.Reaction.note.Hint',
  fields: [],
  apply: { react: reportInto('note') },
  summarize: (row) => withNotoriety(String(row.label ?? '').trim(), row)
});
