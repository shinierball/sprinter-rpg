/**
 * The GM's "Hide from players" control on a conditions row: what the row offers, the small dialog that asks for the
 * Difficulty and the Skill that works the debuff out, and the write. The mask itself is `utils/effects/debuff-mask.mjs`.
 */
import { DIAGNOSE_SKILL_TAG, isMaskedDebuff, maskUpdate, unmaskDebuff } from '../../utils/effects/debuff-mask.mjs';
import { belongsToTransformation } from '../../utils/character/transform-rules.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { localiseKey } from '../../utils/lang-text.mjs';
import { skillPickOptions } from '../../utils/skill/skill-pick-options.mjs';

/**
 * What a conditions row shows about the mask for one viewer. Nothing is set while hiding by hand is off.
 * @param {object} item the debuff
 * @param {{ isGM?: boolean }|null|undefined} user
 * @returns {{ masked: boolean, hidden: boolean, canToggle: boolean, canAsk: boolean, askLabel: string, toggleLabel: string }} `masked`: the viewer is shown the stand-in; `hidden`: the GM sees a hidden debuff
 */
export function maskRowView(item, user) {
  const isGM = user?.isGM === true;
  const hiddenByHand = isMaskedDebuff(item);
  return {
    masked: hiddenByHand && !isGM,
    hidden: hiddenByHand && isGM,
    // A changed body is visible to everyone, so a changed affliction and a form trait are never offered the toggle
    canToggle: isGM && !belongsToTransformation(item),
    canAsk: hiddenByHand,
    askLabel: localiseKey('COG.Debuff.Diagnose.AskLabel'),
    toggleLabel: localiseKey(hiddenByHand ? 'COG.Hide.Show' : 'COG.Hide.Hide')
  };
}

/**
 * Ask the GM for the Difficulty and the Skill. Null when cancelled.
 * @param {object} item the debuff being hidden
 * @returns {Promise<{ dc: number|null, skill: string }|null>} `dc` null is the book's default Difficulty
 */
async function askHideDebuff(item) {
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  if (typeof DialogV2?.prompt !== 'function') return null;
  const options = (await skillPickOptions(DIAGNOSE_SKILL_TAG, { first: DIAGNOSE_SKILL_TAG, firstLabel: 'First Aid' })).map((o) => `<option value="${escapeAttr(o.value)}"${o.selected ? ' selected' : ''}>${escapeAttr(o.label)}</option>`).join('');
  const label = (key) => escapeAttr(localiseKey(key));
  const content = `<p>${escapeAttr(localiseKey('COG.Debuff.Masked.Dialog.Intro', { name: String(item?.name ?? '') }))}</p>`
    + `<div class="form-group"><label>${label('COG.Hide.Dialog.Difficulty')}</label><input type="number" name="dc" min="0" step="1" placeholder="${label('COG.Hide.Dialog.DifficultyHint')}"></div>`
    + `<div class="form-group"><label>${label('COG.Hide.Dialog.Skill')}</label><select name="skill">${options}</select></div>`;
  const answer = await DialogV2.prompt({
    window: { title: localiseKey('COG.Debuff.Masked.Dialog.Title') },
    content,
    ok: {
      label: localiseKey('COG.Hide.Dialog.Submit'),
      callback: (event, button) => {
        const els = button.form?.elements;
        const typed = String(els?.dc?.value ?? '').trim();
        const dc = typed === '' || !Number.isFinite(Number(typed)) ? null : Math.max(0, Math.floor(Number(typed)));
        return { dc, skill: String(els?.skill?.value || DIAGNOSE_SKILL_TAG) };
      }
    },
    rejectClose: false,
    modal: true
  });
  return answer && typeof answer === 'object' ? answer : null;
}

/**
 * The conditions row's toggle: a hidden debuff is shown again; a visible one is hidden after the dialog. GM only, and
 * not on a changed affliction or a form trait.
 * @param {object} item the debuff
 * @param {{ isGM?: boolean }} [user]
 * @returns {Promise<'hidden'|'shown'|null>} what was done, or null
 */
export async function toggleDebuffMask(item, user = globalThis.game?.user) {
  if (!item || !user?.isGM) return null;
  if (isMaskedDebuff(item)) {
    await unmaskDebuff(item);
    return 'shown';
  }
  if (belongsToTransformation(item)) {
    globalThis.ui?.notifications?.warn?.(localiseKey('COG.Debuff.Masked.Refused'));
    return null;
  }
  const answer = await askHideDebuff(item);
  if (!answer) return null;
  await item.update(maskUpdate({ by: user.id ?? '', at: globalThis.game?.time?.worldTime ?? 0, dc: answer.dc, skill: answer.skill }));
  return 'hidden';
}
