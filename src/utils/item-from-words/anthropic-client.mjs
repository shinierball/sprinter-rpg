/**
 * Anthropic transport for the Prize Writer: the Messages call and
 * the Skills API calls, from a browser page. Every function is pure apart from the injected `fetch`, never throws, and
 * never logs: the API key is used for one header and is scrubbed from every message it returns.
 */
import {
  ANTHROPIC_API_ORIGIN, ANTHROPIC_MESSAGES_PATH, ANTHROPIC_SKILLS_PATH, ANTHROPIC_API_VERSION, ANTHROPIC_BROWSER_HEADER,
  ANTHROPIC_BETA_HEADER, ANTHROPIC_FALLBACK_BETA, PRIZE_WRITER_MODELS, SKILLS_LIST_PAGE_SIZE, SKILLS_LIST_MAX_PAGES
} from './anthropic-constants.mjs';

/** HTTP status -> error kind. 529 is Anthropic's "overloaded". */
const STATUS_KINDS = Object.freeze({ 400: 'bad-request', 401: 'auth', 403: 'auth', 404: 'not-found', 413: 'bad-request', 422: 'bad-request', 429: 'rate', 529: 'overloaded' });
const REDACTED = '[key]';
/** A key shorter than this is not worth scrubbing (and would mangle ordinary words). */
const MIN_SCRUBBED_KEY_LENGTH = 8;

function scrub(text, apiKey) {
  const s = String(text ?? '');
  return apiKey && String(apiKey).length >= MIN_SCRUBBED_KEY_LENGTH ? s.split(String(apiKey)).join(REDACTED) : s;
}

function baseHeaders(apiKey) {
  return {
    'x-api-key': apiKey,
    'anthropic-version': ANTHROPIC_API_VERSION,
    [ANTHROPIC_BROWSER_HEADER]: 'true'
  };
}

function failure(kind, message, extra = {}) {
  return { ok: false, error: { kind, message, ...extra } };
}

/** A thrown fetch error -> a failure. A TypeError with no response is what a browser throws for CORS and for the network alike. */
function thrownFailure(error, { skills, apiKey }) {
  if (error?.name === 'AbortError') return failure('aborted', 'The request was cancelled.');
  if (error instanceof TypeError && skills) return failure('cors', 'The browser blocked the Skills API call.');
  return failure('network', scrub(error?.message || 'The request could not be sent.', apiKey));
}

async function readJson(response) {
  try { return await response.json(); } catch { return undefined; }
}

async function failedResponse(response, apiKey) {
  const body = await readJson(response);
  const status = response.status;
  const kind = STATUS_KINDS[status] ?? (status >= 500 ? 'server' : 'bad-request');
  const message = scrub(body?.error?.message || response.statusText || `HTTP ${status}`, apiKey);
  const retryAfter = Number.parseFloat(response.headers.get('retry-after'));
  return failure(kind, message, { status, ...(Number.isFinite(retryAfter) ? { retryAfter } : {}) });
}

/** One call: fetch, map a throw or a non-2xx to a failure, else `{ ok: true, data }`. */
async function call(url, init, { apiKey, fetch, signal, skills }) {
  let response;
  try {
    response = await fetch(url, { ...init, ...(signal ? { signal } : {}) });
  } catch (error) {
    return thrownFailure(error, { skills, apiKey });
  }
  if (!response.ok) return failedResponse(response, apiKey);
  const data = await readJson(response);
  if (data === undefined || data === null) return failure('server', 'The API answered with something that is not JSON.', { status: response.status });
  return { ok: true, data };
}

/** POST /v1/messages. Opus and Sonnet get the server-side fallback beta and `fallbacks: 'default'`; Haiku and an unknown model do not. */
export async function sendMessages(request, { apiKey, fetch = globalThis.fetch, signal } = {}) {
  const fallback = PRIZE_WRITER_MODELS.find((m) => m.id === request?.model)?.fallback === true;
  const headers = { ...baseHeaders(apiKey), 'content-type': 'application/json', ...(fallback ? { [ANTHROPIC_BETA_HEADER]: ANTHROPIC_FALLBACK_BETA } : {}) };
  const body = JSON.stringify(fallback ? { ...request, fallbacks: 'default' } : request);
  const r = await call(`${ANTHROPIC_API_ORIGIN}${ANTHROPIC_MESSAGES_PATH}`, { method: 'POST', headers, body }, { apiKey, fetch, signal });
  return r.ok ? { ok: true, message: r.data } : r;
}

/** A FormData with one `files[]` part per `{ path, text }` (the skill builder's file shape), filename `${folder}/${path}` (the Skills upload shape). */
export function skillFormData(files, folder) {
  const form = new FormData();
  for (const { path, text } of files) form.append('files[]', new Blob([text], { type: 'text/plain' }), `${folder}/${path}`);
  return form;
}

/** POST /v1/skills -> `{ ok, skill: { id, latestVersionId } }`. */
export async function createSkill({ files, folder, displayName }, { apiKey, fetch = globalThis.fetch, signal } = {}) {
  const body = skillFormData(files, folder);
  if (displayName) body.append('display_name', displayName);
  const r = await call(`${ANTHROPIC_API_ORIGIN}${ANTHROPIC_SKILLS_PATH}`, { method: 'POST', headers: baseHeaders(apiKey), body }, { apiKey, fetch, signal, skills: true });
  return r.ok ? { ok: true, skill: { id: r.data.id, latestVersionId: r.data.latest_version_id } } : r;
}

/** POST /v1/skills/{id}/versions (a complete snapshot) -> `{ ok, version: { id } }`. */
export async function createSkillVersion(skillId, { files, folder }, { apiKey, fetch = globalThis.fetch, signal } = {}) {
  const body = skillFormData(files, folder);
  const url = `${ANTHROPIC_API_ORIGIN}${ANTHROPIC_SKILLS_PATH}/${encodeURIComponent(skillId)}/versions`;
  const r = await call(url, { method: 'POST', headers: baseHeaders(apiKey), body }, { apiKey, fetch, signal, skills: true });
  return r.ok ? { ok: true, version: { id: r.data.id } } : r;
}

/** GET /v1/skills?source=custom, following `next_page`; matches `display_name` -> `{ ok, skill: { id, latestVersionId } | null }`. */
export async function findSkillByName(name, { apiKey, fetch = globalThis.fetch, signal } = {}) {
  let page = null;
  for (let i = 0; i < SKILLS_LIST_MAX_PAGES; i += 1) {
    const query = new URLSearchParams({ source: 'custom', limit: String(SKILLS_LIST_PAGE_SIZE) });
    if (page) query.set('page', page);
    const r = await call(`${ANTHROPIC_API_ORIGIN}${ANTHROPIC_SKILLS_PATH}?${query}`, { method: 'GET', headers: baseHeaders(apiKey) }, { apiKey, fetch, signal, skills: true });
    if (!r.ok) return r;
    const hit = (r.data.data ?? []).find((s) => s.display_name === name);
    if (hit) return { ok: true, skill: { id: hit.id, latestVersionId: hit.latest_version_id } };
    page = r.data.next_page;
    if (!page) break;
  }
  return { ok: true, skill: null };
}
