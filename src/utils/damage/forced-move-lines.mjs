import { langText } from '../lang-text.mjs';
import { escapeAttr, jsonAttr } from '../escape-attr.mjs';
import { FORCED_MOVE_KINDS } from '../row-kinds/forced-move.mjs';
import { FORCED_MOVE_DEGREES, forcedMoveGateText } from './forced-move-judge.mjs';

/** English fallbacks of the `COG.ForcedMove.*` lang keys (lang/en.json holds the same text). */
const FORCED_MOVE_TEXT = Object.freeze({
  'COG.ForcedMove.Title': 'Forced movement',
  'COG.ForcedMove.Push': 'Push {target} {feet} ft away from {source}',
  'COG.ForcedMove.Pull': 'Pull {target} {feet} ft toward {source}',
  'COG.ForcedMove.Slide': 'Slide {target} up to {feet} ft',
  'COG.ForcedMove.PushNoTarget': 'Push the target {feet} ft away from {source}',
  'COG.ForcedMove.PullNoTarget': 'Pull the target {feet} ft toward {source}',
  'COG.ForcedMove.SlideNoTarget': 'Slide the target up to {feet} ft',
  'COG.ForcedMove.Immovable': '(cannot be forcibly moved, core p. 95)',
  'COG.ForcedMove.Move': 'Move',
  'COG.ForcedMove.MoveTip': 'Move {target} along the line: no movement is spent, and walls stop it.',
  'COG.ForcedMove.TipImmovable': 'Cannot be forcibly moved (core p. 95): moving it is a Rule Break.',
  'COG.ForcedMove.TipResist': 'Reduced by {feet} ft: {labels}.',
  'COG.ForcedMove.TipGate': 'A held or shorter Evade asks for a Rule Break ({gate}).',
  'COG.ForcedMove.ResistNote': '({base}, less {resist}: {labels})',
  'COG.ForcedMove.ResistZero': '({base}, less {resist}: {labels}): no movement'
});

const forcedMoveText = langText(FORCED_MOVE_TEXT);

const KEY_OF = Object.freeze({ [FORCED_MOVE_KINDS.push]: 'Push', [FORCED_MOVE_KINDS.pull]: 'Pull', [FORCED_MOVE_KINDS.slide]: 'Slide' });

/** The distance of a way once the target's reduction is taken off (never below nothing). */
const reducedBy = (feet, resistFeet) => Math.max(0, feet - resistFeet);

/** One way of one target as the card shows it: its distance after the reduction, its notes, and whether a Move button belongs. */
function buttonLineOf(entry, move) {
  const resistFeet = Math.max(0, Number(entry.resist?.feet) || 0);
  const labels = (entry.resist?.labels ?? []).filter(Boolean).join(', ');
  const present = FORCED_MOVE_DEGREES.map((d) => move.byDegree?.[d]).filter(Boolean);
  const base = present.reduce((best, m) => (m.feet > best.feet ? m : best), present[0] ?? { feet: 0, label: '' });
  const reduced = Object.fromEntries(FORCED_MOVE_DEGREES.map((d) => {
    const m = move.byDegree?.[d];
    return [d, m ? { ...m, feet: reducedBy(m.feet, resistFeet) } : null];
  }));
  const reducedToNothing = resistFeet > 0 && present.length > 0 && present.every((m) => reducedBy(m.feet, resistFeet) === 0);
  const shown = reducedBy(base.feet, resistFeet);
  const key = `${KEY_OF[move.kind] ?? 'Push'}${entry.target ? '' : 'NoTarget'}`;
  const parts = [forcedMoveText(`COG.ForcedMove.${key}`, { target: entry.target ?? '', feet: shown, source: entry.source })];
  if (base.label) parts.push(`(${base.label})`);
  if (resistFeet > 0 && present.length > 0) {
    parts.push(forcedMoveText(reducedToNothing ? 'COG.ForcedMove.ResistZero' : 'COG.ForcedMove.ResistNote', { base: base.feet, resist: resistFeet, labels }));
  }
  if (entry.immovable) parts.push(forcedMoveText('COG.ForcedMove.Immovable'));
  const gate = forcedMoveGateText(reduced);
  const text = gate ? `${parts.join(' ')}, ${gate}` : parts.join(' ');
  return { text, gate, resistFeet, labels, hasButton: Boolean(entry.targetTokenUuid) && !reducedToNothing };
}

/** The small inline Move button of a line: markup only. It has no `name`; its data-* carry what the click reads. */
function moveButtonHtml(entry, move, line) {
  if (!line.hasButton) return '';
  const tip = [forcedMoveText('COG.ForcedMove.MoveTip', { target: entry.target ?? '' })];
  if (entry.immovable) tip.push(forcedMoveText('COG.ForcedMove.TipImmovable'));
  if (line.resistFeet > 0) tip.push(forcedMoveText('COG.ForcedMove.TipResist', { feet: line.resistFeet, labels: line.labels }));
  if (line.gate) tip.push(forcedMoveText('COG.ForcedMove.TipGate', { gate: line.gate }));
  const label = forcedMoveText('COG.ForcedMove.Move');
  const tipText = tip.join(' ');
  return `<button type="button" class="cog-forced-move-btn" data-action="crawlerForcedMove" data-target-uuid="${escapeAttr(entry.targetTokenUuid)}" data-source-token-uuid="${escapeAttr(entry.sourceTokenUuid ?? '')}" data-kind="${escapeAttr(move.kind)}" data-by-degree='${jsonAttr(move.byDegree)}' data-tooltip-text="${escapeAttr(tipText)}" aria-label="${escapeAttr(label)}"><i class="fa-solid fa-arrows-up-down-left-right"></i></button>`;
}

/**
 * The "Forced movement" box with a Move button at the end of each line that has a target token and a distance left. Each
 * entry's moves carry the distance per Evade degree (`byDegree`, the distance before the target's reduction), and the line
 * prints it once with the Evade it needs. Every user string is escaped; `data-by-degree` is
 * `{"fail":{"feet":n,"label":s}|null,"major_fail":...,"critical_fail":...}` and nothing else.
 * @param {Array<{ target: string|null, targetTokenUuid: string|null, source: string, sourceTokenUuid: string|null, immovable: boolean, resist: { feet: number, labels: string[] }, moves: Array<{ kind: string, byDegree: object }> }>} entries
 * @returns {string} HTML, '' when no entry has a move
 */
export function forcedMoveBoxHtmlWithButtons(entries) {
  const items = [];
  for (const entry of entries ?? []) {
    for (const move of entry.moves ?? []) {
      const line = buttonLineOf(entry, move);
      items.push(`<li class="cog-per-target-row cog-forced-move-line"><span class="cog-forced-move-text">${escapeAttr(line.text)}</span>${moveButtonHtml(entry, move, line)}</li>`);
    }
  }
  if (items.length === 0) return '';
  return `<div class="cog-per-target-box cog-forced-move-box"><div class="cog-per-target-title">${escapeAttr(forcedMoveText('COG.ForcedMove.Title'))}</div><ul class="cog-per-target-rows">${items.join('')}</ul></div>`;
}
