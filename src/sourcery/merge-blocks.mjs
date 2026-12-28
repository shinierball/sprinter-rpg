/**
 * src/sourcery/merge-blocks.mjs
 * Lays a second source's text block over the PDF's, one source key at a time, before the hydrator (which still takes one
 * block). Pure; neither block is changed. A source key is `name`, `body`, `quote`, `fields.<key>`, and an embedded item's
 * `items.<id>.name` and `items.<id>.effects`; a key wins for the second source only when it is a non-empty string there.
 *
 *   mergeBlocks(pdfBlock, otherBlock)      the merged block and which side each key with text came from
 *   pathSources(kind, from, filled, entry) which filled paths came from the other source, and which joined two sources
 *   mergeTableCells(hydrated, moduleTable) a source's table cells laid over a hydrated table, row by row by equal range
 */
import { fieldMapFor } from './field-maps.mjs';
import { isSourceKey, readTargetPath } from './anchors.mjs';

/** The source a block key came from. */
export const BLOCK_SOURCE = Object.freeze({ PDF: 'pdf', OTHER: 'module', MIXED: 'mixed' });

const isRecord = v => !!v && typeof v === 'object' && !Array.isArray(v);
const hasText = v => typeof v === 'string' && v.trim() !== '';
/** The embedded-item keys a block item may carry. */
const ITEM_KEYS = Object.freeze(['name', 'effects', 'text']);
/** The key of an embedded item's leaf path: `items.<id>.system.effects` reads `items.<id>.effects`, `.system.notes` reads `.text`, a name `items.<id>.name`. */
const ITEM_LEAF = /^items\.([^.]+)\.(?:system\.(effects|notes)|(name))$/;

/**
 * Merge two blocks.
 * @param {object|null} pdfBlock `{ name, quote, body, fields, items }` from the slicer, or null
 * @param {object|null} otherBlock the same shape from another source, or null
 * @returns {{ block: object|null, from: Map<string, 'pdf'|'module'> }}
 *   `from` holds a key only when the merged block has text for it. An embedded item the PDF block does not hold is not added,
 *   unless there is no PDF block at all (a world with only the other source): then the caller has already limited its items
 *   to the ones the entry selects.
 */
export function mergeBlocks(pdfBlock, otherBlock) {
  const pdf = isRecord(pdfBlock) ? pdfBlock : null;
  const other = isRecord(otherBlock) ? otherBlock : null;
  const from = new Map();
  if (!pdf && !other) return { block: null, from };
  const block = pdf ? { ...pdf } : {};
  const take = (key, mine, theirs) => {
    if (hasText(theirs)) { from.set(key, BLOCK_SOURCE.OTHER); return theirs; }
    if (hasText(mine)) from.set(key, BLOCK_SOURCE.PDF);
    return mine;
  };
  for (const key of ['name', 'quote', 'body']) {
    const value = take(key, pdf?.[key], other?.[key]);
    if (value !== undefined) block[key] = value;
  }
  const fields = isRecord(pdf?.fields) ? { ...pdf.fields } : {};
  const otherFields = isRecord(other?.fields) ? other.fields : {};
  for (const key of new Set([...Object.keys(fields), ...Object.keys(otherFields)])) {
    if (!isSourceKey(`fields.${key}`)) continue;
    const value = take(`fields.${key}`, fields[key], otherFields[key]);
    if (value === undefined) delete fields[key]; else fields[key] = value;
  }
  if (pdf?.fields || Object.keys(fields).length) block.fields = fields;
  const otherItems = isRecord(other?.items) ? other.items : {};
  if (isRecord(pdf?.items) || (!pdf && Object.keys(otherItems).length)) {
    const items = {};
    for (const id of Object.keys(pdf?.items ?? otherItems)) {
      const mine = isRecord(pdf?.items?.[id]) ? pdf.items[id] : {};
      const theirs = isRecord(otherItems[id]) ? otherItems[id] : {};
      const item = { ...mine };
      for (const key of ITEM_KEYS) {
        // Only the name and the effects are the other source's to give; the rider text is the PDF's.
        const value = key === 'text' ? mine[key] : take(`items.${id}.${key}`, mine[key], theirs[key]);
        if (key === 'text' && hasText(value)) from.set(`items.${id}.text`, BLOCK_SOURCE.PDF);
        if (value !== undefined) item[key] = value;
      }
      items[id] = item;
    }
    block.items = items;
  }
  return { block, from };
}

/**
 * The block keys a filled path read: the kind's field-map entry (the anchors entry's `map` re-sourcing applied), its join's book
 * parts, or an embedded item's leaf. A generated join part reads none, and a join part the spec's own structure would skip is not
 * told apart here: a join is filled only when a part with text was read, so a skipped part has no text in `from` to count.
 */
function keysOf(kind, path, entry) {
  const leaf = ITEM_LEAF.exec(path);
  if (leaf) return [`items.${leaf[1]}.${leaf[2] === 'effects' ? 'effects' : leaf[2] === 'notes' ? 'text' : 'name'}`];
  const map = fieldMapFor(kind) ?? [];
  const m = map.find(x => x.path === path);
  if (!m) return [];
  for (const [target, key] of Object.entries(entry?.map ?? {})) if (readTargetPath(target) === path && isSourceKey(key)) return [key];
  return m.join ? m.join.parts.filter(p => !p.gen).map(p => p.from) : [m.from];
}

/**
 * Which filled paths took the other source's text.
 * @param {string} kind
 * @param {Map<string, string>} from `mergeBlocks`' map
 * @param {string[]} filled the hydrator's `filled` paths (plus `items.<id>.name` for an item name it took)
 * @param {object} [entry] the anchors entry (its `map` override)
 * @returns {{ module: string[], mixed: string[] }} a path whose every key came from the other source; a path that read both sources
 */
export function pathSources(kind, from, filled, entry) {
  const out = { module: [], mixed: [] };
  for (const path of filled ?? []) {
    const sources = new Set(keysOf(kind, path, entry).map(k => from.get(k)).filter(Boolean));
    if (sources.size > 1) out.mixed.push(path);
    else if (sources.has(BLOCK_SOURCE.OTHER)) out.module.push(path);
  }
  return out;
}

const rangeKey = r => (Array.isArray(r) && r.length === 2 && r.every(Number.isFinite) ? `${r[0]}-${r[1]}` : null);

/**
 * Lay a second source's table cells over a hydrated table, row by row, by equal range (a row with no `range` is `[i + 1, i + 1]`).
 * Pure; the table is copied. A module cell wins only when it is a non-empty string; a row with no module row of its range keeps
 * the PDF's cells (a row the PDF could not read, with no cells, takes the module's). Whatever a source returns that is not this shape lends nothing.
 * @param {{ rows: { range?: number[]|null, cells: string[] }[] }} hydrated a `hydrateTable` result
 * @param {{ rows: { range: number[], cells: string[] }[] }|null} moduleTable what a source's `tableFor(recipe)` gave
 * @returns {{ hydrated: object, moduleCells: [number, number][] }} `moduleCells` lists `[row index, cell index]` of each cell taken
 */
export function mergeTableCells(hydrated, moduleTable) {
  const rows = Array.isArray(hydrated?.rows) ? hydrated.rows : [];
  const out = { ...hydrated, rows: rows.map(r => ({ ...r, cells: Array.isArray(r?.cells) ? [...r.cells] : [] })) };
  const moduleCells = [];
  const theirRows = Array.isArray(moduleTable?.rows) ? moduleTable.rows : [];
  const byRange = new Map();
  for (const r of theirRows) {
    const key = isRecord(r) && Array.isArray(r.cells) ? rangeKey(r.range) : null;
    if (key !== null && !byRange.has(key)) byRange.set(key, r.cells);
  }
  out.rows.forEach((row, i) => {
    const cells = byRange.get(rangeKey(row.range ?? [i + 1, i + 1]));
    cells?.forEach((text, j) => {
      if (!hasText(text)) return;
      // A cell beyond the PDF's end leaves `''` before it, never a hole: a hole drops that column's <td> and shifts the text left.
      while (row.cells.length < j) row.cells.push('');
      row.cells[j] = text;
      moduleCells.push([i, j]);
    });
  });
  return { hydrated: out, moduleCells };
}
