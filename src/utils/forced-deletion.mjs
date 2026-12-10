/**
 * The v14 marker that removes a key from an update (replaces the `-=key: null` form, removed in V16). Valid for a key
 * inside an ObjectField / TypedObjectField (a map of entries, a flag); a declared schema field cannot be deleted.
 * @returns {object} a `ForcedDeletion` operator for the value at the key to remove
 */
export function forcedDeletion() {
  return foundry.data.operators.ForcedDeletion.create();
}
