/**
 * Prize Writer settings. All four are `scope: 'client'`: the
 * stored key (a lock record, 10.97c), the uploaded skill ids and the GM's model choice belong to one browser, never
 * to the world. None is in Configure Settings: the window's own Model and Effort selects are the one place to set the
 * last two (bug hunt 7 PW-16).
 */
import { SYSTEM_ID } from '../../constants.mjs';
import { PRIZE_WRITER_MODELS, PRIZE_WRITER_EFFORTS, PRIZE_WRITER_DEFAULT_EFFORT } from './anthropic-constants.mjs';

/** The key's lock record (AES-GCM ciphertext and its KDF parameters), or null. Only the key module reads it. */
export const PRIZE_WRITER_KEY_LOCK_SETTING = 'prizeWriterKeyLock';
/** World id -> { skillId, versionId, fingerprint } of the skill uploaded for that world. */
export const PRIZE_WRITER_SKILLS_SETTING = 'prizeWriterSkills';
export const PRIZE_WRITER_MODEL_SETTING = 'prizeWriterModel';
export const PRIZE_WRITER_EFFORT_SETTING = 'prizeWriterEffort';

const choices = (entries) => Object.fromEntries(entries);

/** Called from `registerSettings()`. */
export function registerPrizeWriterSettings(settings) {
  settings.register(SYSTEM_ID, PRIZE_WRITER_KEY_LOCK_SETTING, {
    name: 'Prize Writer Key Lock', hint: 'The Anthropic API key, encrypted under a passphrase. Stays in this browser.',
    scope: 'client', config: false, type: Object, default: null
  });
  settings.register(SYSTEM_ID, PRIZE_WRITER_SKILLS_SETTING, {
    name: 'Prize Writer Skills', hint: 'The skill uploaded to your Anthropic workspace for each world.',
    scope: 'client', config: false, type: Object, default: {}
  });
  settings.register(SYSTEM_ID, PRIZE_WRITER_MODEL_SETTING, {
    name: 'Prize Writer Model', hint: 'The Claude model the Prize Writer calls.',
    scope: 'client', config: false, type: String, default: PRIZE_WRITER_MODELS[0].id,
    choices: choices(PRIZE_WRITER_MODELS.map((m) => [m.id, m.label]))
  });
  settings.register(SYSTEM_ID, PRIZE_WRITER_EFFORT_SETTING, {
    name: 'Prize Writer Effort', hint: 'How hard the model thinks: lower is cheaper and faster.',
    scope: 'client', config: false, type: String, default: PRIZE_WRITER_DEFAULT_EFFORT,
    choices: choices(PRIZE_WRITER_EFFORTS.map((e) => [e, e]))
  });
}
