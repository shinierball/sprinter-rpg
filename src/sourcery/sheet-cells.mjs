/**
 * src/sourcery/sheet-cells.mjs
 * The cell reader for printed character sheets (10.96e). Pure.
 *
 * A filled sheet's values are a flattened form layer: pdf.js returns them as text items whose content order bears no
 * relation to their place on the page, so the heading-and-paragraph slicer cannot read them. A value is instead the text of
 * the items whose baseline origin lies inside a fixed box of the sheet template. Boxes are in PDF points, y growing upward
 * as `TextSource` gives it, half-open (`x0 <= x < x1`, `y0 <= y < y1`) so stacked rows never share an item.
 *
 * The recipe file (`src/content/sourcery/<book>.sheets.json`, public: boxes, key names, ids and hashes, no text):
 *   { book, templates: { <name>: { pages, cells: { <cellId>: { page, box: [x0, y0, x1, y1], lines?: 'one' | 'many', required?: true } } } },
 *     sheets: [ { id, template, pageHint, key, cells?: { <cellId>: <a template cell> }, fields: { <source key>: <cellId> }, items?: [ { id, name: <cellId>, text?: <cellId> } ],
 *                 check?: { <target path>: <16 hex> } } ] }
 * A sheet's own `cells` replace or add to the template's for that sheet only. `key` is the `textCheck` of the `name` cell, a space, and the `level` cell: it identifies the page by what it holds and
 * reads no number from it. `check` is the `textCheck` of each filled path's reviewed text, as an anchors entry's.
 */
import { itemsToText } from './runs.mjs';
import { textCheck } from './hash.mjs';
import { isSourceKey, readTargetPath } from './anchors.mjs';
import { MIN_FRACTION } from './import-plan.mjs';
import { BOOKS } from './canon.mjs';
import { firstScalar } from '../utils/first-scalar.mjs';

/**
 * How many pages either side of a sheet's `pageHint` (corrected by the book's shift) the resolver looks for its key. Read only
 * inside this module until `planCharacters` passes it.
 */
export const SHEET_PAGE_WINDOW = 4;
/** The two cells whose text makes up a sheet's `key` (in this order, joined by one space). Every template must hold both. */
const KEY_CELLS = Object.freeze(['name', 'level']);
/** Two items are on one line when their baselines differ by less than this share of the larger size (`itemsToText`'s test). */
const SAME_LINE = 0.4;

const SHEET_ID = /^dccchr\d{10}$/;
const EMBEDDED_ID = /^dccce\d{11}$/;
const CELL_ID = /^[A-Za-z0-9.]{1,40}$/;
const TEMPLATE_ID = /^[a-z0-9-]{1,40}$/;
const CHECK = /^[0-9a-f]{16}$/;
const MAX_TEMPLATE_PAGES = 4;
const MAX_CELLS = 400;
const MAX_SHEETS = 200;
const MAX_ITEMS = 100;
const MAX_PAGE_HINT = 9999;
const LINES = Object.freeze(['one', 'many']);
const CELL_KEYS = new Set(['page', 'box', 'lines', 'required']);
const SHEET_KEYS = new Set(['id', 'template', 'pageHint', 'key', 'cells', 'fields', 'items', 'check']);

const isRecord = v => !!v && typeof v === 'object' && !Array.isArray(v);
const scalar = raw => { const v = firstScalar(raw); return typeof v === 'string' ? v.trim() : ''; };
const int = (raw, max, min = 0) => (Number.isInteger(raw) && raw >= min && raw <= max ? raw : null);
const cellId = raw => { const v = scalar(raw); return CELL_ID.test(v) ? v : ''; };

/** One template cell `{ page, box, lines, required }`, or null (with its problem pushed). */
function readCell(template, id, raw, pages, problems) {
  const at = `${template}.${String(id).slice(0, 40)}`;
  if (!CELL_ID.test(id) || !isRecord(raw)) { problems.push(`${at}: cell dropped, not an object or its id is malformed`); return null; }
  for (const k of Object.keys(raw)) if (!CELL_KEYS.has(k)) problems.push(`${at}: unknown key ${k.slice(0, 24)} dropped`);
  const page = int(raw.page, pages - 1);
  const box = raw.box;
  const ok = Array.isArray(box) && box.length === 4 && box.every(n => typeof n === 'number' && Number.isFinite(n)) && box[0] < box[2] && box[1] < box[3];
  if (page === null || !ok) { problems.push(`${at}: cell dropped, page or box is malformed`); return null; }
  const cell = { page, box: [...box], lines: 'one', required: false };
  if (raw.lines !== undefined) {
    if (LINES.includes(raw.lines)) cell.lines = raw.lines; else problems.push(`${at}: lines ignored, it is one or many`);
  }
  if (raw.required !== undefined) {
    if (typeof raw.required === 'boolean') cell.required = raw.required; else problems.push(`${at}: required ignored, it is true or false`);
  }
  return cell;
}

/** One template `{ pages, cells }`, or null. A template without the key cells could never resolve a sheet. */
function readTemplate(name, raw, problems) {
  if (!isRecord(raw)) { problems.push(`${name}: template dropped, not an object`); return null; }
  const pages = int(raw.pages, MAX_TEMPLATE_PAGES, 1);
  if (pages === null || !isRecord(raw.cells) || Object.keys(raw.cells).length > MAX_CELLS) { problems.push(`${name}: template dropped, pages or cells malformed`); return null; }
  const cells = {};
  for (const [id, c] of Object.entries(raw.cells)) {
    const cell = readCell(name, id, c, pages, problems);
    if (cell) cells[id] = cell;
  }
  const missing = KEY_CELLS.find(k => !cells[k]);
  if (missing) { problems.push(`${name}: template dropped, it has no ${missing} cell`); return null; }
  return { pages, cells };
}

/** One sheet, or null. `templates` is the file's own, so a cell id that no template cell answers is caught here. */
function readSheet(raw, templates, problems) {
  if (!isRecord(raw)) { problems.push('sheet dropped, not an object'); return null; }
  const id = scalar(raw.id);
  if (!SHEET_ID.test(id)) { problems.push('sheet dropped, its id is malformed'); return null; }
  for (const k of Object.keys(raw)) if (!SHEET_KEYS.has(k)) problems.push(`${id}: unknown key ${k.slice(0, 24)} dropped`);
  const template = scalar(raw.template);
  const t = Object.hasOwn(templates, template) ? templates[template] : null;
  if (!t) { problems.push(`${id}: sheet dropped, unknown template`); return null; }
  const pageHint = int(raw.pageHint, MAX_PAGE_HINT, 1);
  const key = scalar(raw.key).toLowerCase();
  if (pageHint === null || !CHECK.test(key)) { problems.push(`${id}: sheet dropped, pageHint or key is malformed`); return null; }
  const sheet = { id, template, pageHint, key, cells: {}, fields: {}, items: [], check: {} };
  // A sheet whose rows sit elsewhere than the template's (a taller row above them) carries its own boxes for those cells.
  if (isRecord(raw.cells)) {
    for (const [cid, c] of Object.entries(raw.cells)) {
      const cell = readCell(id, cid, c, t.pages, problems);
      if (cell) sheet.cells[cid] = cell;
    }
  } else if (raw.cells !== undefined) problems.push(`${id}: cells ignored`);
  const known = c => Object.hasOwn(t.cells, c) || Object.hasOwn(sheet.cells, c);
  if (isRecord(raw.fields)) {
    for (const [source, c] of Object.entries(raw.fields)) {
      const cell = cellId(c);
      if (isSourceKey(source) && known(cell)) sheet.fields[source] = cell; else problems.push(`${id}: field ${source.slice(0, 40)} ignored`);
    }
  } else if (raw.fields !== undefined) problems.push(`${id}: fields ignored`);
  const itemList = raw.items; // embedded-item mappings (not a document's items collection)
  if (Array.isArray(itemList) && itemList.length <= MAX_ITEMS) {
    const seen = new Set();
    for (const r of itemList) {
      const itemId = isRecord(r) ? scalar(r.id) : '';
      const name = isRecord(r) ? cellId(r.name) : '';
      const text = isRecord(r) && r.text !== undefined ? cellId(r.text) : '';
      const stray = isRecord(r) && Object.keys(r).some(k => !['id', 'name', 'text'].includes(k));
      if (!EMBEDDED_ID.test(itemId) || seen.has(itemId) || !known(name) || (r.text !== undefined && !known(text)) || stray) { problems.push(`${id}: item ${itemId.slice(0, 20)} ignored`); continue; }
      seen.add(itemId);
      sheet.items.push({ id: itemId, name, ...(text ? { text } : {}) });
    }
  } else if (raw.items !== undefined) problems.push(`${id}: items ignored`);
  if (isRecord(raw.check)) {
    for (const [target, h] of Object.entries(raw.check)) {
      const path = readTargetPath(target);
      const hash = typeof h === 'string' ? h.toLowerCase() : '';
      if (path && CHECK.test(hash)) sheet.check[path] = hash; else problems.push(`${id}: check entry ${target.slice(0, 40)} ignored`);
    }
  } else if (raw.check !== undefined) problems.push(`${id}: check ignored`);
  return sheet;
}

/**
 * Sanitise a sheets file. Never trusts the types: a malformed cell, template or sheet is dropped with one problem line, an
 * unknown key is dropped and reported, duplicate sheet ids keep the first. `sheets: []`, or no `sheets`, is valid (the
 * templates come before the sheets are authored).
 * @param {unknown} raw
 * @returns {{ book: string, templates: Record<string, { pages: number, cells: Record<string, { page: number, box: number[], lines: 'one'|'many', required: boolean }> }>, sheets: object[], problems: string[] }}
 */
export function readSheetsFile(raw) {
  const problems = [];
  if (!isRecord(raw)) return { book: '', templates: {}, sheets: [], problems: ['sheets file is not an object'] };
  const book = scalar(raw.book).slice(0, 64);
  const templates = {};
  if (isRecord(raw.templates)) {
    for (const [name, t] of Object.entries(raw.templates)) {
      if (!TEMPLATE_ID.test(name)) { problems.push(`template ${name.slice(0, 40)} dropped, malformed id`); continue; }
      const template = readTemplate(name, t, problems);
      if (template) templates[name] = template;
    }
  } else problems.push('sheets file has no templates object');
  const sheets = [];
  const seen = new Set();
  if (raw.sheets !== undefined && !Array.isArray(raw.sheets)) problems.push('sheets list ignored, not an array');
  for (const r of Array.isArray(raw.sheets) ? raw.sheets.slice(0, MAX_SHEETS) : []) {
    const sheet = readSheet(r, templates, problems);
    if (!sheet) continue;
    if (seen.has(sheet.id)) { problems.push(`${sheet.id}: duplicate sheet id ignored`); continue; }
    seen.add(sheet.id);
    sheets.push(sheet);
  }
  return { book, templates, sheets, problems };
}

/**
 * The rows of text inside a box: the items of one page whose baseline origin is in `box` (half-open), grouped into lines top
 * first, each line's items left to right whatever their content order. Two items are on one line when their baselines differ by
 * less than `SAME_LINE` of the larger size. The authoring tool reads a free-flowing region (a sheet's accessory lines) through the
 * same grouping the importer reads a cell with.
 * @param {{ str: string, x: number, y: number, size: number, w: number, rotated?: boolean }[]} pageItems one page's items
 * @param {number[]} box `[x0, y0, x1, y1]`
 * @returns {{ y: number, size: number, items: object[] }[]} `y` is the first (highest) item's baseline
 */
export function rowsInBox(pageItems, box) {
  const [x0, y0, x1, y1] = box;
  const inside = (Array.isArray(pageItems) ? pageItems : []).filter(it => !it.rotated && it.x >= x0 && it.x < x1 && it.y >= y0 && it.y < y1);
  const rows = [];
  for (const it of [...inside].sort((a, b) => b.y - a.y)) {
    const row = rows[rows.length - 1];
    if (row && row.y - it.y < Math.max(row.size, it.size) * SAME_LINE) { row.items.push(it); row.size = Math.max(row.size, it.size); } else rows.push({ y: it.y, size: it.size, items: [it] });
  }
  for (const row of rows) row.items.sort((a, b) => a.x - b.x);
  return rows;
}

/**
 * The text of one cell: the items inside `box`, read top line first and each line left to right (`rowsInBox`). A visible gap
 * between two runs on a line reads as one space and abutting runs as none (`itemsToText`), so a value printed as two runs reads
 * `"1 1"` or `"11"` by how it is laid out; nothing reads a number from a cell, a value is hashed or hydrated as words, and the
 * authoring tool uses this same function.
 * @param {{ str: string, x: number, y: number, size: number, w: number, rotated?: boolean }[]} pageItems one page's items
 * @param {number[]} box `[x0, y0, x1, y1]`
 * @param {{ lines?: 'one'|'many' }} [options] `many` joins the rows with one space; `one` (default) keeps `itemsToText`'s newlines
 * @returns {string}
 */
export function cellText(pageItems, box, { lines = 'one' } = {}) {
  // `eol` is pdf.js's end-of-line mark in content order; after sorting only the baselines say where a line ends.
  const sorted = rowsInBox(pageItems, box).flatMap(r => r.items).map(it => ({ ...it, eol: false }));
  const text = itemsToText(sorted).trim();
  return lines === 'many' ? text.replace(/\s*\n\s*/g, ' ') : text;
}

const itemsOfPage = (index, page) => index?.byNumber?.get(page)?.items ?? null;
/** The cells a sheet reads: its template's, with the sheet's own boxes over them. */
const cellsOf = (template, sheet) => ({ ...template.cells, ...sheet.cells });
const cellOn = (index, page, cells, id) => {
  const cell = cells[id];
  const items = itemsOfPage(index, page + cell.page);
  return items ? cellText(items, cell.box, { lines: cell.lines }) : null;
};

/**
 * Find the page a sheet is printed on: the one whose key cells hash to the sheet's `key`. The sheet's `pageHint` (1-based,
 * moved by the book's `shift`) is tried first, then the pages `1..SHEET_PAGE_WINDOW` before and after it, nearest first.
 * Both of the sheet's pages must exist and carry their items (the importer indexes with `keepItems`).
 * @param {object} index a `buildIndex` result
 * @param {{ pageHint: number, key: string }} sheet
 * @param {{ pages: number, cells: object }} template
 * @param {{ shift?: number }} [options]
 * @returns {{ status: 'resolved'|'unresolved', page: number|null }} `page` is the 1-based number of the sheet's first page
 */
export function resolveSheet(index, sheet, template, { shift = 0 } = {}) {
  const cells = cellsOf(template, sheet);
  const base = sheet.pageHint + shift;
  const tried = [base];
  for (let d = 1; d <= SHEET_PAGE_WINDOW; d++) tried.push(base + d, base - d);
  for (const page of tried) {
    if (page < 1) continue;
    const text = KEY_CELLS.map(id => cellOn(index, page, cells, id));
    if (text.includes(null)) continue;
    if (textCheck(text.join(' ')) === sheet.key) return { status: 'resolved', page };
  }
  return { status: 'unresolved', page: null };
}

/**
 * The slicer's block shape for a resolved sheet, so the hydrator reads it as it reads any block: `fields` holds the cell text
 * of each mapped source key (`name`, `body`, `fields.<x>`), and `items[id]` the name (and optional rider `text`) of each
 * embedded item. An item whose name cell reads empty is `missed`, the hydrator's "no printed name" case.
 * @param {object} index
 * @param {{ fields: Record<string, string>, items: { id: string, name: string, text?: string }[] }} sheet
 * @param {{ pages: number, cells: object }} template
 * @param {number} page from `resolveSheet`
 * @returns {{ name: string, body: string, fields: Record<string, string>, items: Record<string, { name: string, missed: boolean, text?: string }> }}
 */
export function sheetBlock(index, sheet, template, page) {
  const cells = cellsOf(template, sheet);
  const block = { name: '', body: '', fields: {}, items: {} };
  for (const [source, id] of Object.entries(sheet.fields)) {
    const text = cellOn(index, page, cells, id) ?? '';
    if (source === 'name' || source === 'body') block[source] = text;
    else if (source.startsWith('fields.')) block.fields[source.slice(7)] = text;
  }
  for (const it of sheet.items) {
    const name = cellOn(index, page, cells, it.name) ?? '';
    const text = it.text ? cellOn(index, page, cells, it.text) ?? '' : '';
    block.items[it.id] = { name, missed: name === '', ...(text ? { text } : {}) };
  }
  return block;
}

/**
 * Recognise a sheets book among the PDFs no anchors book took. A file counts when at least `MIN_FRACTION` of a book's sheets
 * resolve in it; the file with the largest share (then the most sheets, then the first) is the book's, and its `best` is set.
 * Returns a new recognition and leaves its argument alone. A book `recognise` already found is not replaced.
 * @param {{ file: string, index: object }[]} loaded
 * @param {Record<string, { templates: object, sheets: object[] }>} sheetFiles `readSheetsFile` results by book id
 * @param {{ files: object[], books: Record<string, object> }} recognition from `recognise`
 * @param {{ labels?: Record<string, string> }} [options] a label by book id; else the `BOOKS` entry's, else the id
 * @returns {object} `recognition` with `books[<id>] = { id, label, file, fileIndex, fraction, own: true, shift: 0, sheets }`
 */
export function recogniseSheets(loaded, sheetFiles, recognition, { labels = {} } = {}) {
  const files = recognition.files.map(f => ({ ...f, scores: { ...f.scores } }));
  const books = { ...recognition.books };
  for (const [id, file] of Object.entries(sheetFiles ?? {})) {
    if (books[id] || !file?.sheets?.length) continue;
    let top = null;
    loaded.forEach((l, i) => {
      if (files[i].best !== null) return;
      const resolved = file.sheets.filter(s => file.templates[s.template] && resolveSheet(l.index, s, file.templates[s.template]).status === 'resolved').length;
      const fraction = resolved / file.sheets.length;
      files[i].scores[id] = fraction;
      if (!top || fraction > top.fraction || (fraction === top.fraction && resolved > top.resolved)) top = { fileIndex: i, fraction, resolved };
    });
    if (!top || top.fraction < MIN_FRACTION) continue;
    files[top.fileIndex].best = id;
    files[top.fileIndex].fraction = Math.max(files[top.fileIndex].fraction, top.fraction);
    books[id] = {
      id, label: labels[id] ?? BOOKS.find(b => b.id === id)?.label ?? id, file: loaded[top.fileIndex].file, fileIndex: top.fileIndex,
      fraction: top.fraction, own: true, shift: 0, sheets: file.sheets
    };
  }
  return { ...recognition, files, books };
}
