/**
 * The pure walks a rename migration is made of: rename every string of a stored value that is exactly an old id (or an old
 * id behind a role prefix), and rewrite the `kind` rows of a requirements list. No Foundry, no I/O. Each returns the value
 * itself when nothing in it changes, so a caller can tell.
 */

const ROLE_PREFIXES = ['self.', 'subject.', 'attacker.'];

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * A renamer for `renameDeep`: the new spelling of `text` when it is `[<role>.]<prefix><old>` and `old` is a key of `map`
 * (the role prefix and the prefix kept), else null. Nothing longer than an old id matches.
 * @param {Object<string, string>} map old id (without `prefix`) to new id
 * @param {string} [prefix] a namespace both spellings share (`id.achievement.`)
 * @returns {(text: string) => string|null}
 */
export function roleRenamer(map, prefix = '') {
  return (text) => {
    const role = ROLE_PREFIXES.find((candidate) => text.startsWith(candidate)) ?? '';
    const bare = role ? text.slice(role.length) : text;
    if (!bare.startsWith(prefix)) return null;
    const old = bare.slice(prefix.length);
    return Object.hasOwn(map, old) ? role + prefix + map[old] : null;
  };
}

/**
 * Rename every string inside a stored value that `renameString` answers for. A list that holds both a twin and its survivor
 * keeps the survivor's place and drops the twin; an object keyed by an old id moves the key, the new key winning when both
 * exist.
 * @param {*} value
 * @param {(text: string) => string|null} renameString the new text, or null when the string is not one to rename
 * @returns {*}
 */
export function renameDeep(value, renameString) {
  if (typeof value === 'string') return renameString(value) ?? value;
  if (Array.isArray(value)) {
    const items = value.map((item) => renameDeep(item, renameString));
    const renamed = items.map((item, at) => item !== value[at]);
    if (!renamed.some(Boolean)) return value;
    // A renamed string that now repeats one the list already holds is the twin of a survivor: drop it, keep the survivor.
    return items.filter((item, at) => !(renamed[at] && typeof item === 'string'
      && items.some((other, otherAt) => otherAt !== at && other === item && (!renamed[otherAt] || otherAt < at))));
  }
  if (isRecord(value)) {
    let changed = false;
    const out = {};
    for (const [key, inner] of Object.entries(value)) {
      const newKey = renameString(key) ?? key;
      const newValue = renameDeep(inner, renameString);
      if (newKey !== key || newValue !== inner) changed = true;
      // The new key wins when the object holds both the old key and the new one.
      if (newKey !== key && Object.hasOwn(value, newKey)) continue;
      out[newKey] = newValue;
    }
    return changed ? out : value;
  }
  return value;
}

/**
 * Visit every requirement row inside a stored value: each plain object with a string `kind` in an array that is the value
 * of a key named `requirements` or `requires`, wherever that key is. `fn` returns the row (the same object when it changes
 * nothing) and may not return a row of another shape than a plain object.
 * @param {*} value
 * @param {(row: object) => object} fn
 * @returns {*}
 */
export function mapRequirementRows(value, fn) {
  if (Array.isArray(value)) {
    const items = value.map((item) => mapRequirementRows(item, fn));
    return items.some((item, at) => item !== value[at]) ? items : value;
  }
  if (!isRecord(value)) return value;
  let changed = false;
  const out = {};
  for (const [key, inner] of Object.entries(value)) {
    let next = inner;
    if ((key === 'requirements' || key === 'requires') && Array.isArray(inner)) {
      next = inner.map((row) => (isRecord(row) && typeof row.kind === 'string' ? fn(row) : row));
      if (!next.some((row, at) => row !== inner[at])) next = inner;
    }
    next = mapRequirementRows(next, fn);
    if (next !== inner) changed = true;
    out[key] = next;
  }
  return changed ? out : value;
}
