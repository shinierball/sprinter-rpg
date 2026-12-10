/**
 * src/data/workbench/sentences.mjs
 * The sentences beside the bench, as data: the item describer's own lines (read from the sheet context's `summaryLines`) joined
 * to the part instances `benchView` found, by path. A line that carries a row's path (`system.<array>.<index>`) is a row: a
 * click opens its card and its x deletes the row. Every other line is handled by what it describes (design 10.53, section 4.5):
 * the parts that own a line give it its blanks (`lineBlanks`: the weapon's damage and its hands, the aura's Affects) and take
 * what is dropped on it (`dropZone`), and the parts found under a line (a reach tag, a heavier head) are listed beneath it,
 * each with its blanks (`blanks`) and its x. Every blank comes from the vocabulary of `blanks.mjs` and is read through it.
 * A line may also be a card row of the kind's glue (`cards`: a prefix such as `system.outcomes.` or `system.rankBreaks.`, whose
 * `<prefix><key>` lines are one entry each of an array or keyed object the row editor does not show): a click opens the card's
 * partial, its x is the card's own `remove`. Each instance goes to the first line whose path equals its own, and only one left
 * over to the first line whose path is a prefix of it.
 * Pure: the window supplies the words and the catalogs.
 */

import { getPath } from '../../utils/set-path.mjs';
import { WORKBENCH_BLANKS, blankField, readBlank } from './blanks.mjs';
import { buildPickOne } from './pick-one.mjs';

/** The three lists of a row's condition, in the order its chips are shown. */
const CONDITION_BUCKETS = Object.freeze(['all', 'any', 'none']);

/**
 * A row path split: `system.damageModifiers.0` is `{ table: 'damageModifiers', index: 0 }`; anything else is null.
 * @param {string} path
 * @param {Set<string>} rowArrays the arrays the row editor shows
 * @returns {{ table: string, index: number }|null}
 */
function parseRowPath(path, rowArrays) {
  const [root, table, index, ...rest] = String(path ?? '').split('.');
  if (root !== 'system' || rest.length || !rowArrays.has(table) || String(Number(index)) !== index) return null;
  return { table, index: Number(index) };
}


/**
 * @param {object} input
 * @param {Array<{ text: string, badge?: string, kind?: string, rowPath?: string }>} input.lines the describer's lines, with the kind's own laid before them
 * @param {Array<{ partId: string, path: string }>} input.instances `benchView`'s instances
 * @param {object[]} input.parts the bin's parts (for their blanks, line blanks, drop zones, removal and label)
 * @param {Array<{ prefix: string }>} [input.cards] the glue's card prefixes; a line at `<prefix><key>` (no further dot) is a card row
 * @param {Set<string>} input.rowArrays the arrays the row editor shows (`rowEditors.blocks` and its add bar)
 * @param {object} input.system the draft's `system`
 * @param {string} [input.openPath] the row path whose card is open
 * @param {{ damageTypes?: object[], moments?: object[], targetFilter?: object[], wield?: object[] }} [input.blankOptions] the
 *   choices of each select list the vocabulary names (`[{ value, label }]`)
 * @param {{ text: (key: string, data?: object) => string, tagLabel?: (tagId: string) => string }} input.words the window's
 *   localiser, and the name a condition tag is shown by
 * @returns {object[]} one entry per sentence
 */
export function buildSentences({ lines, instances, parts, rowArrays, system, openPath = '', blankOptions = {}, words, cards = [] }) {
  const byId = new Map(parts.map((part) => [part.id, part]));
  /** The value at a dotted `system.` path of the draft. */
  const valueAt = (path) => getPath({ system }, path);
  /**
   * One blank of a part at a place: its vocabulary entry, the field it edits (`path`; the part's `field` when it names one),
   * the place it was found or the line it sits on (`at`; what the part's own hooks are given), and its value now.
   */
  const blankOf = (part, key, at, field) => {
    const def = WORKBENCH_BLANKS[key];
    if (!def) return null;
    // A blank the part stores its own way (`blankValue`) has no field: its path is the place the part's hooks are given.
    const own = part?.blankValue?.(system, at, key);
    const path = own !== undefined ? at : (field ?? blankField(at, key));
    const value = readBlank(part, system, at, key, path);
    const blank = {
      key, path, at, partId: part?.id ?? '', value, label: words.text(def.labelKey),
      type: def.kind === 'whole' ? 'number' : def.kind,
      ...(def.kind === 'whole' ? { whole: true } : {})
    };
    if (def.kind === 'pick') blank.pick = buildPickOne(blankOptions[def.options], value);
    if (def.kind === 'select') blank.options = (blankOptions[def.options] ?? []).map((o) => ({ ...o, selected: o.value === value }));
    return blank;
  };
  /** The card a line path belongs to (`<prefix><key>`, no further dot) and its key, or null. */
  const cardOf = (path) => {
    for (const card of cards) {
      const key = path.startsWith(card.prefix) ? path.slice(card.prefix.length) : '';
      if (key && !key.includes('.')) return { card, key };
    }
    return null;
  };
  // The instances under each line: those at its exact path, then any left over at a field inside it (the dice under the damage line).
  const paths = lines.map((line) => String(line.rowPath ?? ''));
  const linkedBy = lines.map(() => []);
  const claimed = new Set();
  const claim = (matches) => instances.forEach((instance, at) => {
    const line = claimed.has(at) ? -1 : paths.findIndex((path) => path && matches(instance.path, path));
    if (line < 0) return;
    claimed.add(at);
    linkedBy[line].push({ instance, at });
  });
  claim((instancePath, path) => instancePath === path);
  claim((instancePath, path) => instancePath.startsWith(`${path}.`));
  return lines.map((line, index) => {
    const path = paths[index];
    const card = cardOf(path);
    const row = card ? { table: '', index: -1 } : parseRowPath(path, rowArrays);
    const linked = linkedBy[index].sort((a, b) => a.at - b.at);
    const sentence = {
      id: `s${index}`,
      text: line.text,
      badge: line.badge ?? '',
      kind: line.kind ?? '',
      path,
      linkPaths: linked.map(({ instance }) => instance.path),
      isRow: Boolean(row),
      // A card row names its card and its entry's key; no other sentence carries these keys.
      ...(card ? { isCard: true, cardPrefix: card.card.prefix, cardKey: card.key } : {}),
      table: row?.table ?? '',
      index: row?.index ?? -1,
      open: Boolean(row) && path === openPath,
      blanks: [],
      chips: [],
      conditions: [],
      takesConditions: false,
      // The part whose zone this line is, when one takes parts dropped on it (the aura's lines: `dropZone`).
      dropPart: parts.find((part) => part.dropZone && path.startsWith(part.dropZone))?.id ?? ''
    };
    let worded = false;
    // A card row's instances are inline blanks, unless its card asks for chips (several parts found in one entry, each with its own label and x).
    if (row && !card?.card.chips) {
      // A row's own blanks are those its part declares.
      for (const { instance } of linked) {
        const part = byId.get(instance.partId);
        // A part that words its own row (a guard gem) replaces the describer's line; the first such part wins.
        if (part?.sentenceText && !worded) {
          sentence.text = part.sentenceText(valueAt(instance.path), words.text) || sentence.text;
          worded = true;
        }
        for (const key of instance.blanks ?? part?.blanks ?? []) sentence.blanks.push(blankOf(part, key, instance.path));
      }
      // A row whose part takes conditions is where a condition chip can be dropped; the row's own conditions are listed.
      sentence.takesConditions = linked.some(({ instance }) => byId.get(instance.partId)?.takesConditions);
      const condition = valueAt(`${path}.condition`);
      for (const bucket of CONDITION_BUCKETS) {
        for (const tag of Array.isArray(condition?.[bucket]) ? condition[bucket] : []) {
          sentence.conditions.push({ tag, bucket, rowPath: path, label: words.tagLabel?.(tag) ?? tag, negated: bucket === 'none', either: bucket === 'any' });
        }
      }
    } else {
      // The blanks a part gives a line it owns, whether or not the part is on the weapon.
      for (const part of parts) {
        for (const entry of part.lineBlanks ?? []) if (entry.line === path) sentence.blanks.push(blankOf(part, entry.key, path, entry.field));
      }
      const taken = new Set(sentence.blanks.map((b) => `${b.at}#${b.key}`));
      sentence.chips = linked.map(({ instance }) => {
        const part = byId.get(instance.partId);
        return {
          partId: instance.partId,
          path: instance.path,
          label: part ? words.text(part.labelKey, part.labelData) : instance.partId,
          canRemove: typeof part?.remove === 'function',
          blanks: (instance.blanks ?? part?.blanks ?? []).map((key) => blankOf(part, key, instance.path)).filter((b) => b && !taken.has(`${b.at}#${b.key}`))
        };
      });
    }
    sentence.blanks = sentence.blanks.filter(Boolean);
    return sentence;
  });
}
