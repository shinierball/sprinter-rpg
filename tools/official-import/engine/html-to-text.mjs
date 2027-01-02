/**
 * tools/official-import/engine/html-to-text.mjs
 * PLAN 17.7b (design D8.2a.3). The module's HTML as text units, the way the PDF path's slicer gives paragraphs:
 * `htmlUnits(html, parse)` cuts a field into units (a paragraph, a list item, a heading), `unitsText(units)` joins them with the
 * PDF path's paragraph break. Nothing here reads a word for its meaning: a unit is cut only where the markup cuts it, and the
 * one split inside a unit is a lead label off its own element (`<strong>Rank 5:</strong> text`).
 *
 * `parse(html)` is injected and returns a document: `(html) => new DOMParser().parseFromString(html, 'text/html')` in the browser,
 * `linkedom` in a Node test. The output is plain text (the hydrator escapes and renders it as it does PDF text; rail 14 holds).
 *
 * A unit is `{ tag, text, lead?, rest?, emOnly?, quote?, inList?, unsupported? }`:
 *   tag          the element the unit came from (`p`, `li`, `h2`, `div`, `pre`), or `text` for a run of inline content between blocks
 *   text         the unit's text (a list item carries its bullet or number)
 *   lead, rest   a `p` (or `div`) that opens with `<strong>`/`<b>` ending in `:` (or followed by text starting `:`): the label word(s) without
 *                the colon, and the text after it
 *   emOnly       a `p` holding one `<em>`/`<i>` and nothing else (a printed keyword line)
 *   quote        the unit sits inside a `<blockquote>`
 *   inList       the unit sits inside a list item (`<li><p>Label: text</p></li>` is list text, never a labelled paragraph)
 *   unsupported  a `<table>`: no text, and the field gives no module text for the key it would fill
 */

/** The longest field read (17.2's `readBundle` cap). */
export const MAX_HTML_LENGTH = 1_000_000;
/** The mark a bulleted list item opens with: the PDF path's own bullet. */
export const BULLET = '• ';

const DROPPED = new Set(['img', 'picture', 'video', 'audio', 'iframe', 'object', 'script', 'style', 'template', 'noscript', 'svg', 'canvas']);
const HEADINGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
const CONTAINERS = new Set(['div', 'section', 'article', 'blockquote', 'aside', 'header', 'footer', 'main', 'nav', 'figure', 'figcaption', 'details', 'summary', 'dl', 'dt', 'dd', 'fieldset', 'form', 'address']);
const BLOCKS = new Set(['p', 'li', 'ul', 'ol', 'pre', 'table', 'hr', ...HEADINGS, ...CONTAINERS]);
const LEAD_TAGS = new Set(['strong', 'b']);
const EM_TAGS = new Set(['em', 'i']);
const LABELLED = new Set(['p', 'div']);

const ENRICHER = /@(?:UUID|Compendium|Actor|Item|JournalEntry|RollTable|Scene|Macro)\[[^\]]*\](?:\{([^}]*)\})?/g;
const INLINE_ROLL = /\[\[([^\]]*)\]\]/g;

const TEXT_NODE = 3;
const ELEMENT_NODE = 1;

const tagOf = (node) => (node.nodeType === ELEMENT_NODE ? String(node.localName ?? node.nodeName ?? '').toLowerCase() : '');
const children = (node) => Array.from(node.childNodes ?? []);
const isBlock = (node) => node.nodeType === ELEMENT_NODE && BLOCKS.has(tagOf(node));
const hasBlockChild = (node) => children(node).some((c) => isBlock(c) || (c.nodeType === ELEMENT_NODE && !DROPPED.has(tagOf(c)) && hasBlockChild(c)));
const collapse = (s) => s.replace(/\s+/g, ' ');

/** The text of a run of nodes: whitespace runs one space, `<br>` a line break, dropped elements nothing; inline elements unwrapped. */
function inlineText(nodes) {
  let out = '';
  for (const node of nodes) {
    if (node.nodeType === TEXT_NODE) { out += collapse(node.data ?? node.nodeValue ?? ''); continue; }
    if (node.nodeType !== ELEMENT_NODE) continue;
    const tag = tagOf(node);
    if (DROPPED.has(tag)) continue;
    if (tag === 'br') { out += '\n'; continue; }
    out += isBlock(node) ? ` ${inlineText(children(node))} ` : inlineText(children(node));
  }
  return out;
}

/** Rule 7 (enrichers, inline rolls) and rule 5 (each line trimmed and its spaces single), lines joined by `\n`. */
function finish(raw) {
  const lines = raw.replace(ENRICHER, (_m, label) => label ?? '').replace(INLINE_ROLL, (_m, inner) => inner)
    .split('\n').map((l) => collapse(l).trim()).filter(Boolean);
  return lines.join('\n');
}

const significant = (node) => !(node.nodeType === TEXT_NODE && !(node.data ?? node.nodeValue ?? '').trim()) && (node.nodeType === TEXT_NODE || (node.nodeType === ELEMENT_NODE && !DROPPED.has(tagOf(node))));

/** Rule 9: the lead label of a unit's first element, read at the label element's own end. */
function leadOf(nodes, text) {
  const first = nodes.filter(significant)[0];
  if (!first || first.nodeType !== ELEMENT_NODE || !LEAD_TAGS.has(tagOf(first))) return null;
  const label = finish(inlineText(children(first)));
  if (!label || !text.startsWith(label) || label.includes('\n')) return null;
  const after = text.slice(label.length);
  if (label.endsWith(':')) return { lead: label.slice(0, -1).trim(), rest: after.trim() };
  if (after.trimStart().startsWith(':')) return { lead: label.trim(), rest: after.trimStart().slice(1).trim() };
  return null;
}

/** Whether a unit's nodes are one `<em>`/`<i>` and nothing else. */
function isEmOnly(nodes) {
  const parts = nodes.filter(significant);
  return parts.length === 1 && parts[0].nodeType === ELEMENT_NODE && EM_TAGS.has(tagOf(parts[0]));
}

/** Cut one block (or a run of inline nodes) into a unit, or null when it is empty. */
function makeUnit(tag, nodes, ctx) {
  const text = finish(inlineText(nodes));
  if (!text) return null;
  const unit = { tag };
  const bullet = ctx.bullet?.mark ?? '';
  if (bullet) ctx.bullet.mark = '';
  unit.text = bullet + text;
  if (LABELLED.has(tag) && !ctx.inItem) {
    const read = leadOf(nodes, text);
    if (read) { unit.lead = read.lead; unit.rest = read.rest; }
    if (tag === 'p' && isEmOnly(nodes)) unit.emOnly = true;
  }
  if (ctx.quote) unit.quote = true;
  if (ctx.inItem) unit.inList = true;
  return unit;
}

function walkList(list, units, ctx) {
  const ordered = tagOf(list) === 'ol';
  let n = 0;
  for (const item of children(list)) {
    if (item.nodeType !== ELEMENT_NODE || DROPPED.has(tagOf(item))) continue;
    if (tagOf(item) !== 'li') { walkNodes([item], units, ctx); continue; }
    n += 1;
    walkNodes(children(item), units, { ...ctx, inItem: true, bullet: { mark: ordered ? `${n}. ` : BULLET } }, 'li');
  }
}

/** Walk sibling nodes, flushing each run of inline content as a unit (`ownTag`) and each block as its own. `ctx.bullet.mark` leads the first unit made. */
function walkNodes(nodes, units, ctx, ownTag = 'text') {
  let run = [];
  const flush = () => {
    const unit = makeUnit(ownTag, run, ctx);
    run = [];
    if (unit) units.push(unit);
  };
  for (const node of nodes) {
    if (node.nodeType !== ELEMENT_NODE) { run.push(node); continue; }
    const tag = tagOf(node);
    if (DROPPED.has(tag)) continue;
    if (!isBlock(node)) { run.push(node); continue; }
    flush();
    if (tag === 'hr') continue;
    if (tag === 'table') { units.push({ tag: 'table', text: '', unsupported: true }); continue; }
    if (tag === 'ul' || tag === 'ol') { walkList(node, units, { ...ctx, bullet: null }); continue; }
    if (CONTAINERS.has(tag) && hasBlockChild(node)) {
      walkNodes(children(node), units, { ...ctx, quote: ctx.quote || tag === 'blockquote' });
      continue;
    }
    const unit = makeUnit(tag, children(node), { ...ctx, quote: ctx.quote || tag === 'blockquote' });
    if (unit) units.push(unit);
  }
  flush();
}

/**
 * The text units of an HTML field.
 * @param {*} html any value: anything but a string up to {@link MAX_HTML_LENGTH} characters gives `[]` (Principle 4)
 * @param {(html: string) => Document} parse
 * @returns {object[]}
 */
export function htmlUnits(html, parse) {
  if (typeof html !== 'string' || !html.trim() || html.length > MAX_HTML_LENGTH) return [];
  const doc = parse(html);
  const root = doc?.body ?? doc?.documentElement;
  if (!root) return [];
  const units = [];
  walkNodes(children(root), units, { bullet: null, quote: false });
  return units;
}

/** The units' text joined by the PDF path's paragraph break (`\n\n`); a unit with no text is left out. */
export const unitsText = (units) => (Array.isArray(units) ? units : []).map((u) => u?.text).filter((t) => typeof t === 'string' && t).join('\n\n');
