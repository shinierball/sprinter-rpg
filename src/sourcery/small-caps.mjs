/**
 * src/sourcery/small-caps.mjs
 * Case repair for a word set in small capitals. Pure; no node APIs.
 *
 * A book that sets a word in small capitals can hand the text layer one glyph run per case: the word comes back as
 * several items that each hold letters of one case (`C`, `onf`, `ID`, `ent`), so the case is scrambled
 * though the letters are right. The repair is structural, never a dictionary or a font name:
 *   - a chain is items glued together (no gap, one baseline, one font), each holding only letters of a single case;
 *   - the font is not the page's body font and at least one item is set below the body size (small capitals are smaller);
 *   - a lower-case item is followed by an upper-case item (a typed word is one item or follows one case pattern, so a
 *     chain with no such switch is left as printed: a stat label's capital and its small rest read the same either way).
 * The chain is then written as one word with its first letter capital and the rest lower-case. An item keeps its
 * length, position and size, so nothing downstream moves.
 */

/** A chain item below this share of the page's body size is set small (small capitals are about 0.7 of the capital). */
const SMALL_SHARE = 0.85;
/** Items closer than this many ems (either way) on one baseline are glued: the pieces of one word. */
const GLUE_EM = 0.15;

const LETTERS = /^\p{L}+$/u;
const isLower = s => s === s.toLowerCase() && s !== s.toUpperCase();
const isUpper = s => s === s.toUpperCase() && s !== s.toLowerCase();
const styleKey = it => `${it.font}@${it.size}`;

/** The page's body style: the (font, size) with the most characters. */
function bodyStyle(items) {
  const chars = new Map();
  for (const it of items) if (!it.rotated) chars.set(styleKey(it), (chars.get(styleKey(it)) ?? 0) + it.str.length);
  const top = [...chars.entries()].sort((a, b) => b[1] - a[1])[0];
  const item = top && items.find(it => styleKey(it) === top[0]);
  return item ? { font: item.font, size: item.size } : null;
}

const glued = (prev, it) => prev.font === it.font && !prev.rotated && !it.rotated
  && Math.abs(prev.y - it.y) < it.size * 0.3 && Math.abs(it.x - (prev.x + prev.w)) <= it.size * GLUE_EM;

const scrambled = chain => chain.some((it, k) => k > 0 && isUpper(it.str) && isLower(chain[k - 1].str));

/** The word's letters in the case a typed word has (first capital, rest lower), cut back into the items' lengths; null when a letter changes length. */
function recased(chain) {
  const word = chain.map(it => it.str).join('');
  const cased = word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  if ([...cased].length !== [...word].length) return null;
  const letters = [...cased];
  let at = 0;
  const parts = chain.map(it => { const n = [...it.str].length; const part = letters.slice(at, at + n).join(''); at += n; return part; });
  return parts.every((part, k) => [...part].length === [...chain[k].str].length) ? parts : null;
}

/**
 * Repair every small-capitals word of one page's items. Returns the same items (a new array; the changed items are copies).
 * @param {{ str: string, font: string, size: number, x: number, y: number, w: number, rotated?: boolean }[]} items
 */
export function repairSmallCaps(items) {
  const body = bodyStyle(items);
  if (!body) return items;
  const out = items.slice();
  let chain = [];
  const flush = () => {
    if (chain.length > 1 && chain[0].it.font !== body.font && chain.some(c => c.it.size < body.size * SMALL_SHARE) && scrambled(chain.map(c => c.it))) {
      const parts = recased(chain.map(c => c.it));
      if (parts) chain.forEach((c, k) => { out[c.at] = { ...c.it, str: parts[k] }; });
    }
    chain = [];
  };
  items.forEach((it, at) => {
    if (!LETTERS.test(it.str) || it.rotated || !(isLower(it.str) || isUpper(it.str))) { flush(); return; }
    const last = chain.at(-1);
    if (last && !glued(last.it, it)) flush();
    chain.push({ it, at });
  });
  flush();
  return out;
}
