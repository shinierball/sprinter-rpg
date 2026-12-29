/**
 * src/sourcery/default-picture.mjs
 * Whether a picture path is only a default: empty or not a string, a Foundry
 * core path (`icons/…`) or a file of this system. A re-import replaces a default with the old document's real picture and
 * never the other way round.
 */
import { SYSTEM_ID } from '../constants.mjs';

/** @param {unknown} src a picture path
 *  @returns {boolean} */
export function isDefaultPicture(src) {
  return typeof src !== 'string' || !src || src.startsWith('icons/') || src.startsWith(`systems/${SYSTEM_ID}/`);
}
