/**
 * tools/official-import/engine/module-blocks.mjs
 * PLAN 17.7b (design D8.2a.2). The block the hydrator would get from a PDF, built from the publisher's own
 * document: the same source keys (`name`, `body`, `quote`, `fields.<key>`, `items[<id>].name|effects`), taken from the fields
 * the official document has of its own. Pure; `parse` is injected (`html-to-text.mjs`).
 *
 * The routing is the PDF path's grammar applied to units the publisher's HTML already separates (Question 6372 a): a type line
 * (a first paragraph that is one `<em>`), a quote (a blockquote, or the first paragraph after the type line that opens with a
 * quotation mark), and a labelled paragraph (`<strong>Label:</strong>` or a plain `Label:`, the label in the kind's list). No
 * text inside a unit is read for meaning, and the only cut ever made is the lead label off its own paragraph. A key the table
 * does not give is absent from the block, so the merge keeps the PDF's (or, in a world with no PDF, the hydrator empties and
 * flags the path, D8.6). Mechanics are never read (Directive 4, Principle 2).
 */
import { grammarFor } from '#system/src/sourcery/grammars.mjs';
import { normalizeHeading } from '#system/src/sourcery/normalize.mjs';
import { readTypeLine } from '#system/src/sourcery/type-line.mjs';
import { htmlUnits, unitsText } from './html-to-text.mjs';

/**
 * Labels the publisher's HTML carries that the PDF grammar does not read, per kind: a label word (as `normalizeHeading` spells it)
 * to the source key it fills. Today only a condition's duration: the PDF reads a condition as a table row with cells, not labels.
 */
export const MODULE_LABELS = Object.freeze({ debuff: Object.freeze({ duration: 'duration' }) });

/** The opening marks of a printed quote (the grammars' rule). */
const QUOTE_MARKS = ['“', '"', '‘'];
/** The longest label read from a plain `Label:` paragraph. */
const MAX_LABEL_LENGTH = 40;
/** The kinds whose description is one field `system.description` routed by the grammar. */
const ROUTED_KINDS = Object.freeze(['skill', 'spell', 'race', 'class', 'gear']);
const RANK_KEY = /^rank\d+$/;

const isRecord = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const asText = (v) => (typeof v === 'string' ? v.trim() : '');
/** Text of an HTML field with a block that cannot be read (a table) giving nothing. */
export const fieldText = (html, parse) => {
  const units = htmlUnits(html, parse);
  return units.some((u) => u.unsupported) ? '' : unitsText(units);
};
const joinKey = (a, b) => (a ? `${a}\n\n${b}` : b);

/** The label a unit opens with and the text after it, or null: a `<p>` outside any list item (never an `<li>`, its paragraph, a heading or an `<ol>` item) only. */
function labelOf(unit) {
  if (unit.tag !== 'p' || unit.inList) return null;
  if (unit.lead !== undefined) return { label: normalizeHeading(unit.lead), rest: unit.rest };
  const at = unit.text.indexOf(':');
  if (at <= 0 || at > MAX_LABEL_LENGTH) return null;
  return { label: normalizeHeading(unit.text.slice(0, at)), rest: unit.text.slice(at + 1).trim() };
}

/**
 * Route a field's units to source keys by the kind's grammar (D8.2a.2, rules 1 to 4).
 * @param {object[]} units `htmlUnits` of the field
 * @param {string} kind our Sourcery kind
 * @returns {{ quote: string, body: string, fields: Record<string, string>, blocked: boolean }}
 *   `blocked`: a table sat in the body (the module gives no `body`, D8.2a.3 rule 8)
 */
export function routeUnits(units, kind) {
  const grammar = grammarFor(kind) ?? { labels: {} };
  const labels = { ...grammar.labels, ...(MODULE_LABELS[kind] ?? {}) };
  const bodyLabels = new Set(grammar.bodyLabels ?? []);
  let rest = Array.isArray(units) ? [...units] : [];
  // Rule 1: the type line is mechanics.
  if (grammar.typeLine && rest[0]?.tag === 'p' && rest[0].emOnly) rest = rest.slice(1);
  // Rule 2: the quote.
  let quote = '';
  if (grammar.quote && rest.length && (rest[0].quote || QUOTE_MARKS.some((m) => rest[0].text.startsWith(m)))) {
    quote = rest[0].text;
    rest = rest.slice(1);
  }
  const fields = {};
  const body = [];
  let blocked = false;
  for (const unit of rest) {
    if (unit.unsupported) { blocked = true; continue; }
    const read = labelOf(unit);
    const key = read && !bodyLabels.has(read.label) && Object.hasOwn(labels, read.label) ? labels[read.label] : undefined;
    if (key === undefined) { body.push(unit.text); continue; }
    if (key === null) continue; // a mechanics label: dropped
    if (read.rest) fields[key] = joinKey(fields[key] ?? '', read.rest);
  }
  return { quote, body: blocked ? '' : body.join('\n\n'), fields, blocked };
}

/** `fields.rank5|10|15` of a skill's or spell's `system.upgrades`: the paragraph whose lead is exactly `Rank N`, its text after the lead (Decision E a). */
function rankFields(html, kind, parse) {
  const labels = grammarFor(kind)?.labels ?? {};
  const out = {};
  for (const unit of htmlUnits(html, parse)) {
    if (unit.unsupported || unit.tag !== 'p' || unit.lead === undefined || !unit.rest) continue;
    const key = labels[normalizeHeading(unit.lead)];
    if (typeof key === 'string' && RANK_KEY.test(key)) out[key] = joinKey(out[key] ?? '', unit.rest);
  }
  return out;
}

/** A condition: the units before the first `Duration:` paragraph are the description, that paragraph's text the duration. */
function conditionFields(units) {
  const at = units.findIndex((u) => {
    const read = labelOf(u);
    return read && MODULE_LABELS.debuff[read.label] === 'duration';
  });
  const before = (at < 0 ? units : units.slice(0, at)).filter((u) => !u.unsupported);
  const fields = {};
  const description = unitsText(before);
  if (description) fields.description = description;
  if (at >= 0) {
    const duration = labelOf(units[at]).rest;
    if (duration) fields.duration = duration;
  }
  return fields;
}

/** The attacks of a mob that the recipe pairs: `{ <our item _id>: { name?, effects? } }`. */
function attackItems(doc, entry, parse) {
  const theirs = new Map((Array.isArray(doc?.items) ? doc.items : []).filter((i) => isRecord(i) && i.type === 'attack').map((i) => [i._id, i]));
  const out = {};
  for (const [ours, id] of Object.entries(isRecord(entry?.items) ? entry.items : {})) {
    const item = theirs.get(id);
    if (!item) continue;
    const value = {};
    const name = asText(item.name);
    if (name) value.name = name;
    const effects = fieldText(item.system?.description, parse);
    if (effects) value.effects = effects;
    if (Object.keys(value).length) out[ours] = value;
  }
  return out;
}

/**
 * The module's block for one document (D8.2a.2's table).
 * @param {object} doc the official document (Item, Actor, ActiveEffect)
 * @param {string} kind our Sourcery kind (`skill`, `spell`, `race`, `class`, `mob`, `debuff`, `buff`, `gear`, `character`, `achievement`)
 * @param {{ name?: false, items?: Record<string, string> }|null} entry the document's match recipe entry
 * @param {(html: string) => Document} parse
 * @returns {{ name?: string, body?: string, quote?: string, fields?: Record<string, string>, items?: Record<string, object> }|null}
 *   null when the table gives nothing for the kind or the document
 */
export function moduleBlock(doc, kind, entry, parse) {
  if (!isRecord(doc)) return null;
  const block = {};
  const fields = {};
  const system = isRecord(doc.system) ? doc.system : {};
  const name = asText(doc.name);
  if (name && entry?.name !== false && kind !== 'character') block.name = name;

  if (ROUTED_KINDS.includes(kind)) {
    const routed = routeUnits(htmlUnits(system.description, parse), kind);
    if (routed.quote) block.quote = routed.quote;
    if (routed.body) block.body = routed.body;
    Object.assign(fields, routed.fields);
    if (kind === 'skill' || kind === 'spell') {
      const limitations = fieldText(system.limitations, parse);
      if (limitations) fields.limitations = limitations;
      Object.assign(fields, rankFields(system.upgrades, kind, parse));
    }
  } else if (kind === 'mob') {
    const notes = fieldText(system.notes, parse);
    if (notes) fields.notes = notes;
    const words = typeof system.descriptors === 'string' ? readTypeLine(system.descriptors)?.wordsText : '';
    if (words) fields.creature = words;
    const items = attackItems(doc, entry, parse);
    if (Object.keys(items).length) block.items = items;
  } else if (kind === 'debuff') {
    Object.assign(fields, conditionFields(htmlUnits(doc.description, parse)));
  } else if (kind === 'buff') {
    const body = fieldText(doc.description, parse);
    if (body) block.body = body;
  } else if (kind === 'achievement') {
    // 17.9b0 (D9.1.3): their description is the printed quoted paragraph (the field map sends `body` to `system.quote`); no routing.
    const body = fieldText(system.description, parse);
    if (body) block.body = body;
    const reward = fieldText(system.reward, parse);
    if (reward) fields.reward = reward;
    const contents = (Array.isArray(system.contents) ? system.contents : []).map((c) => asText(c?.name)).filter(Boolean);
    if (contents.length) fields.contents = contents.reduce(joinKey, '');
  } else if (kind === 'character') {
    for (const [key, source] of [['crawlerNumber', 'crawlerNumber'], ['gender', 'pronouns']]) if (asText(system[source])) fields[key] = asText(system[source]);
    for (const key of ['pastTrauma', 'looseEnds', 'regrets']) {
      const text = fieldText(system[key], parse);
      if (text) fields[key] = text;
    }
  } else return null;

  if (Object.keys(fields).length) block.fields = fields;
  return Object.keys(block).length ? block : null;
}
