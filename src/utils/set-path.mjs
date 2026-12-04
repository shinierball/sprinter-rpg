/** Keys that are never walked or written. */
const UNSAFE_KEYS = Object.freeze(['__proto__', 'constructor', 'prototype']);

/**
 * Pure dotted-path reader, the read side of `setPath`: the value at `path`, or undefined when a step is missing. A key of
 * `__proto__`, `constructor` or `prototype` reads nothing.
 * @param {*} obj
 * @param {string} path e.g. `system.onHit.crit.debuffs`
 * @returns {*}
 */
export function getPath(obj, path) {
  const keys = String(path).split('.');
  if (keys.some((key) => UNSAFE_KEYS.includes(key))) return undefined;
  let cur = obj;
  for (const key of keys) {
    if (cur === null || cur === undefined) return undefined;
    cur = cur[key];
  }
  return cur;
}

/**
 * Pure dotted-path setter for plain objects (builds have no `foundry.utils`). Creates missing objects on the way,
 * mutates and returns `obj`. A key of `__proto__`, `constructor` or `prototype` is refused.
 * @param {object} obj
 * @param {string} path e.g. `system.abilities.str.unenhanced`
 * @param {*} value
 * @returns {object} the same `obj`
 */
export function setPath(obj, path, value) {
  const keys = String(path).split('.');
  if (keys.some((key) => UNSAFE_KEYS.includes(key))) return obj;
  let cur = obj;
  for (const key of keys.slice(0, -1)) {
    if (cur[key] === null || typeof cur[key] !== 'object') cur[key] = {};
    cur = cur[key];
  }
  cur[keys.at(-1)] = value;
  return obj;
}
