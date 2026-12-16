/**
 * src/sourcery/hubs.mjs
 * Hydrate a book's hubs (10.80 6.3): every part of a hub's recipe is resolved with the existing tie-breaking and sliced with the
 * `section` grammar; parts that share a target are one block (`sliceJoined`). The recipe is the structure; the book supplies
 * only words, and a target the book does not give stays empty and is listed in `emptied`. Pure; never reads a number.
 */
import { resolveAnchor, applyPicks } from './resolver.mjs';
import { sliceJoined } from './slicer.mjs';
import { grammarFor } from './grammars.mjs';
import { displayName, stripControls } from './text.mjs';
import { textCheck } from './hash.mjs';

const SECTION = 'section';

/** The slicer options a part asks for. */
const sliceOptionsOf = part => ({ ...(part.stop ? { stop: part.stop } : {}), ...(part.before ? { before: true } : {}), ...(part.after ? { after: part.after } : {}) });
/** A part read with `before` or `after` has no heading of its own, so its block's first line is not a heading. */
const headed = part => !part.before && part.after !== 'table';

/** `target -> parts`, in first-seen order; parts keep recipe order. */
function groupByTarget(hub) {
  const groups = new Map();
  for (const part of hub.parts) groups.set(part.target, [...(groups.get(part.target) ?? []), part]);
  return groups;
}

/** The text of one target, or null when a part did not resolve. */
function targetText(index, parts, resolutions, grammar) {
  const hits = parts.map(p => resolutions.get(p)?.hit);
  if (hits.some(h => !h)) return null;
  const block = sliceJoined(index, hits, grammar, parts.map(sliceOptionsOf));
  const picks = parts.flatMap(p => p.entry.pick ?? []);
  if (picks.length) applyPicks(block, picks);
  // A part with picks into `body` reads as the picked lines (a boss's clue bullets out of a block that goes on to its stat
  // block's name line): applyPicks joins them as paragraphs, one line each.
  const pickedBody = picks.some(p => p.into === 'body');
  const first = parts[0];
  // A wrapped theme is two parts, each a heading: its text is the headings joined by a space.
  const name = parts.length > 1 && parts.every(headed) && !picks.some(p => p.into === 'name')
    ? parts.map(p => displayName(sliceJoined(index, [resolutions.get(p).hit], grammar, [sliceOptionsOf(p)]).name, p.entry.casing, p.entry.nameEdits)).filter(Boolean).join(' ')
    : displayName(block.name, first.entry.casing, first.entry.nameEdits);
  return {
    name: stripControls(name).trim(),
    body: stripControls(block.body).trim(),
    lines: (pickedBody ? block.body.split('\n\n').filter(Boolean) : headed(first) ? block.lines.slice(1) : block.lines).map(l => stripControls(l))
  };
}

function hydrateHub(index, hub, shift) {
  const grammar = grammarFor(SECTION);
  const resolutions = new Map(hub.parts.map(p => [p, resolveAnchor(index, p.entry, { kind: SECTION, shift, slice: sliceOptionsOf(p) })]));
  const span = resolutions.get(hub.parts[0]);
  const groups = groupByTarget(hub);
  const out = { resolution: span, parts: new Map(), filled: [], emptied: [], verified: [], unverified: [], checks: {} };
  if (span.status !== 'resolved') { out.emptied = [...groups.keys()]; return out; }
  for (const [target, parts] of groups) {
    const text = targetText(index, parts, resolutions, grammar);
    if (!text || (!text.name && !text.body)) { out.emptied.push(target); continue; }
    out.parts.set(target, text);
    const recipeCheck = parts[0].entry.check ?? {};
    for (const key of ['name', 'body']) {
      if (!text[key]) continue;
      const id = `${target}.${key}`;
      out.filled.push(id);
      out.checks[id] = textCheck(text[key]);
      (recipeCheck[key] === out.checks[id] ? out.verified : out.unverified).push(id);
    }
  }
  return out;
}

/**
 * @param {object} index a BookIndex built with `keepItems` (a part anchored at a table reads its cells)
 * @param {{ hubs: object[] }} file a `readHubsFile` result
 * @param {{ shift?: number }} [options] the book's page shift from `recognise`
 * @returns {Map<string, { resolution: object, parts: Map<string, { name: string, body: string, lines: string[] }>, filled: string[], emptied: string[], verified: string[], unverified: string[], checks: Record<string, string> }>}
 *   per hub id. `parts` holds the targets that got words; `filled` and the check lists hold `<target>.name` / `<target>.body`;
 *   `emptied` holds targets (never text). A hub whose first part (its span) does not resolve has every target emptied.
 */
export function hydrateBookHubs(index, file, { shift = 0 } = {}) {
  return new Map(file.hubs.map(hub => [hub.id, hydrateHub(index, hub, shift)]));
}
