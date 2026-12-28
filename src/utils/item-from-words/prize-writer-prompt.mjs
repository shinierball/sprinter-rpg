/**
 * The Prize Writer's request: the short fixed system prompt, the bundle envelope schema the reply is held to, the two
 * client tools, the few-shot bundle (built from shipped example content) and the Messages request body. Pure: no world
 * data, no time, no randomness, so the cached prefix (tools, system) is byte-identical from call to call.
 */
import {
  PRIZE_WRITER_CODE_EXECUTION_TOOL, PRIZE_WRITER_MAX_TOKENS, PRIZE_WRITER_MODELS, PRIZE_WRITER_DEFAULT_EFFORT, PRIZE_WRITER_EFFORTS,
  REFERENCE_SEARCH_LIMIT
} from './anthropic-constants.mjs';
import { PRIZE_WRITER_SYSTEM_TEXT, PRIZE_WRITER_FINISH, PRIZE_WRITER_TOOL_TEXT, PRIZE_WRITER_PRIZE_KINDS } from './prize-writer-skill-text.mjs';
import { FIND_CATALOG_KINDS } from './prize-writer-references.mjs';
import { DRAFT_FIELDS } from './draft-fields.mjs';
import { getPath, setPath } from '../set-path.mjs';
import { EXAMPLE_GEAR_SPECS } from '../../content/specs/examples/gear.mjs';
import { EXAMPLE_EFFECT_SPECS } from '../../content/specs/examples/effects.mjs';
import { SPECS as LOOT_BOX_SPECS } from '../../content/specs/examples/items/loot-boxes.mjs';

/**
 * How the finished bundle comes back: `'format'` holds the final text to the envelope through `output_config.format`;
 * `'tool'` is the documented fallback, a strict `submit_bundle` tool carrying the same envelope, for when structured
 * outputs are refused beside a skills container.
 */
const PRIZE_WRITER_ENVELOPE = 'format';
const ENVELOPES = Object.freeze(['format', 'tool']);
const SKILL_LABEL = 'Prize Writer (its name starts with prize-writer)';

const str = (description) => ({ type: 'string', description });
const strictObject = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });

/**
 * The bundle envelope: every property required, no unions, no numeric or length limits, so it spends none of the
 * structured-output limits on optional or union parameters and never changes with homebrew. The inside of each document
 * travels as the string `system_json`, cleaned by the checker. Also the skill's `bundle.schema.json`.
 * @returns {object} a fresh JSON Schema object
 */
export function bundleEnvelopeSchema() {
  return strictObject({
    summary: str('One plain sentence about the whole bundle.'),
    documents: {
      type: 'array',
      description: 'Every document the bundle makes, in any order.',
      items: strictObject({
        type: { type: 'string', enum: [...PRIZE_WRITER_PRIZE_KINDS], description: 'The prize kind. A loot box is loot with system lootType "box".' },
        identifier: str('Lowercase words joined by hyphens, unique in the bundle; other documents point here by it.'),
        name: str('An original name.'),
        description: str('One to three plain sentences, original words, no HTML.'),
        system_json: str('The document\'s system fields as one JSON object, written as a string.')
      })
    },
    unexpressed: { type: 'array', description: 'What the request asked for that no field can hold.', items: { type: 'string' } }
  });
}

/** The client tools, sorted by name, each strict with every property required. */
function clientTools(envelope) {
  const limit = String(REFERENCE_SEARCH_LIMIT);
  const t = PRIZE_WRITER_TOOL_TEXT;
  const tools = [
    {
      name: 'find_catalog', description: t.findCatalog.replace('{limit}', limit), strict: true,
      input_schema: strictObject({ kind: { type: 'string', enum: [...FIND_CATALOG_KINDS], description: t.findCatalogKind }, query: str(t.findCatalogQuery) })
    },
    {
      name: 'find_tags', description: t.findTags.replace('{limit}', limit), strict: true,
      input_schema: strictObject({ namespace: str(t.findTagsNamespace), query: str(t.findTagsQuery) })
    }
  ];
  if (envelope === 'tool') tools.push({ name: 'submit_bundle', description: t.submitBundle, strict: true, input_schema: bundleEnvelopeSchema() });
  return tools.sort((a, b) => a.name.localeCompare(b.name));
}

const envelopeOf = (envelope) => (ENVELOPES.includes(envelope) ? envelope : PRIZE_WRITER_ENVELOPE);

/** The short system prompt: role, read the skill, finish with the bundle. No world data and no time. */
function prizeWriterSystemPrompt({ envelope } = {}) {
  return PRIZE_WRITER_SYSTEM_TEXT.replace('{skill}', SKILL_LABEL).replace('{finish}', PRIZE_WRITER_FINISH[envelopeOf(envelope)]);
}

/**
 * The Messages request body. Prefix order (the cache key): tools, then the system prompt with the cache breakpoint; the
 * conversation (the GM's words first) comes after it, built by the caller.
 * @param {{ model?: string, effort?: string, skill: { skillId: string, versionId: string }, messages: object[],
 *   containerId?: string, envelope?: 'format'|'tool' }} input
 * @returns {object}
 */
export function buildPrizeWriterRequest({ model, effort, skill, messages, containerId, envelope } = {}) {
  const mode = envelopeOf(envelope);
  const body = {
    model: PRIZE_WRITER_MODELS.some((m) => m.id === model) ? model : PRIZE_WRITER_MODELS[0].id,
    max_tokens: PRIZE_WRITER_MAX_TOKENS,
    tools: [{ type: PRIZE_WRITER_CODE_EXECUTION_TOOL, name: 'code_execution' }, ...clientTools(mode)],
    system: [{ type: 'text', text: prizeWriterSystemPrompt({ envelope: mode }), cache_control: { type: 'ephemeral' } }],
    container: { ...(containerId ? { id: containerId } : {}), skills: [{ type: 'custom', skill_id: skill?.skillId, version: skill?.versionId }] },
    output_config: {
      effort: PRIZE_WRITER_EFFORTS.includes(effort) ? effort : PRIZE_WRITER_DEFAULT_EFFORT,
      ...(mode === 'format' ? { format: { type: 'json_schema', schema: bundleEnvelopeSchema() } } : {})
    },
    messages: Array.isArray(messages) ? messages : []
  };
  return body;
}

/** How many sentences of an example's description the few-shot keeps (the skill asks for one to three). */
const EXAMPLE_DESCRIPTION_SENTENCES = 2;

/** Plain text of a spec's `<p>` description, cut to its first sentences. */
function plainDescription(html) {
  const text = String(html ?? '').split('</p>').join(' ').split('<p>').join('').trim();
  const sentences = text.split('. ');
  return sentences.slice(0, EXAMPLE_DESCRIPTION_SENTENCES).join('. ').concat(sentences.length > EXAMPLE_DESCRIPTION_SENTENCES ? '.' : '').trim();
}

/** A box or reward row with only what a bundle writes: no uuid, image or display name (the game fills them). */
const bundleRow = (row, keys) => Object.fromEntries(keys.filter((k) => row[k] !== undefined && row[k] !== '').map((k) => [k, row[k]]));
const BOX_ROW_KEYS = Object.freeze(['kind', 'identifier', 'quantity', 'formula', 'rank', 'tier', 'label']);
const REWARD_ROW_KEYS = Object.freeze(['tier', 'identifier', 'quantity']);

/** One shipped spec as a file-form bundle document: its draft type, identifier, plain description and only the drafted paths. */
function bundleDocument(spec) {
  const type = spec.type === 'gear' && spec.system?.isWeapon ? 'weapon' : spec.type;
  const system = {};
  const { scalars, arrays } = DRAFT_FIELDS[type];
  for (const path of [...scalars, ...arrays]) {
    const value = getPath(spec.system, path);
    if (value === undefined || value === '') continue;
    if (path === 'box.contents') setPath(system, path, value.map((row) => bundleRow(row, BOX_ROW_KEYS)));
    else if (path === 'rewardBoxes') setPath(system, path, value.map((row) => bundleRow(row, REWARD_ROW_KEYS)));
    else setPath(system, path, structuredClone(value));
  }
  return { type, identifier: spec.system.identifier, name: spec.name, description: plainDescription(spec.system.description), system };
}

const byIdentifier = (specs, identifier) => specs.find((spec) => spec.system?.identifier === identifier);

/**
 * The shipped example documents the few-shot is built from: an achievement that pays a box, the box, the prize inside it,
 * and a weapon whose hit lands a debuff, with the debuff.
 */
const EXAMPLE_SOURCE = Object.freeze({
  documents: Object.freeze([
    byIdentifier(LOOT_BOX_SPECS, 'stood-near-the-explosion'),
    byIdentifier(LOOT_BOX_SPECS, 'studio-audience-gift-bag'),
    byIdentifier(LOOT_BOX_SPECS, 'commemorative-foam-finger'),
    byIdentifier(EXAMPLE_GEAR_SPECS, 'regulation-novelty-mallet'),
    byIdentifier(EXAMPLE_EFFECT_SPECS, 'stage-fright')
  ]),
  summary: 'A Silver achievement for standing too close to a stunt, paying a gift bag with a souvenir inside, plus a prop mallet whose hit lands Stage Fright.',
  unexpressed: Object.freeze(['the mallet landing Stage Fright only from Rank 3 of its Skill'])
});

/**
 * The few-shot bundle (`examples/bundle.json`), in the file form (`system` as an object), built from shipped example content.
 * @param {{ documents: object[], summary: string, unexpressed: string[] }} [source] example specs (default: the shipped set)
 * @returns {{ summary: string, documents: object[], unexpressed: string[] }}
 */
export function prizeWriterExampleBundle(source = EXAMPLE_SOURCE) {
  return { summary: source.summary, documents: source.documents.filter(Boolean).map(bundleDocument), unexpressed: [...source.unexpressed] };
}
