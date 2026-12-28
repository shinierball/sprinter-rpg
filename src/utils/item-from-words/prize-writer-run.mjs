/**
 * The Prize Writer's request loop: send, answer the model's client tool calls, resume a paused turn, and read the finished
 * bundle. Pure apart from the injected `send` (the transport of `anthropic-client.mjs`), never throws, and never sees the
 * API key. Each turn appends the assistant message's whole `content` unchanged (thinking blocks and server tool blocks
 * included: the API reads them back), then one user message holding every client `tool_result` of that turn.
 */
import {
  ANTHROPIC_PRICES_PER_MTOK, HAIKU_LONG_PROMPT_TOKENS, PRIZE_WRITER_MAX_TURNS
} from './anthropic-constants.mjs';
import { buildPrizeWriterRequest } from './prize-writer-prompt.mjs';
import { answerToolCall } from './prize-writer-references.mjs';
import { parseBundle } from './check-bundle.mjs';

/** The client tool that carries the bundle when the envelope is delivered by tool instead of by output format. */
const SUBMIT_BUNDLE_TOOL = 'submit_bundle';
/** File extensions the skill's reference, catalog and tag files carry. */
const SKILL_FILE_EXTENSIONS = Object.freeze(['.md', '.json', '.tsv']);
const QUOTES = new Set(['"', "'", '`', ';', ',', '(', ')']);

const NUMERIC_USAGE = Object.freeze(['input_tokens', 'output_tokens', 'cache_read_input_tokens', 'cache_creation_input_tokens']);

const emptyUsage = () => ({ input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, server_tool_use: {} });
const count = (value) => (Number.isFinite(value) ? value : 0);

/**
 * Sum one response's `usage` into a running total (a new object): input, output, cache read, cache write and every
 * `server_tool_use` counter.
 * @param {object|null} total the running total (null starts one)
 * @param {object} [usage] a response's `usage`
 * @returns {object}
 */
function addUsage(total, usage) {
  const out = total ? { ...total, server_tool_use: { ...total.server_tool_use } } : emptyUsage();
  for (const key of NUMERIC_USAGE) out[key] = count(out[key]) + count(usage?.[key]);
  for (const [name, n] of Object.entries(usage?.server_tool_use ?? {})) out.server_tool_use[name] = count(out.server_tool_use[name]) + count(n);
  return out;
}

/**
 * Estimated US$ for a usage at a model's price list; null for a model with no price. Haiku 5.5 is priced higher when a
 * request's prompt (input plus cache reads and writes) is over `HAIKU_LONG_PROMPT_TOKENS`: the tier is judged on the usage
 * passed, so a total summed over many requests is an approximation for Haiku. An estimate, never a bill.
 * @param {string} model
 * @param {object} usage
 * @returns {number|null}
 */
export function estimateCost(model, usage) {
  const prices = ANTHROPIC_PRICES_PER_MTOK[model];
  if (!prices) return null;
  const promptTokens = count(usage?.input_tokens) + count(usage?.cache_read_input_tokens) + count(usage?.cache_creation_input_tokens);
  const rate = prices.longPrompt && promptTokens > HAIKU_LONG_PROMPT_TOKENS ? prices.longPrompt : prices;
  return (count(usage?.input_tokens) * rate.input + count(usage?.output_tokens) * rate.output
    + count(usage?.cache_creation_input_tokens) * rate.cacheWrite + count(usage?.cache_read_input_tokens) * rate.cacheRead) / 1e6;
}

const textOf = (message) => (message.content ?? []).filter((b) => b?.type === 'text').map((b) => b.text ?? '').join('');

/** The skill files a server tool block names: the words of its command, or its path, that end in a skill file extension. */
function filesNamed(block) {
  if (block?.type !== 'server_tool_use') return [];
  const input = block.input ?? {};
  const words = [input.path, ...String(input.command ?? '').split(' ')];
  return words.map((word) => {
    let w = String(word ?? '');
    while (w && QUOTES.has(w[0])) w = w.slice(1);
    while (w && QUOTES.has(w[w.length - 1])) w = w.slice(0, -1);
    return w;
  }).filter((w) => SKILL_FILE_EXTENSIONS.some((ext) => w.endsWith(ext)));
}

/** The result of a run that ended without a bundle. */
const failed = (kind, message, state, extra = {}) => ({ ok: false, error: { kind, message, ...extra }, usage: state.usage, turns: state.turns });

/**
 * Run the Prize Writer once.
 * @param {object} input
 * @param {string} input.words the GM's request
 * @param {string} input.model
 * @param {string} input.effort
 * @param {{ skillId: string, versionId: string }} input.skill the world's uploaded skill
 * @param {(request: object) => Promise<{ ok: boolean, message?: object, error?: object }>} input.send the transport (`sendMessages` with the key bound)
 * @param {(call: object) => { text: string, isError: boolean }} [input.answerTool] answers one client tool call
 * @param {(event: object) => void} [input.onProgress] `{ kind: 'turn' | 'read' | 'lookup', ... }`
 * @param {AbortSignal} [input.signal]
 * @param {number} [input.maxTurns]
 * @param {string} [input.envelope] `'format'` or `'tool'` (see the request builder)
 * @returns {Promise<{ ok: true, bundle: object, usage: object, turns: number, containerId: string|null }|{ ok: false, error: { kind: string, message: string, category?: string|null }, usage: object, turns: number }>}
 */
export async function runPrizeWriter({
  words, model, effort, skill, send, answerTool = (call) => answerToolCall(call), onProgress = () => {}, signal,
  maxTurns = PRIZE_WRITER_MAX_TURNS, envelope
} = {}) {
  const messages = [{ role: 'user', content: String(words ?? '') }];
  const state = { usage: emptyUsage(), turns: 0 };
  let containerId = null;
  while (state.turns < maxTurns) {
    if (signal?.aborted) return failed('aborted', 'The request was cancelled.', state);
    state.turns += 1;
    onProgress({ kind: 'turn', turn: state.turns });
    const request = buildPrizeWriterRequest({ model, effort, skill, messages, containerId, envelope });
    const sent = await send(request);
    if (!sent?.ok) return { ok: false, error: sent?.error ?? { kind: 'network', message: 'The request could not be sent.' }, usage: state.usage, turns: state.turns };
    const message = sent.message ?? {};
    state.usage = addUsage(state.usage, message.usage);
    containerId = message.container?.id ?? containerId;
    const content = Array.isArray(message.content) ? message.content : [];
    for (const block of content) for (const file of filesNamed(block)) onProgress({ kind: 'read', file });
    const submitted = content.find((b) => b?.type === 'tool_use' && b.name === SUBMIT_BUNDLE_TOOL);
    switch (message.stop_reason) {
      case 'end_turn':
      case 'tool_use':
      case 'pause_turn':
        if (submitted) return finish(parseBundle(submitted.input), state, containerId);
        break;
      case 'max_tokens':
        return failed('max-tokens', 'The reply was cut off at the output limit.', state);
      case 'refusal':
        return failed('refusal', 'The model declined the request.', state, { category: message.stop_details?.category ?? null });
      default:
        return failed('unexpected', `The model stopped with "${message.stop_reason}".`, state);
    }
    if (message.stop_reason === 'end_turn') return finish(parseBundle(textOf(message)), state, containerId);
    messages.push({ role: 'assistant', content: message.content });
    if (message.stop_reason === 'tool_use') {
      const results = content.filter((b) => b?.type === 'tool_use').map((call) => {
        onProgress({ kind: 'lookup', name: call.name, input: call.input });
        const answer = answerTool(call);
        return { type: 'tool_result', tool_use_id: call.id, content: String(answer.text), ...(answer.isError ? { is_error: true } : {}) };
      });
      if (!results.length) return failed('unexpected', 'The model asked for a tool but named none.', state);
      messages.push({ role: 'user', content: results });
    }
  }
  return failed('turn-cap', `The model did not finish in ${maxTurns} turns.`, state);
}

function finish(parsed, state, containerId) {
  if (!parsed.ok) return failed('bundle', `The reply was not a usable bundle: ${parsed.reason}`, state);
  return { ok: true, bundle: parsed.bundle, usage: state.usage, turns: state.turns, containerId };
}
