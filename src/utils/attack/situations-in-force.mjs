/**
 * The attack situations in force that a player should see at a glance (pure data, no DOM): the scene's marks, the marks
 * on the player's own token (read against it, or on its own attacks) and the marks on its first target. The rows are the
 * GM's marks as `marksInForce` judges them now; the labels are the tag definitions' and the light band names.
 * Core rulebook p. 83: the player and the GM decide the modifiers; pp. 84-85: cover, darkness, weather, ground, high ground.
 */
import { MARK_KINDS, SITUATION_SIDES } from '../../data/rules/attack-situation-rules.mjs';
import { marksInForce } from './situation-marks.mjs';
import { markLabel } from './situation-panel.mjs';
import { attackText } from './attack-text.mjs';

const T = (key, data) => attackText(`COG.AttackSituation.${key}`, data);

/** The words for a mark's lifetime ("Until it moves"), shown as the row's note. */
const lifetimeNote = (mark) => T(`Window.Until.${mark.until}`);

/** How a mark on the player's own token reads: an attacker-side tag or Unseen is about its attacks, the rest is against it. */
function ownRow(mark) {
  if (mark.kind === MARK_KINDS.unseen) return { label: T('AttackerUnseen'), side: 'yours' };
  const yours = mark.kind === MARK_KINDS.tag && SITUATION_SIDES[mark.tag] === 'attacker';
  return { label: T(yours ? 'InForce.Yours' : 'InForce.Against', { label: markLabel(mark) }), side: yours ? 'yours' : 'against' };
}

/** How a mark on the first target reads: the target-side marks only (an attacker-side mark there is about its own attacks). */
function targetRow(mark) {
  if (mark.kind === MARK_KINDS.unseen) return { label: T('TargetUnseen'), side: 'target' };
  if (mark.kind === MARK_KINDS.tag && SITUATION_SIDES[mark.tag] === 'attacker') return null;
  return { label: T('InForce.Target', { label: markLabel(mark) }), side: 'target' };
}

/**
 * @param {{ scene?: object|null, token?: object|null, targetToken?: object|null, now?: object }} ctx
 *   `token` is the HUD's token, `targetToken` the user's first target; documents or placeables, any may be absent
 * @returns {{ rows: { label: string, side: 'scene'|'against'|'yours'|'target', note: string }[], any: boolean }}
 */
export function situationsInForceView({ scene = null, token = null, targetToken = null, now } = {}) {
  const rows = [];
  for (const m of marksInForce(scene, now)) rows.push({ label: T('InForce.Scene', { label: markLabel(m) }), side: 'scene', note: lifetimeNote(m) });
  for (const m of marksInForce(token, now)) rows.push({ ...ownRow(m), note: lifetimeNote(m) });
  const same = targetToken && (targetToken === token || (targetToken.id && targetToken.id === token?.id));
  if (targetToken && !same) {
    for (const m of marksInForce(targetToken, now)) {
      const row = targetRow(m);
      if (row) rows.push({ ...row, note: lifetimeNote(m) });
    }
  }
  return { rows, any: rows.length > 0 };
}
