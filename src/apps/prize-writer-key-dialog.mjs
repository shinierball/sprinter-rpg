/**
 * The Prize Writer's key dialog: add a key (with an optional passphrase lock) or unlock the stored one. The key and the
 * passphrase live in password inputs that are never given a value; they are read once, handed to the key module and not
 * kept, logged or shown. A wrong passphrase is a notice, never a block on anything but the key.
 */
import { prizeWriterText as t } from './prize-writer-text.mjs';
import { escapeAttr } from '../utils/escape-attr.mjs';
import { canLock } from '../utils/item-from-words/prize-writer-key-lock.mjs';
import {
  prizeWriterKeyHint, setPrizeWriterKey, unlockPrizeWriterKey, forgetPrizeWriterKey
} from '../utils/item-from-words/prize-writer-key.mjs';

const field = (name, labelKey, { type = 'password', autocomplete = 'off' } = {}) => `<div class="form-group"><label>${escapeAttr(t(labelKey))}</label><div class="form-fields"><input type="${escapeAttr(type)}" name="${escapeAttr(name)}" autocomplete="${escapeAttr(autocomplete)}" spellcheck="false"></div></div>`;

/** The body of the add-a-key dialog. Every string is a lang string, escaped; no input carries a value. */
function addBody(secure) {
  const note = secure ? t('Dialog.ThreatNote') : `${t('Dialog.ThreatNote')} ${t('Dialog.InsecureNote')}`;
  return [
    `<p class="hint">${escapeAttr(t('Dialog.KeyAdvice'))}</p>`,
    field('apiKey', 'Dialog.KeyLabel'),
    secure ? `<div class="form-group"><label class="checkbox"><input type="checkbox" name="remember" checked> ${escapeAttr(t('Dialog.Remember'))}</label></div>` : '',
    secure ? field('passphrase', 'Dialog.Passphrase', { autocomplete: 'new-password' }) : '',
    secure ? field('repeat', 'Dialog.PassphraseRepeat', { autocomplete: 'new-password' }) : '',
    secure ? `<p class="hint">${escapeAttr(t('Dialog.PassphraseHint'))}</p>` : '',
    `<p class="hint">${escapeAttr(note)}</p>`
  ].join('');
}

const unlockBody = () => [
  `<p class="hint">${escapeAttr(t('Dialog.UnlockIntro', { hint: prizeWriterKeyHint() }))}</p>`,
  field('passphrase', 'Dialog.Passphrase', { autocomplete: 'current-password' })
].join('');

const warn = (key) => globalThis.ui?.notifications?.warn?.(t(key));
const valueOf = (form, name) => String(form?.querySelector?.(`[name="${name}"]`)?.value ?? '');
const checked = (form, name) => form?.querySelector?.(`[name="${name}"]`)?.checked === true;

/** Save what the add dialog holds. @returns {Promise<boolean>} whether a key is now set */
async function saveFromForm(form) {
  const remember = checked(form, 'remember') && canLock();
  const passphrase = valueOf(form, 'passphrase');
  if (remember && passphrase !== valueOf(form, 'repeat')) {
    warn('Dialog.PassphraseMismatch');
    return false;
  }
  const result = await setPrizeWriterKey(valueOf(form, 'apiKey'), { passphrase, remember });
  if (!result.ok) {
    warn(result.reason === 'no-passphrase' ? 'Dialog.NeedPassphrase' : 'Dialog.NeedKey');
    return false;
  }
  return true;
}

/**
 * Ask for the key (`add`) or for the passphrase of the stored one (`unlock`).
 * @param {{ mode: 'add'|'unlock' }} options
 * @returns {Promise<boolean>} whether the key can be used when the dialog closes
 */
export async function openPrizeWriterKeyDialog({ mode }) {
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  if (typeof DialogV2?.wait !== 'function') return false;
  const adding = mode !== 'unlock';
  const answer = await DialogV2.wait({
    window: { title: t(adding ? 'Dialog.AddTitle' : 'Dialog.UnlockTitle'), icon: 'fa-solid fa-key' },
    content: adding ? addBody(canLock()) : unlockBody(),
    buttons: [
      {
        action: 'save', label: t(adding ? 'Dialog.Save' : 'Dialog.Unlock'), icon: 'fa-solid fa-check', default: true,
        callback: async (_event, button) => {
          const form = button?.form;
          if (adding) return (await saveFromForm(form)) ? 'ok' : 'no';
          const result = await unlockPrizeWriterKey(valueOf(form, 'passphrase'));
          if (!result.ok) warn('Dialog.WrongPassphrase');
          return result.ok ? 'ok' : 'no';
        }
      },
      { action: 'cancel', label: t('Dialog.Cancel'), icon: 'fa-solid fa-xmark' }
    ],
    rejectClose: false
  });
  return answer === 'ok';
}

/** Forget the key after a plain confirm. @returns {Promise<boolean>} whether it was forgotten */
export async function confirmForgetPrizeWriterKey() {
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  const sure = await DialogV2?.confirm?.({ window: { title: t('Dialog.ForgetTitle') }, content: `<p>${escapeAttr(t('Dialog.ForgetBody'))}</p>`, rejectClose: false });
  if (!sure) return false;
  await forgetPrizeWriterKey();
  return true;
}
