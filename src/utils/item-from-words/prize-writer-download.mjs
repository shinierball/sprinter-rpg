import { zipStore } from '../zip-store.mjs';
import { buildPrizeWriterSkill } from './prize-writer-skill.mjs';
import { prizeWriterReferences, catalogSnapshot, tagSnapshot } from './prize-writer-references.mjs';
import { prizeWriterExampleBundle } from './prize-writer-prompt.mjs';

const ZIP_MIME = 'application/zip';
const ZIP_EXTENSION = '.zip';

/**
 * The Claude Code form of the skill as one store-only zip: every file under a folder named after the skill, so unzipping
 * into `~/.claude/skills/` (or a project's `.claude/skills/`) leaves `prize-writer/SKILL.md`.
 * @param {{ localize?: (key: string) => string, form?: 'cli'|'api', worldHash?: string, catalogs?: object, tags?: object, modified?: Date }} [options]
 *   `form: 'api'` (with `worldHash`) is the upload form, with no snapshots; the Claude Code form's snapshots default to the world's registries
 * @returns {Promise<{ filename: string, bytes: Uint8Array }>}
 */
async function buildPrizeWriterZip({ localize, form = 'cli', worldHash, catalogs = form === 'cli' ? catalogSnapshot() : {}, tags = form === 'cli' ? tagSnapshot() : {}, modified } = {}) {
  const skill = await buildPrizeWriterSkill({
    form, worldHash, references: prizeWriterReferences({ localize }), example: prizeWriterExampleBundle(), catalogs, tags
  });
  const files = skill.files.map((f) => ({ path: `${skill.name}/${f.path}`, text: f.text }));
  return { filename: `${skill.name}${ZIP_EXTENSION}`, bytes: zipStore(files, { modified }) };
}

/**
 * Build the Claude Code skill and hand it to the browser as a download.
 * @param {{ save?: (blob: Blob, type: string, filename: string) => unknown, localize?: Function, form?: 'cli'|'api', worldHash?: string,
 *   catalogs?: object, tags?: object, modified?: Date }} [options] `save` defaults to Foundry's `saveDataToFile`; the rest are `buildPrizeWriterZip`'s
 * @returns {Promise<string>} the file name saved
 */
export async function downloadPrizeWriterSkill({ save = foundry.utils.saveDataToFile, ...build } = {}) {
  const { filename, bytes } = await buildPrizeWriterZip(build);
  await save(new Blob([bytes], { type: ZIP_MIME }), ZIP_MIME, filename);
  return filename;
}

/** The file a saved bundle goes to: the name the Claude Code skill writes and "Open a bundle" expects. */
const BUNDLE_FILENAME = 'prize-bundle.json';
const JSON_MIME = 'application/json';

/**
 * Hand a bundle to the browser as `prize-bundle.json` (Question H7-9 b), in the file form `parseBundle` reads: each document's
 * fields in `system`, an unreadable document with its `broken` reason. Nothing is stored in the world.
 * @param {{ summary: string, unexpressed: string[], documents: object[] }} bundle what the review holds (`parseBundle`'s shape)
 * @param {{ save?: (data: string, type: string, filename: string) => unknown }} [options] `save` defaults to Foundry's `saveDataToFile`
 * @returns {Promise<string>} the file name saved
 */
export async function downloadPrizeBundle(bundle, { save = foundry.utils.saveDataToFile } = {}) {
  await save(`${JSON.stringify(bundle, null, 2)}\n`, JSON_MIME, BUNDLE_FILENAME);
  return BUNDLE_FILENAME;
}
