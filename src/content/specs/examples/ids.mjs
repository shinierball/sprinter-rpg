/**
 * src/content/specs/examples/ids.mjs
 * `exampleId(code, kind, n)`: the `_id` of a release-set example document (decision I-a).
 * 16 characters: `dccex` + the set's two-letter code + a kind letter + a two-digit counter + six zeros. The first ten
 * characters are unique per document, which embedded ids need (the pack builds them from the parent id's head). The
 * 3.4 ids carry a digit at position 7, set codes are letters, so the two schemes cannot collide. Ids never depend on
 * the release version.
 */

/** Kind letters: item, actor, table, journal (a neighborhood or a quest), scene, adventure (10.100c), folder inside an Adventure. */
export const EXAMPLE_ID_KINDS = Object.freeze(['i', 'a', 't', 'j', 's', 'v', 'f']);

/**
 * @param {string} code two lowercase letters (a set's `code` in sets.mjs)
 * @param {'i'|'a'|'t'|'j'|'s'|'v'|'f'} kind
 * @param {number} n 1..99
 * @returns {string}
 */
export function exampleId(code, kind, n) {
  if (!/^[a-z]{2}$/.test(String(code))) throw new Error(`exampleId: code must be two lowercase letters, got "${code}"`);
  if (!EXAMPLE_ID_KINDS.includes(kind)) throw new Error(`exampleId: kind must be one of ${EXAMPLE_ID_KINDS.join(', ')}, got "${kind}"`);
  if (!Number.isInteger(n) || n < 1 || n > 99) throw new Error(`exampleId: n must be an integer 1..99, got ${n}`);
  return `dccex${code}${kind}${String(n).padStart(2, '0')}000000`;
}

/** Kind letters of a scene's own placeables: token, region, wall, drawing, note, level, region behavior. */
export const SCENE_CHILD_KINDS = Object.freeze(['t', 'r', 'w', 'd', 'n', 'l', 'b']);

/**
 * `sceneChildId(sceneId, kind, n)`: the explicit `_id` of a placeable inside a scene spec. 16 characters: the scene id's first ten, a kind
 * letter, a three-digit counter and two zeros. A station owns the block `index * 100 .. index * 100 + 99` of each kind, so adding a
 * station never moves another's ids.
 * @param {string} sceneId an `exampleId(code, 's', n)`
 * @param {'t'|'r'|'w'|'d'|'n'|'l'|'b'} kind
 * @param {number} n 0..999
 * @returns {string}
 */
export function sceneChildId(sceneId, kind, n) {
  if (!/^[A-Za-z0-9]{16}$/.test(String(sceneId))) throw new Error(`sceneChildId: sceneId must be 16 letters or digits, got "${sceneId}"`);
  if (!SCENE_CHILD_KINDS.includes(kind)) throw new Error(`sceneChildId: kind must be one of ${SCENE_CHILD_KINDS.join(', ')}, got "${kind}"`);
  if (!Number.isInteger(n) || n < 0 || n > 999) throw new Error(`sceneChildId: n must be an integer 0..999, got ${n}`);
  return `${sceneId.slice(0, 10)}${kind}${String(n).padStart(3, '0')}00`;
}
