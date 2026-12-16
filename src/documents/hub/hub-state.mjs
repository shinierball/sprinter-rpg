/**
 * src/documents/hub/hub-state.mjs
 * What a hub remembers as play goes on (10.78 6.7): a quarter or a stage done, a boss defeated. Each is one `page.update` of
 * the whole list (arrays of objects are replaced, not patched), GM only, and writes its own list only. A write that names no
 * row, or a list the hub's kind does not use, writes nothing.
 */
import { hubKind } from '../../data/hub/kinds.mjs';
import { setListRowField } from '../../utils/hub/rows.mjs';
import { appendToHandout, handoutHasHeading } from './handout.mjs';
import { npcNameOf } from './roster.mjs';

const isGM = () => globalThis.game?.user?.isGM === true;

/** Set one field of one row of a list on the hub page; false when nothing was written. */
async function writeRowField(page, list, rowId, field, value) {
  if (!isGM() || !page) return false;
  const edit = setListRowField(page.system, list, rowId, field, value);
  if (!edit) return false;
  await page.update({ [`system.${edit.key}`]: edit.value });
  return true;
}

/** The one writer of the two division lists: a hub whose kind does not use the named list is left alone. */
const setDivisionDone = (page, list, rowId, done) => (
  hubKind(page?.system?.kind).list === list ? writeRowField(page, list, rowId, 'done', Boolean(done)) : Promise.resolve(false)
);

/** Tick or untick a neighborhood's quarter. @returns {Promise<boolean>} true when written */
export const setQuarterDone = (page, quarterId, done) => setDivisionDone(page, 'quarters', quarterId, done);

/** Tick or untick a quest's stage. @returns {Promise<boolean>} true when written */
export const setStageDone = (page, stageId, done) => setDivisionDone(page, 'stages', stageId, done);

/** Mark a boss defeated or not. @returns {Promise<boolean>} true when written */
export const setBossDefeated = (page, bossId, defeated) => writeRowField(page, 'bosses', bossId, 'defeated', Boolean(defeated));

/** Set an NPC's help status (any id is kept; no Item is created or deleted). An NPC going from unmet to `met` tells the players the name and what they offer, never what they want (10.78g). @returns {Promise<boolean>} true when written */
export async function setNpcStatus(page, npcId, status) {
  const row = (Array.isArray(page?.system?.npcs) ? page.system.npcs : []).find((r) => r?.id === npcId);
  const before = String(row?.status ?? '') || 'unmet';
  const written = await writeRowField(page, 'npcs', npcId, 'status', String(status ?? ''));
  if (written && before === 'unmet' && String(status) === 'met') {
    const heading = await npcNameOf(row);
    // First time only: an NPC set back to unmet and met again is already in the handout
    if (!(await handoutHasHeading(page, heading))) await appendToHandout(page, { heading, text: String(row?.offers ?? '') });
  }
  return written;
}

/** Set a quest's status; a neighborhood has no quest and is left alone. @returns {Promise<boolean>} true when written */
export async function setQuestStatus(page, status) {
  if (!isGM() || !page || hubKind(page.system?.kind).id !== 'quest') return false;
  await page.update({ 'system.quest.status': String(status ?? '') });
  return true;
}
