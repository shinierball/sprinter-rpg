/**
 * A choice made when an item is received (12.43d, Question 4453). A grant row or a reaction row may carry a `pick`
 * (`{ kind: 'skill' | 'race', roll, table }`): until it is resolved the row is inert (see `row-pick.mjs`), and the item
 * sheet shows a "Choose" button. Resolving writes the pick into the row (`identifier` for a Skill row; the `subject.<race tag>`
 * condition for a reaction row) and empties `pick`.
 */
import { pendingPicks, rowsOf } from '../../utils/gear/row-pick.mjs';
import { rowWaitsForPick } from '../../models/items/grant-validation.mjs';
import { foundryRng, rollFormula } from '../../utils/rng.mjs';
import { raceTagFor, raceDisplayName } from '../../data/race-tags.mjs';
import { subjectTag } from '../../data/tag-vocabulary.mjs';
import { offeredEntries } from '../../utils/content-source.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { langText } from '../../utils/lang-text.mjs';

const text = langText({
  'COG.ItemPick.TitleSkill': 'Choose a Skill',
  'COG.ItemPick.TitleRace': 'Choose a race',
  'COG.ItemPick.Label': 'Choice',
  'COG.ItemPick.Ok': 'Choose',
  'COG.ItemPick.Roll': 'Roll {formula}',
  'COG.ItemPick.Rolled': '{item}: rolled {formula} = {total}, {result}.'
});

/**
 * Roll a row's die on its table. Null when the row waits for no pick, has no die, the formula is not one the dice
 * helper reads, or the total falls on no table line (nothing is written).
 * @param {object} item
 * @param {{ arrayKey: 'grants'|'reactions', index: number }} ref
 * @param {{ rng?: { die: (sides: number) => number } }} [opts] injected dice (default: Foundry's)
 * @returns {{ total: number, value: string, formula: string }|null}
 */
function rollPick(item, { arrayKey, index }, { rng = foundryRng() } = {}) {
  const row = rowsOf(item, arrayKey)[index];
  if (!rowWaitsForPick(row) || !String(row.pick.roll ?? '').trim()) return null;
  const rolled = rollFormula(rng, row.pick.roll);
  if (!rolled) return null;
  const line = (row.pick.table ?? []).find((l) => rolled.total >= Number(l.min) && rolled.total <= Number(l.max));
  return line?.value ? { total: rolled.total, value: String(line.value), formula: String(row.pick.roll).trim() } : null;
}

/**
 * Write the pick into its row and empty `pick`. A skill value is the Skill's identifier; a race value is a race word,
 * identifier or id the shared resolver knows. Resolves `{ ok: false, reason }` and writes nothing for a row that waits
 * for no pick, an empty value, or a race nothing resolves.
 * @param {object} item
 * @param {{ arrayKey: 'grants'|'reactions', index: number, value: string }} ref
 * @returns {Promise<{ ok: boolean, reason?: string }>}
 */
async function resolvePick(item, { arrayKey, index, value }) {
  const rows = rowsOf(item, arrayKey).map((r) => (typeof r?.toObject === 'function' ? r.toObject() : foundry.utils.deepClone(r)));
  const row = rows[index];
  if (!rowWaitsForPick(row)) return { ok: false, reason: 'no-pick' };
  const chosen = String(value ?? '').trim();
  if (!chosen) return { ok: false, reason: 'empty' };
  if (row.pick.kind === 'race') {
    const tag = raceTagFor(chosen.toLowerCase());
    if (!tag) return { ok: false, reason: 'unknown-race' };
    row.condition = { all: [subjectTag(tag)], any: [], none: [] };
  } else {
    row.identifier = chosen;
  }
  row.pick = { kind: '', roll: '', table: [] };
  rows[index] = row;
  await item.update({ [`system.${arrayKey}`]: rows });
  return { ok: true };
}

/** The options a Choose dialog offers: the table's values when it has any, else the catalog's Skills. */
function optionsFor(pending) {
  // A race table line reads as the race's name, not its id (12.43m, Question 4980)
  if (pending.table.length) return pending.table.map((l) => ({ value: String(l.value), label: pending.kind === 'race' ? raceDisplayName(l.value) : String(l.value) }));
  if (pending.kind === 'skill') return offeredEntries('skills').filter((d) => d?.system?.identifier).map((d) => ({ value: d.system.identifier, label: d.name }));
  return offeredEntries('races').filter((d) => d?.system?.identifier).map((d) => ({ value: d.system.identifier, label: d.name }));
}

/**
 * Roll the pick's die, write the result into the row and post a card with the total and what it gave (Question 4980).
 * @returns {Promise<{ ok: boolean, reason?: string }|null>}
 */
async function rollAndResolve(item, ref, pending, opts) {
  const rolled = rollPick(item, ref, opts);
  if (!rolled) return null;
  const result = await resolvePick(item, { ...ref, value: rolled.value });
  if (result.ok) {
    const shown = pending.kind === 'race' ? raceDisplayName(rolled.value) : rolled.value;
    const line = text('COG.ItemPick.Rolled', { item: item.name, formula: rolled.formula, total: rolled.total, result: shown });
    await globalThis.ChatMessage?.create?.({
      speaker: item.parent ? globalThis.ChatMessage.getSpeaker?.({ actor: item.parent }) : undefined,
      content: `<div class="cog-chat-card cog-item-card"><p>${escapeAttr(line)}</p></div>`
    });
  }
  return result;
}

/**
 * The Choose button: roll the row's die on its table when it has one and the owner agrees, else ask which. Pressing
 * Roll resolves at once; Choose asks a select. Null when the row waits for no pick or the dialog is cancelled.
 * @param {object} item
 * @param {{ arrayKey: 'grants'|'reactions', index: number }} ref
 * @param {{ rng?: object }} [opts]
 * @returns {Promise<{ ok: boolean, reason?: string }|null>}
 */
export async function choosePick(item, ref, opts = {}) {
  const pending = pendingPicks(item).find((p) => p.arrayKey === ref.arrayKey && p.index === ref.index);
  if (!pending) return null;
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  const canRoll = pending.roll && pending.table.length;
  if (typeof DialogV2?.wait !== 'function') {
    return canRoll ? rollAndResolve(item, ref, pending, opts) : null;
  }
  const options = optionsFor(pending).map((o) => `<option value="${escapeAttr(o.value)}">${escapeAttr(o.label)}</option>`).join('');
  const answer = await DialogV2.wait({
    window: { title: text(pending.kind === 'race' ? 'COG.ItemPick.TitleRace' : 'COG.ItemPick.TitleSkill') },
    content: `<div class="form-group"><label>${escapeAttr(text('COG.ItemPick.Label'))}</label><select name="value">${options}</select></div>`,
    buttons: [
      { action: 'choose', label: text('COG.ItemPick.Ok'), default: true, callback: (event, button) => ({ value: button.form?.elements?.value?.value ?? '' }) },
      ...(canRoll ? [{ action: 'roll', label: text('COG.ItemPick.Roll', { formula: pending.roll }), callback: () => ({ roll: true }) }] : [])
    ],
    rejectClose: false
  });
  if (!answer || typeof answer !== 'object') return null;
  if (answer.roll) return rollAndResolve(item, ref, pending, opts);
  return resolvePick(item, { ...ref, value: answer.value });
}
