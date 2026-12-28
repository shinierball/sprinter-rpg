/**
 * The Prize Writer skill: one generated folder in two forms. The API form is uploaded to the GM's workspace through the
 * Skills API and used by the in-app call; the Claude Code form is downloaded and adds snapshots of the world's catalogs
 * and tags. Both forms share every file but those two snapshot folders and the `name:` line of `SKILL.md`. Pure apart
 * from the injected Skills client.
 */
import { PRIZE_WRITER_SKILL_NAME, SKILL_NAME_MAX_CHARS, SKILL_DESCRIPTION_MAX_CHARS } from './anthropic-constants.mjs';
import {
  PRIZE_WRITER_SKILL_DESCRIPTION, PRIZE_WRITER_SKILL_INTRO, PRIZE_WRITER_SKILL_INDEX_HEADING, PRIZE_WRITER_SKILL_DELIVERY,
  PRIZE_WRITER_PRIZE_KINDS
} from './prize-writer-skill-text.mjs';
import { bundleEnvelopeSchema } from './prize-writer-prompt.mjs';
import { sha256 } from '../../sourcery/hash.mjs';

/** Hex digits of the world id's hash the API form's name carries. */
const WORLD_HASH_HEX = 8;
const SKILL_FILE = 'SKILL.md';
const SCHEMA_FILE = 'bundle.schema.json';
const EXAMPLE_FILE = 'examples/bundle.json';
/** Words the Skills API refuses in a skill name. */
const RESERVED_NAME_WORDS = Object.freeze(['anthropic', 'claude']);
const NAME_CHARACTERS = 'abcdefghijklmnopqrstuvwxyz0123456789-';
const HEX = '0123456789abcdef';

/** Why a name or description breaks the Skills API rules, or '' (lowercase letters, digits, hyphens; lengths; no XML tag; no reserved word). */
function frontmatterProblem(name, description) {
  if (!name || name.length > SKILL_NAME_MAX_CHARS) return `name must be 1-${SKILL_NAME_MAX_CHARS} characters`;
  if ([...name].some((ch) => !NAME_CHARACTERS.includes(ch))) return 'name may hold only lowercase letters, digits and hyphens';
  if (RESERVED_NAME_WORDS.some((w) => name.includes(w))) return 'name holds a reserved word';
  if (!description || description.length > SKILL_DESCRIPTION_MAX_CHARS) return `description must be 1-${SKILL_DESCRIPTION_MAX_CHARS} characters`;
  if (description.includes('<') || description.includes('>')) return 'description may not hold XML tags';
  return '';
}

/**
 * The API form's skill name for a world: the base name and the first eight hex digits of the world id's hash, so the
 * world's title never leaves the browser and two worlds never share a skill.
 * @param {string} worldHash a SHA-256 hex digest (`worldHashOf`)
 * @returns {string}
 */
function worldSkillName(worldHash) {
  const hex = [...String(worldHash ?? '').toLowerCase()].filter((ch) => HEX.includes(ch)).join('').slice(0, WORLD_HASH_HEX);
  if (hex.length !== WORLD_HASH_HEX) throw new Error(`worldSkillName needs ${WORLD_HASH_HEX} hex digits`);
  return `${PRIZE_WRITER_SKILL_NAME}-${hex}`;
}

/** SHA-256 hex of a world id, for `worldSkillName`. */
export function worldHashOf(worldId) {
  return sha256(String(worldId ?? ''));
}

/** SHA-256 hex over `${path}\n${text}\n` of the files sorted by path: equal for equal skills, whatever the order given. */
function skillFingerprint(files) {
  const sorted = [...files].sort((a, b) => (a.path < b.path ? -1 : (a.path > b.path ? 1 : 0)));
  return sha256(sorted.map((f) => `${f.path}\n${f.text}\n`).join(''));
}

/** A frontmatter value as a YAML double-quoted scalar (a JSON string is one): a plain scalar breaks on a colon followed by a space. */
const yamlQuoted = (text) => JSON.stringify(String(text));

/** `SKILL.md`: frontmatter, the frame, the index of every shared file, the delivery paragraphs. */
function skillMarkdown(name, references) {
  const index = [
    ...Object.values(references).map(({ file, line }) => `- [${file}](${file}): ${line}`),
    `- [${SCHEMA_FILE}](${SCHEMA_FILE}): the exact shape of the bundle`,
    `- [${EXAMPLE_FILE}](${EXAMPLE_FILE}): a worked bundle, with each document's fields as an object`
  ];
  return [
    '---', `name: ${yamlQuoted(name)}`, `description: ${yamlQuoted(PRIZE_WRITER_SKILL_DESCRIPTION)}`, '---', '',
    PRIZE_WRITER_SKILL_INTRO.replace('{kinds}', PRIZE_WRITER_PRIZE_KINDS.join(', ')),
    PRIZE_WRITER_SKILL_INDEX_HEADING,
    ...index, '',
    PRIZE_WRITER_SKILL_DELIVERY
  ].join('\n');
}

const tsv = (header, rows) => `${[header, ...rows].map((r) => r.join('\t')).join('\n')}\n`;
/** A snapshot file name from a catalog kind or a tag namespace: lowercase letters, digits, hyphens. */
const fileStem = (key) => [...String(key).toLowerCase()].map((ch) => (NAME_CHARACTERS.includes(ch) ? ch : '-')).join('') || 'unnamed';

/**
 * Build one form of the skill.
 * @param {{ references: Record<string, { file: string, line: string, text: string }>, example: object, form: 'api'|'cli',
 *   worldHash?: string, catalogs?: Record<string, Array<{ identifier: string, name: string, type: string }>>,
 *   tags?: Record<string, Array<{ id: string, label: string }>> }} input `worldHash` is needed by the API form; `catalogs` and
 *   `tags` are read by the CLI form only (`catalogSnapshot()`, `tagSnapshot()`)
 * @returns {Promise<{ name: string, files: Array<{ path: string, text: string }>, fingerprint: string }>} files sorted by path;
 *   the folder name is `name`
 */
export async function buildPrizeWriterSkill({ references, example, form, worldHash, catalogs = {}, tags = {} }) {
  const name = form === 'api' ? worldSkillName(worldHash) : PRIZE_WRITER_SKILL_NAME;
  const problem = frontmatterProblem(name, PRIZE_WRITER_SKILL_DESCRIPTION);
  if (problem) throw new Error(`Prize Writer skill: ${problem}`);
  const files = [
    { path: SKILL_FILE, text: skillMarkdown(name, references) },
    ...Object.values(references).map(({ file, text }) => ({ path: file, text })),
    { path: SCHEMA_FILE, text: `${JSON.stringify(bundleEnvelopeSchema(), null, 2)}\n` },
    { path: EXAMPLE_FILE, text: `${JSON.stringify(example, null, 2)}\n` }
  ];
  if (form !== 'api') {
    for (const [kind, rows] of Object.entries(catalogs)) {
      files.push({ path: `catalogs/${fileStem(kind)}.tsv`, text: tsv(['identifier', 'name', 'type'], rows.map((r) => [r.identifier, r.name, r.type])) });
    }
    for (const [namespace, rows] of Object.entries(tags)) {
      files.push({ path: `tags/${fileStem(namespace)}.tsv`, text: tsv(['id', 'label'], rows.map((r) => [r.id, r.label])) });
    }
  }
  files.sort((a, b) => (a.path < b.path ? -1 : (a.path > b.path ? 1 : 0)));
  return { name, files, fingerprint: skillFingerprint(files) };
}

/**
 * Make sure the world's skill exists at the current fingerprint: reuse the stored version when the fingerprint matches,
 * add a version to the stored (or found by name) skill when it does not, else create the skill.
 * @param {{ skill: { name: string, files: Array<{ path: string, text: string }>, fingerprint: string },
 *   stored?: { skillId?: string, versionId?: string, fingerprint?: string }|null,
 *   client: { createSkill: Function, createSkillVersion: Function, findSkillByName: Function } }} input the client's functions
 *   are `anthropic-client.mjs`'s with the key and fetch already bound (`(args) => createSkill(args, { apiKey, fetch })`)
 * @returns {Promise<{ ok: true, skillId: string, versionId: string, uploaded: boolean }|{ ok: false, error: object }>}
 */
export async function ensureWorldSkill({ skill, stored, client }) {
  if (stored?.skillId && stored.versionId && stored.fingerprint === skill.fingerprint) {
    return { ok: true, skillId: stored.skillId, versionId: stored.versionId, uploaded: false };
  }
  const upload = { files: skill.files, folder: skill.name };
  const addVersion = async (skillId) => {
    const r = await client.createSkillVersion(skillId, upload);
    return r.ok ? { ok: true, skillId, versionId: r.version.id, uploaded: true } : r;
  };
  if (stored?.skillId) {
    const r = await addVersion(stored.skillId);
    if (r.ok || r.error?.kind !== 'not-found') return r;
  }
  const found = await client.findSkillByName(skill.name);
  if (!found.ok) return found;
  if (found.skill) return addVersion(found.skill.id);
  const created = await client.createSkill({ ...upload, displayName: skill.name });
  return created.ok ? { ok: true, skillId: created.skill.id, versionId: created.skill.latestVersionId, uploaded: true } : created;
}
