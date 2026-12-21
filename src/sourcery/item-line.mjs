/**
 * src/sourcery/item-line.mjs
 * The one rule for a printed item line (10.96h2, Question 6081 b). Pure. The importer (the hydrator's embedded-text branch) and the
 * authoring tool (`scripts/sourcery/character-sheet.mjs`) both cut a character's gear and loot lines with it, so a spec and the
 * import agree on what the name is.
 */

/** The earliest of these on the first line ends the name: a plus sign followed by a digit, a colon, or a comma. */
const CUT = /\+\d|[:,]/;

/**
 * Split a printed item line into its name and the rest.
 *
 * Rule: the name is the text of the FIRST line before the earliest of a "+" followed by a digit, a ":" or a ",", with the spaces
 * at its end trimmed. `rest` is the remainder of that first line, then the lines under it (kept as read, one newline between):
 * the remainder starts at the cut character, except that a cut "," or ":" is dropped together with the spaces after it, while a
 * "+N" is kept. When no cut character is on the first line, the name is the whole first line (trimmed) and `rest` is the lines
 * under it. When the cut leaves no name (the line starts with the cut character, or only spaces before it), the whole first line
 * is the name and nothing is cut. A quantity ("x3", "(3)") is not a cut; a cut character on a later line is not a cut.
 * @param {string} text the item's printed line as the cell reader returns it
 * @returns {{ name: string, rest: string }}
 */
export function splitItemLine(text) {
  const [first = '', ...under] = String(text ?? '').split('\n');
  const at = first.search(CUT);
  let name = first.trim();
  let tail = '';
  if (at >= 0 && first.slice(0, at).trim()) {
    name = first.slice(0, at).trim();
    tail = first.slice(at).replace(/^[:,]\s*/, '');
  }
  return { name, rest: [tail, ...under].filter(line => line.trim()).join('\n') };
}
