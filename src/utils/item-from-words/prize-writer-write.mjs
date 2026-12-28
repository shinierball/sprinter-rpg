/**
 * One Prize Writer "Write": make sure the world's skill is in the GM's workspace, run the request loop with the GM's key,
 * and return the bundle or a failure. The key is read only inside `withPrizeWriterKey` and handed straight to the
 * transport; nothing here logs, stores or returns it. Never throws.
 */
import { SYSTEM_ID } from '../../constants.mjs';
import { PRIZE_WRITER_SKILLS_SETTING } from './prize-writer-settings.mjs';
import { withPrizeWriterKey, prizeWriterKeyState } from './prize-writer-key.mjs';
import { sendMessages, createSkill, createSkillVersion, findSkillByName } from './anthropic-client.mjs';
import { buildPrizeWriterSkill, ensureWorldSkill, worldHashOf } from './prize-writer-skill.mjs';
import { prizeWriterReferences } from './prize-writer-references.mjs';
import { prizeWriterExampleBundle } from './prize-writer-prompt.mjs';
import { runPrizeWriter } from './prize-writer-run.mjs';

/** The version a skill the GM uploaded by hand is pinned to (the API resolves it to the newest). */
const MANUAL_SKILL_VERSION = 'latest';

const worldId = () => String(globalThis.game?.world?.id ?? '');
const readSkills = () => globalThis.game?.settings?.get(SYSTEM_ID, PRIZE_WRITER_SKILLS_SETTING) ?? {};
const writeSkills = (skills) => globalThis.game.settings.set(SYSTEM_ID, PRIZE_WRITER_SKILLS_SETTING, skills);

/** What the client setting holds for this world: `{ skillId, versionId, fingerprint, manual? }` or null. */
export function storedWorldSkill() {
  return readSkills()[worldId()] ?? null;
}

async function saveWorldSkill(entry) {
  const skills = { ...readSkills() };
  if (entry) skills[worldId()] = entry;
  else delete skills[worldId()];
  await writeSkills(skills);
}

/** The API form of this world's skill, built from the registries now. */
async function currentSkill({ localize }) {
  return buildPrizeWriterSkill({
    form: 'api', worldHash: worldHashOf(worldId()),
    references: prizeWriterReferences({ localize }), example: prizeWriterExampleBundle()
  });
}

/** The hash a skill's name carries (the upload form's file name needs it). */
export function worldSkillHash() {
  return worldHashOf(worldId());
}

/**
 * Where the world's skill stands: 'manual' (the GM named one), 'current' (uploaded at today's fingerprint), 'stale'
 * (uploaded, the registries have changed since) or 'none'.
 * @returns {Promise<'manual'|'current'|'stale'|'none'>}
 */
export async function prizeWriterSkillStatus({ localize } = {}) {
  const stored = storedWorldSkill();
  if (!stored?.skillId) return 'none';
  if (stored.manual) return 'manual';
  const skill = await currentSkill({ localize });
  return stored.fingerprint === skill.fingerprint ? 'current' : 'stale';
}

/** Name a skill the GM uploaded by hand (after the browser could not): the run pins it to its newest version. */
export async function saveManualSkillId(skillId) {
  const id = String(skillId ?? '').trim();
  if (!id) return false;
  await saveWorldSkill({ skillId: id, versionId: MANUAL_SKILL_VERSION, fingerprint: '', manual: true });
  return true;
}

const failure = (kind, extra = {}) => ({ ok: false, error: { kind, message: '' }, usage: null, turns: 0, ...extra });

/**
 * Run one Write.
 * @param {{ words: string, model: string, effort: string, signal?: AbortSignal, onProgress?: Function,
 *   fetch?: typeof fetch, localize?: (key: string) => string }} input
 * @returns {Promise<{ ok: true, bundle: object, usage: object, turns: number, uploaded: boolean }
 *   | { ok: false, error: { kind: string, message: string, category?: string|null, retryAfter?: number }, usage: object|null, turns: number,
 *     manualCleared?: true }>} `manualCleared`: a 404 cleared a skill the GM had named by hand
 *   `error.kind` is the transport's and the loop's, plus 'locked' (no key unlocked) and 'unexpected'
 */
export async function writePrizeBundle({ words, model, effort, signal, onProgress, fetch = globalThis.fetch, localize } = {}) {
  const keyState = prizeWriterKeyState();
  if (keyState !== 'unlocked' && keyState !== 'memory') return failure('locked');
  try {
    const skill = await currentSkill({ localize });
    return await withPrizeWriterKey(async (apiKey) => {
      const bound = { apiKey, fetch, signal };
      const client = {
        createSkill: (args) => createSkill(args, bound),
        createSkillVersion: (id, args) => createSkillVersion(id, args, bound),
        findSkillByName: (name) => findSkillByName(name, bound)
      };
      const stored = storedWorldSkill();
      let reference;
      let uploaded = false;
      if (stored?.manual) {
        reference = { skillId: stored.skillId, versionId: stored.versionId };
      } else {
        const ensured = await ensureWorldSkill({ skill, stored, client });
        if (!ensured.ok) {
          if (ensured.error?.kind === 'not-found') await saveWorldSkill(null);
          return { ok: false, error: ensured.error, usage: null, turns: 0 };
        }
        uploaded = ensured.uploaded;
        reference = { skillId: ensured.skillId, versionId: ensured.versionId };
        if (uploaded) await saveWorldSkill({ ...reference, fingerprint: skill.fingerprint });
      }
      const result = await runPrizeWriter({ words, model, effort, skill: reference, send: (request) => sendMessages(request, bound), onProgress, signal });
      // A skill the workspace no longer holds is forgotten, whether the GM named it or an upload made it; the window
      // needs to know it was a named one, so it offers the id field to name another.
      const cleared = !result.ok && result.error.kind === 'not-found';
      if (cleared) await saveWorldSkill(null);
      return { ...result, uploaded, ...(cleared && stored?.manual ? { manualCleared: true } : {}) };
    });
  } catch {
    // The transport never throws; whatever threw here is ours, and its text is not shown.
    return failure('unexpected');
  }
}
