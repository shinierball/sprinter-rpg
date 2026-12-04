/**
 * The label a roll line, breakdown or stored source name shows for a modifier. `rowSourceLabel` takes a row's own label
 * first, then the name of the document the row came from; `sourceLabel` is the name of a source document alone. Every
 * place that names a modifier's source goes through here, so a later rule about which name a viewer sees changes one file.
 *
 * A debuff the GM hid, and a tag source whose carrier is one, is named by the stand-in everywhere here, for the GM too:
 * these labels are built inside engines that have no viewer, and the same line feeds sheet tooltips and chat cards.
 */
import { isMaskedDebuff, publicDebuffName } from './debuff-mask.mjs';

/** The hidden debuff a source stands for: itself, or the carrier of a synthetic tag source. Null for any other source. */
function hiddenDebuffOf(source) {
  if (isMaskedDebuff(source)) return source;
  return typeof source?.tag === 'string' && isMaskedDebuff(source.carrier) ? source.carrier : null;
}

/**
 * The label of a row applied from a source document.
 * @param {{ label?: string }|null|undefined} row the row (a modifier row, or a ctx carrying `label`)
 * @param {{ name?: string }|null|undefined} source the document the row is on (an item, an actor or a tag carrier)
 * @returns {string} the row's label, else the source's name, else ''; the stand-in for a hidden debuff
 */
export function rowSourceLabel(row, source) {
  const hidden = hiddenDebuffOf(source);
  if (hidden) return publicDebuffName(hidden);
  return row?.label || source?.name || '';
}

/**
 * The name of a source document.
 * @param {{ name?: string }|null|undefined} source the document
 * @param {string} [fallback=''] used only when there is no name at all (`null` or `undefined`)
 * @returns {string} the stand-in for a hidden debuff
 */
export function sourceLabel(source, fallback = '') {
  const hidden = hiddenDebuffOf(source);
  if (hidden) return publicDebuffName(hidden);
  return source?.name ?? fallback;
}
