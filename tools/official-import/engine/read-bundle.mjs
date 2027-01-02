/**
 * tools/official-import/engine/read-bundle.mjs
 * PLAN 17.2 (design D2). The importer's reader of a bundle. Principle 4: it trusts no type. A pack of an
 * unknown document type, a pack key of the wrong shape, a document with no 16-character `_id` or a non-object is dropped with a
 * problem line; a string over 1 MB is dropped from its document; any `version` other than 1 refuses the whole file (no shim).
 * Pure; reads no Foundry global.
 */
import { firstScalar } from '#system/src/utils/first-scalar.mjs';
import { BUNDLE_FORMAT, BUNDLE_VERSION, PACK_DOCUMENT_TYPES } from './bundle.mjs';

/** A string field longer than this many characters is dropped. */
export const MAX_FIELD_CHARS = 1024 * 1024;
const ID_PATTERN = /^[A-Za-z0-9]{16}$/;
const PACK_KEY_PATTERN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const MAX_DEPTH = 64;
/** A bundle keeps at most this many packs, and a pack at most this many documents; the rest are dropped with a problem line (H5). */
export const MAX_PACKS = 64;
export const MAX_DOCS_PER_PACK = 20000;
/** Keys that would reach a copy's prototype through `out[k] = v` (`JSON.parse` makes `"__proto__"` an own key); never copied (H3). */
const UNSAFE_KEYS = Object.freeze(['__proto__', 'constructor', 'prototype']);

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** A copy of `value` without any string over MAX_FIELD_CHARS (a property is deleted, an array item removed). Counts the drops. */
function clean(value, counter, depth = 0) {
  if (depth > MAX_DEPTH) { counter.n++; return undefined; }
  if (typeof value === 'string') { if (value.length > MAX_FIELD_CHARS) { counter.n++; return undefined; } return value; }
  if (Array.isArray(value)) return value.map((v) => clean(v, counter, depth + 1)).filter((v) => v !== undefined);
  if (isObject(value)) {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (UNSAFE_KEYS.includes(k)) { counter.n++; continue; }
      const c = clean(v, counter, depth + 1);
      if (c !== undefined) out[k] = c;
    }
    return out;
  }
  return value;
}

/**
 * @param {string|object} raw the opened bundle (an object, or its JSON text)
 * @returns {{ bundle: object|null, problems: string[] }} `bundle` is null when the file is refused
 */
export function readBundle(raw) {
  const problems = [];
  let data = raw;
  if (typeof raw === 'string') {
    try { data = JSON.parse(raw); } catch { return { bundle: null, problems: ['not-json: the bundle is not JSON'] }; }
  }
  if (!isObject(data) || data.format !== BUNDLE_FORMAT) return { bundle: null, problems: ['not-a-bundle: the file is not a module-transfer bundle'] };
  if (data.version !== BUNDLE_VERSION) return { bundle: null, problems: [`version: bundle version ${String(data.version)} is not supported (this reader reads ${BUNDLE_VERSION})`] };

  const packs = {};
  const offered = Object.entries(isObject(data.packs) ? data.packs : {});
  if (offered.length > MAX_PACKS) problems.push(`pack-count: the bundle holds ${offered.length} packs; kept the first ${MAX_PACKS}`);
  for (const [key, pack] of offered.slice(0, MAX_PACKS)) {
    if (!PACK_KEY_PATTERN.test(key)) { problems.push(`pack-key: dropped a pack with a malformed key (${key.length} characters)`); continue; }
    const type = firstScalar(pack?.type);
    if (!PACK_DOCUMENT_TYPES.includes(type)) { problems.push(`pack-type: dropped pack ${key}: unknown document type`); continue; }
    const docs = [];
    let dropped = 0;
    let fields = 0;
    const given = Array.isArray(pack.docs) ? pack.docs : [];
    if (given.length > MAX_DOCS_PER_PACK) problems.push(`doc-count: ${key} holds ${given.length} documents; kept the first ${MAX_DOCS_PER_PACK}`);
    for (const doc of given.slice(0, MAX_DOCS_PER_PACK)) {
      if (!isObject(doc) || typeof doc._id !== 'string' || !ID_PATTERN.test(doc._id)) { dropped++; continue; }
      const counter = { n: 0 };
      docs.push(clean(doc, counter));
      fields += counter.n;
    }
    if (dropped) problems.push(`doc-id: dropped ${dropped} document(s) of ${key} with no valid _id`);
    if (fields) problems.push(`field-size: dropped ${fields} oversized, too deep or unsafe-keyed field(s) in ${key}`);
    packs[key] = { type, docs };
  }
  const modules = (Array.isArray(data.modules) ? data.modules : []).filter((m) => isObject(m) && typeof m.id === 'string')
    .map((m) => ({ id: m.id, version: String(firstScalar(m.version)) }));
  return {
    bundle: {
      format: BUNDLE_FORMAT,
      version: BUNDLE_VERSION,
      exportedAt: String(firstScalar(data.exportedAt)),
      foundry: { generation: Number(data.foundry?.generation) || null, build: Number(data.foundry?.build) || null },
      system: { id: String(firstScalar(data.system?.id)), version: String(firstScalar(data.system?.version)) },
      modules,
      packs,
    },
    problems,
  };
}
