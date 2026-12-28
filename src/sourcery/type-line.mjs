/**
 * src/sourcery/type-line.mjs
 * One registry-free reader of a stat block's type line. Layout shape of the book, read while slicing,
 * never from system data: a size is matched as a word, so this file knows no size id. The authoring reader
 * (`scripts/sourcery/stat-blocks.mjs`) puts its own size-registry check on top.
 */

const toInt = text => {
  const n = Number(String(text).replace('−', '-'));
  return Number.isInteger(n) ? n : null;
};

/**
 * `Category[;,] Size[,] (n)[ to Size (n)][, creature words]`: the separator after the category may be a semicolon, a comma or
 * nothing; one core block (17.9e) prints a stray comma between the size word and its number.
 */
const TYPE_LINE = /^([A-Za-z][A-Za-z ]{0,38}?)\s*[;,]?\s*([A-Za-z]+)\s*,?\s*\((\d+)\)(?:\s+to\s+([A-Za-z]+)\s*\((\d+)\))?\s*(?:,\s*(.*))?$/;

/**
 * Read a type line.
 * @param {string} text
 * @returns {{ category: string, size: string, sizeRank: number|null, sizeTo: string|null, sizeToRank: number|null, words: string[], wordsText: string }|null}
 *   `wordsText`: the creature words as printed after the size group's comma (separators kept, trailing period dropped);
 *   `words`: the same split on commas and slashes. null when the text is not a type line.
 */
export function readTypeLine(text) {
  const m = TYPE_LINE.exec(String(text ?? '').trim());
  if (!m) return null;
  const printed = (m[6] ?? '').trim().replace(/\.$/, '').trim();
  return {
    category: m[1].trim(),
    size: m[2].toLowerCase(),
    sizeRank: toInt(m[3]),
    sizeTo: m[4] ? m[4].toLowerCase() : null,
    sizeToRank: m[5] ? toInt(m[5]) : null,
    words: (m[6] ?? '').split(/[,/]/).map(w => w.trim().replace(/\.$/, '')).filter(Boolean),
    wordsText: printed
  };
}
