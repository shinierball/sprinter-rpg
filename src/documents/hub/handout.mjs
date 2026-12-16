/**
 * src/documents/hub/handout.mjs
 * The hub's handout (10.78g, D8): a journal "<hub name>: what you know" the players can read, which the system appends to on
 * three GM actions (an NPC's first `met`, a quest's announcement, its completion or failure). It holds only what the players
 * may know: names, `offers`, the pitch and the reward line, never a clue, a `wants`, the goal, the summary or a quarter or stage.
 * The hub itself stays GM-only. GM only; every typed value goes through `escapeAttr` (rail 14).
 */
import { buildPayload } from '../../data/builders/item-payload.mjs';
import { hubKind } from '../../data/hub/kinds.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { localiseKey } from '../../utils/lang-text.mjs';
import { htmlSnippet } from '../../utils/ui/html-snippet.mjs';

const isGM = () => globalThis.game?.user?.isGM === true;
const hubName = (page) => String(page?.parent?.name ?? page?.name ?? '');
/** One `<p>` per non-blank line; a line is plain text, escaped. */
const paragraphs = (lines) => lines.map((line) => String(line ?? '').trim()).filter(Boolean).map((line) => `<p>${escapeAttr(line)}</p>`).join('');

/** The handout journal the hub stores, or null when it is unset or gone. */
async function storedHandout(page) {
  const uuid = String(page?.system?.handout ?? '').trim();
  if (!uuid) return null;
  try {
    return (await globalThis.fromUuid(uuid)) ?? null;
  } catch {
    return null;
  }
}

/** The journal's one text page. */
const firstPage = (entry) => Array.from(entry?.pages?.contents ?? entry?.pages ?? [])[0] ?? null;

/**
 * The hub's handout, made when there is none (or it was deleted) and its uuid stored in `system.handout`. Players get Observer
 * on it; the hub's own journal is not touched. A neighborhood's `pitch`, when set, is the opening paragraph.
 * @param {object} page the hub page
 * @returns {Promise<JournalEntry|null>} null for a non-GM
 */
export async function ensureHandout(page) {
  if (!isGM() || !page) return null;
  const found = await storedHandout(page);
  if (found) return found;
  const opening = hubKind(page.system?.kind).id === 'neighborhood' ? htmlSnippet(page.system?.pitch) : '';
  const payload = buildPayload('journal', {
    name: localiseKey('COG.Hub.Handout.Name', { name: hubName(page) }),
    pages: [{ name: localiseKey('COG.Hub.Handout.Page'), html: paragraphs([opening]) }]
  }, { warnings: [] });
  const observer = globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OBSERVER ?? 2;
  const entry = await globalThis.JournalEntry.create({ ...payload, ownership: { default: observer } });
  await page.update({ 'system.handout': String(entry.uuid ?? '') });
  return entry;
}

/** Whether the handout already has this heading (an NPC is written once, however often its status goes back to met). */
export async function handoutHasHeading(page, heading) {
  const target = firstPage(await storedHandout(page));
  return String(target?.text?.content ?? '').includes(`<h3>${escapeAttr(heading)}</h3>`);
}

/**
 * Add a heading and some lines to the end of the handout.
 * @param {object} page the hub page
 * @param {{ heading?: string, text?: string|string[] }} entry plain text; each line becomes a paragraph
 * @returns {Promise<JournalEntry|null>} the handout; null for a non-GM
 */
export async function appendToHandout(page, { heading = '', text = '' } = {}) {
  const entry = await ensureHandout(page);
  const target = firstPage(entry);
  if (!target) return null;
  const head = String(heading ?? '').trim() ? `<h3>${escapeAttr(heading)}</h3>` : '';
  const body = paragraphs(Array.isArray(text) ? text : [text]);
  await target.update({ 'text.content': `${target.text?.content ?? ''}${head}${body}` });
  return entry;
}
