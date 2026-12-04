/**
 * How a Mob or NPC reacts to a crawler, and how a merchant prices for one. A reaction is a row of a `reactions` array on
 * an item: a `bearer` row is the holder's own reaction to whoever matches its condition (the other party reads as
 * `subject.*`), an `other` row is how those who match react to the holder. This module only collects them; the kinds
 * report and write nothing, and no roll or token changes here.
 */
import { buildRollContext } from '../roll/roll-context.mjs';
import { evaluateRows } from '../roll/damage-modifiers.mjs';
import { applyRowKind, rowKindOf } from '../row-kinds.mjs';
import { firstScalar } from '../first-scalar.mjs';
import { langText } from '../lang-text.mjs';
import { notorietyOf } from '../character/notoriety.mjs';
import { PERCENT_MAX } from '../../data/rules/merchant-rules.mjs';
import { SOCIAL_CHECK_ANY } from '../../data/tag-vocabulary.mjs';
import { matchesTagQuery } from '../tag/tag-query.mjs';
import { CHECK_TAGS } from '../tag/tag-mechanics.mjs';
import { PATRON_ATTITUDES } from '../patron/patronage-state.mjs';

const ARRAY = 'reactions';
const text = langText({
  'COG.Patron.Audition.Attitude.opposed': 'Opposed',
  'COG.Patron.Audition.Attitude.reluctant': 'Reluctant',
  'COG.Patron.Audition.Attitude.willing': 'Willing',
  'COG.Patron.Audition.Attitude.enthusiastic': 'Enthusiastic',
  'COG.Reactions.Price': '{percent}% off',
  'COG.Reactions.Targeting.enraged': 'Enraged',
  'COG.Reactions.Targeting.dissuaded': 'Dissuaded',
  'COG.Reactions.Check.advantage': 'Advantage on social checks',
  'COG.Reactions.Check.disadvantage': 'Disadvantage on social checks',
  'COG.Reactions.Check.Line': '{observer}: {label}',
  'COG.Reactions.NotorietyBadge': 'N {value}',
  'COG.Reactions.NotorietyTip': 'Notoriety {value}',
  'COG.Reactions.From': 'From {source}'
});

/** The empty result of a collection: one list per kind. */
const emptyReactions = () => ({ attitude: [], targeting: [], price: [], note: [], check: [] });

/** The Notoriety a row requires of the party reacted to, 0 for none (Principle 4: through `firstScalar`). */
const minimumOf = (row) => Math.max(0, Math.trunc(Number(firstScalar(row?.notoriety, 0))) || 0);

/**
 * The matching rows of one holder in one direction, each run through its kind's `react` handler into `acc`. The party
 * reacted to is always `other`, so a row that requires more Notoriety than `other` has is skipped here, the one place
 * the field is read.
 */
function gather(acc, holder, party, reactor) {
  const context = buildRollContext({ actor: holder, phase: 'reaction', other: party, otherRole: 'subject' });
  const reactedTo = reactor === 'bearer' ? party : holder;
  const notoriety = notorietyOf(reactedTo);
  for (const { source, row, key } of evaluateRows(holder, ARRAY, context)) {
    if ((row.reactor || 'bearer') !== reactor || minimumOf(row) > notoriety) continue;
    const { def } = rowKindOf(ARRAY, row);
    if (!def) continue;
    const label = row.label || source?.name || '';
    applyRowKind(ARRAY, def, 'react', acc, row, { actor: holder, source: source?.name ?? '', label, key, context, tags: context.tags });
  }
}

/**
 * Every reaction between an observer and another party, grouped by kind (the readout, the price and the social-check lines read it). The observer's own `bearer` rows are read with
 * the other party as `subject.*`; the other party's `other` rows are read with the observer as `subject.*`. A bearer row
 * the other party holds does not make the observer react, and an `other` row the observer holds does not either.
 * @param {object|null} observer a Mob or NPC (any actor)
 * @param {object|null} other the party reacted to, usually a crawler
 * @returns {{ attitude: object[], targeting: object[], price: object[], note: object[], check: object[] }}
 */
function reactionsBetween(observer, other) {
  const acc = emptyReactions();
  if (!observer || !other || observer === other) return acc;
  gather(acc, observer, other, 'bearer');
  gather(acc, other, observer, 'other');
  return acc;
}

/**
 * The price reactions a merchant has toward a trader, as the percent off to suggest to the GM. The sum of the rows'
 * whole-percent values is kept between 0 and `PERCENT_MAX`: no markups, never more than the whole price.
 * @returns {{ percent: number, labels: string[] }}
 */
export function reactionPriceDiscount(merchant, trader) {
  const rows = reactionsBetween(merchant, trader).price.map((entry) => ({ percent: Math.trunc(Number(firstScalar(entry.value, 0))) || 0, label: entry.label }));
  const total = rows.reduce((sum, r) => sum + r.percent, 0);
  return { percent: Math.min(PERCENT_MAX, Math.max(0, total)), labels: rows.filter((r) => r.percent > 0 && r.label).map((r) => r.label) };
}

/**
 * The worst attitude an observer has toward another party: the lowest rung of `PATRON_ATTITUDES` among its `attitude`
 * reactions, since an item only lifts hostility and the memory of a skull outweighs a lanyard's tolerance.
 * @returns {string|null} a `PATRON_ATTITUDES` id, or null when no `attitude` row matches
 */
export function attitudeBetween(observer, other) {
  const rungs = reactionsBetween(observer, other).attitude.map((entry) => PATRON_ATTITUDES.indexOf(entry.option)).filter((at) => at >= 0);
  return rungs.length ? PATRON_ATTITUDES[Math.min(...rungs)] : null;
}

/**
 * The lines a social Skill Check shows its roller: one per `check` reaction the observer has toward the roller (the
 * observer's own `bearer` rows and the roller's `other` rows, as `reactionsBetween` reads them). Empty unless the
 * observer is another actor, the check is not an attack and its tags match `SOCIAL_CHECK_ANY`. The context is read for
 * that gate only; each row's condition is judged in `reactionsBetween`'s own context.
 * @param {object} roller the actor rolling
 * @param {object|null} observer the creature that reacts (the opposed foe, else the first target)
 * @param {{ tags?: Set<string>|string[] }} context the roll's context before situations
 * @returns {{ key: string, mode: 'advantage'|'disadvantage', label: string }[]}
 */
export function reactionCheckLines(roller, observer, context) {
  if (!observer || !roller || observer === roller) return [];
  const tags = context?.tags ?? [];
  if (matchesTagQuery(tags, [CHECK_TAGS.attack])) return [];
  if (!matchesTagQuery(tags, { any: [...SOCIAL_CHECK_ANY] })) return [];
  return reactionsBetween(observer, roller).check.map((entry) => ({
    key: entry.key,
    mode: entry.option === 'advantage' ? 'advantage' : 'disadvantage',
    label: text('COG.Reactions.Check.Line', { observer: observer.name ?? '', label: entry.label || entry.source })
  }));
}

const ATTITUDE_TONES = Object.freeze({ opposed: 'danger', reluctant: 'muted', willing: 'good', enthusiastic: 'good' });
const TARGETING_TONES = Object.freeze({ enraged: 'danger', dissuaded: 'good' });

/** One entry as a chip: its text, a tooltip naming where it came from, and a tone (a theme colour class). */
function chipOf(entry) {
  const tip = [entry.label, entry.source && entry.source !== entry.label ? text('COG.Reactions.From', { source: entry.source }) : ''].filter(Boolean).join(' · ');
  switch (entry.kind) {
    case 'attitude': return { text: text(`COG.Patron.Audition.Attitude.${entry.option}`), tooltip: tip, tone: ATTITUDE_TONES[entry.option] ?? 'muted' };
    case 'targeting': return { text: text(`COG.Reactions.Targeting.${entry.option}`), tooltip: tip, tone: TARGETING_TONES[entry.option] ?? 'muted' };
    case 'price': return { text: text('COG.Reactions.Price', { percent: Math.trunc(entry.value) }), tooltip: tip, tone: 'good' };
    case 'check': return { text: text(`COG.Reactions.Check.${entry.option}`), tooltip: tip, tone: entry.option === 'advantage' ? 'good' : 'danger' };
    default: return { text: entry.label || entry.source, tooltip: entry.source && entry.label ? text('COG.Reactions.From', { source: entry.source }) : '', tone: 'muted' };
  }
}

/**
 * The GM's readout for one observer: a row for each party that has at least one reaction with it, with the party's name,
 * its Notoriety (shown as a badge only above 0) and one chip per reaction. All text is precomputed here and escaped when
 * rendered.
 * @param {object} observer
 * @param {object[]} others the parties to read against
 * @returns {{ name: string, notoriety: number, badge: string, badgeTip: string, chips: { text: string, tooltip: string, tone: string }[] }[]}
 */
export function reactionReadout(observer, others) {
  const rows = [];
  for (const other of others ?? []) {
    const found = reactionsBetween(observer, other);
    const chips = Object.values(found).flat().map(chipOf);
    if (!chips.length) continue;
    const notoriety = notorietyOf(other);
    rows.push({
      name: other.name ?? '', notoriety, chips,
      badge: notoriety > 0 ? text('COG.Reactions.NotorietyBadge', { value: notoriety }) : '',
      badgeTip: notoriety > 0 ? text('COG.Reactions.NotorietyTip', { value: notoriety }) : ''
    });
  }
  return rows;
}
