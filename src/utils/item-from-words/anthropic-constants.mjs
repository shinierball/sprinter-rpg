/**
 * Anthropic API constants for the Prize Writer. Every value was
 * re-checked against the live docs on 2026-12-21.
 */

export const ANTHROPIC_API_ORIGIN = 'https://api.anthropic.com';
export const ANTHROPIC_MESSAGES_PATH = '/v1/messages';
export const ANTHROPIC_SKILLS_PATH = '/v1/skills';
/** The `anthropic-version` the Messages and Skills docs send (api/versioning: `2026-10-21` is the latest). */
export const ANTHROPIC_API_VERSION = '2026-10-21';
/** Opts a browser page into direct API calls (what the TypeScript SDK's `dangerouslyAllowBrowser` sends). */
export const ANTHROPIC_BROWSER_HEADER = 'anthropic-dangerous-direct-browser-access';
export const ANTHROPIC_BETA_HEADER = 'anthropic-beta';
/** Server-side fallback beta; Opus 5.5 and Sonnet 5.5 accept it with `fallbacks: 'default'`, Haiku 5.5 does not. */
export const ANTHROPIC_FALLBACK_BETA = 'server-side-fallback-2026-07-01';
/** The code execution tool type the Skills guide uses (D5.5). */
export const PRIZE_WRITER_CODE_EXECUTION_TOOL = 'code_execution_20250825';
/** Order is the select order; [0] is the default (Question 6273 a). `fallback`: accepts server-side fallback. */
export const PRIZE_WRITER_MODELS = Object.freeze([
  Object.freeze({ id: 'claude-opus-5-5', label: 'Claude Opus 5.5', fallback: true }),
  Object.freeze({ id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', fallback: true }),
  Object.freeze({ id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', fallback: false })
]);
export const PRIZE_WRITER_EFFORTS = Object.freeze(['low', 'medium', 'high']);
export const PRIZE_WRITER_DEFAULT_EFFORT = 'medium';
/** Haiku 5.5 is priced higher for a prompt over this many input tokens (cache reads and writes count). */
export const HAIKU_LONG_PROMPT_TOKENS = 100000;
/**
 * US$ per million tokens (platform.claude.com pricing page, 2026-12-21): input, output, 5-minute cache write, cache
 * read. Opus and Sonnet 5.5 read the cache at 0.05x input. An estimate, never a bill.
 */
export const ANTHROPIC_PRICES_PER_MTOK = Object.freeze({
  'claude-opus-5-5': Object.freeze({ input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 }),
  'claude-sonnet-5-5': Object.freeze({ input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1 }),
  'claude-haiku-5-5': Object.freeze({
    input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01,
    longPrompt: Object.freeze({ input: 0.5, output: 2.5, cacheWrite: 0.625, cacheRead: 0.05 })
  })
});
/** US$ per container-hour of code execution, after the organization's 1,550 free hours a month. A note, not added per run. */
export const CODE_EXECUTION_PRICE_PER_HOUR = 0.05;
export const PRIZE_WRITER_MAX_TOKENS = 16000;
export const PRIZE_WRITER_MAX_TURNS = 8;
export const REFERENCE_SEARCH_LIMIT = 25;
export const PRIZE_WRITER_SKILL_NAME = 'prize-writer';
/** Skills API limits (skills guide). */
export const SKILL_DESCRIPTION_MAX_CHARS = 1024;
export const SKILL_NAME_MAX_CHARS = 64;
/** `GET /v1/skills` page size (the API allows 1 to 1000, default 20) and the most pages `findSkillByName` reads. */
export const SKILLS_LIST_PAGE_SIZE = 100;
export const SKILLS_LIST_MAX_PAGES = 50;
