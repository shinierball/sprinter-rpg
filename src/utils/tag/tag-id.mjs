/**
 * src/utils/tag/tag-id.mjs
 * The id of a new tag made from a label a person typed: one slugifier for every namespace the Workbench and the sheets define tags in.
 */
import { slugifyIdentifier } from '../identifier.mjs';

/**
 * The id of a new tag from its label: the namespace, a dot, and the label as lower-case words joined by `_`.
 * @param {string} namespace `situation`, `weapon`
 * @param {string} label what the author typed
 * @returns {string} '' when the label has no letters or digits
 */
export function tagIdFromLabel(namespace, label) {
  const slug = slugifyIdentifier(label).replaceAll('-', '_');
  return slug ? `${namespace}.${slug}` : '';
}
