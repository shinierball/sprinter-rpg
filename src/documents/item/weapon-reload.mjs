/**
 * Reload after a Major Fail (core pp. 181-182): a Handgun or Shotgun (a Skill tagged `rule.reload`) that misses by 10 or
 * more, or on a Natural 1, needs one Action to reload before it fires again. The mark lives on the weapon used as the
 * item flag `reload`, read and written only here. Reloading spends no ammunition; the book ties it to an Action only.
 * A weapon with a magazine (`system.ammunition.magazine`, Toolkit p. 46: "reload it after every six shots") counts the units
 * it fires in the item flag `magazineShots`, also owned here; the shot that fills the magazine sets the same reload mark,
 * and the Reload button clears the mark and the count together.
 * Permissive adjudication: an Attack with a marked weapon asks a Rule Break, never blocks.
 */
import { clearFlag, readFlag, writeFlag } from '../../utils/flags.mjs';
import { confirmRuleBreak } from '../../utils/rule-break.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { hasRuleFlag, RULE_FLAGS } from '../../utils/tag/tag-behaviour.mjs';
import { COG_ROLL_OUTCOMES as O } from '../session/roll-outcomes.mjs';

const RELOAD_FLAG = 'reload';
const MAGAZINE_FLAG = 'magazineShots';

const TEXT = Object.freeze({
  'COG.Reload.Line': 'Reload needed: spend one Action to reload (core pp. 181-182).',
  'COG.Reload.Button': 'Reload',
  'COG.Reload.Badge': '[RELOAD]',
  'COG.Reload.GateTitle': 'Weapon Not Reloaded',
  'COG.Reload.GateMessage': '{name} is not reloaded (core pp. 181-182: one Action after a Major Fail). Attack anyway as a Rule Break?',
  'COG.Reload.GateMessageMagazine': '{name} is not reloaded (Toolkit p. 46: a reload after every {n} shots). Attack anyway as a Rule Break?',
  'COG.Reload.ActionLabel': 'Reload {name}',
  'COG.Reload.NotOwner': 'You do not own {name}.',
  'COG.Reload.Magazine': '{left}/{size}'
});

/** A reload string by its `COG.Reload.<key>` lang key (English fallback without a catalogue). */
export const reloadText = langText(TEXT);

/** The reload mark on a weapon, `{ needed: true, at }`, or null when it is loaded. */
export function readReload(item) {
  const mark = readFlag(item, RELOAD_FLAG);
  return mark && typeof mark === 'object' && mark.needed === true ? { needed: true, at: typeof mark.at === 'string' ? mark.at : '' } : null;
}

/** Mark the weapon as needing a reload since the card `messageId`. */
export function markReload(item, messageId) {
  return writeFlag(item, RELOAD_FLAG, { needed: true, at: typeof messageId === 'string' ? messageId : '' });
}

/** The weapon is loaded again: the mark and the magazine's count go together (clearing an absent flag is harmless). */
export function clearReload(item) {
  return Promise.all([clearFlag(item, RELOAD_FLAG), clearFlag(item, MAGAZINE_FLAG)]);
}

/**
 * The magazine size of a weapon: the attack item's own `ammunition.magazine`, else the hit Skill's, else the Skill used alone
 * (the order a query is read in); 0 is none.
 * @param {object} attackItem the gear weapon, or the Skill when the Attack is made with the Skill alone
 * @param {object|null} [hitSkill] the Skill the gear weapon is rolled with
 * @returns {number}
 */
export function magazineOf(attackItem, hitSkill = null) {
  for (const source of [attackItem?.type === 'gear' ? attackItem : null, hitSkill, attackItem?.type === 'skill' ? attackItem : null]) {
    const size = Math.max(0, Math.floor(Number(source?.system?.ammunition?.magazine) || 0));
    if (size > 0) return size;
  }
  return 0;
}

/** Shots (units) fired since the last reload, from the item flag `magazineShots`; 0 when absent. */
function readMagazineShots(item) {
  const flag = readFlag(item, MAGAZINE_FLAG);
  return Math.max(0, Math.floor(Number(flag?.fired) || 0));
}

/** Whether firing `units` more fills the weapon's magazine (read before the card posts, so the card carries the Reload button). */
export function magazineEmptiedBy(attackItem, hitSkill, units) {
  const size = magazineOf(attackItem, hitSkill);
  return size > 0 && readMagazineShots(attackItem) + Math.max(1, Math.floor(Number(units) || 1)) >= size;
}

/** Add `units` fired to the weapon's count (after the card posts). */
export function addMagazineShots(item, units) {
  return writeFlag(item, MAGAZINE_FLAG, { fired: readMagazineShots(item) + Math.max(1, Math.floor(Number(units) || 1)) });
}

/** The sheet's magazine readout "left/size" for a weapon with a magazine; empty for one without. */
export function magazineReadout(item, hitSkill = null) {
  const size = magazineOf(item, hitSkill);
  if (!size) return '';
  return reloadText('COG.Reload.Magazine', { left: Math.max(0, size - readMagazineShots(item)), size });
}

/** Whether a weapon's reload mark shows as a badge on the sheet (the mark is set). */
export function showsReloadBadge(item) {
  return readReload(item) !== null;
}

/**
 * The gate of an Attack with a weapon that still needs its reload: asks a Rule Break first (never a block). The mark stays
 * on a confirmed Attack.
 * @param {object} actor the attacker
 * @param {object} item the weapon used
 * The message names the cause: a magazine fired empty (its count has reached its size) or a Major Fail.
 * @param {object|null} [hitSkill] the Skill the gear weapon is rolled with (its magazine size counts)
 * @param {{ options?: object }} [params] the attack's options (`ruleBreak`, `interactive`)
 * @returns {Promise<{ proceed: boolean, flags: object }>}
 */
export async function gateWeaponReload(actor, item, hitSkill = null, { options = {} } = {}) {
  const clear = { proceed: true, flags: {} };
  if (!readReload(item)) return clear;
  const size = magazineOf(item, hitSkill);
  const spent = size > 0 && readMagazineShots(item) >= size;
  const name = item.name || actor?.name || '';
  const verdict = await confirmRuleBreak({
    title: reloadText('COG.Reload.GateTitle'),
    message: spent
      ? reloadText('COG.Reload.GateMessageMagazine', { name, n: size })
      : reloadText('COG.Reload.GateMessage', { name }),
    options
  });
  return verdict.confirmed ? { proceed: true, flags: { ruleBreak: true } } : { proceed: false, flags: {} };
}

/**
 * Whether an Attack leaves its weapon needing a reload: the roll is tagged `rule.reload` and
 * the first target's degree is a Major Fail or worse.
 * @param {{ tags: Iterable<string>, row: object|null|undefined }} p `row`: the first target's row
 */
export function needsReloadAfter({ tags, row }) {
  if (!hasRuleFlag([...(tags ?? [])], RULE_FLAGS.reload)) return false;
  return row?.outcomeId === O.MAJOR_FAILURE || row?.outcomeId === O.CRITICAL_FAILURE;
}

/** The Attack card's reload line with its Reload button. */
export function reloadLineHtml(actor, item) {
  return `<div class="cog-reload-line" style="margin-top: 6px; font-size: 11px;"><i class="fa-solid fa-gun"></i> ${escapeAttr(reloadText('COG.Reload.Line'))} `
    + `<button type="button" class="cog-assist-offer-btn" data-action="crawlerReloadWeapon" data-actor-uuid="${escapeAttr(actor.uuid)}" data-item-id="${escapeAttr(item.id)}">${escapeAttr(reloadText('COG.Reload.Button'))}</button></div>`;
}
