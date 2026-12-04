/**
 * The pure rule for writing a token's disposition from a reaction: the system's own write is marked on the token as
 * `{ set, base }` (`set` what it wrote, `base` what it replaced), so a disposition the GM changed by hand afterwards is
 * left alone, and a restore puts `base` back. Nothing here reads a document.
 */

const isPlain = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/** The mark that no longer holds anything: written when the system hands a token back. */
const clearedMark = () => ({ set: null, base: null });

/**
 * What to write to one token, or null for nothing.
 * @param {{ disposition: number, mark: unknown }} token its disposition now, and the stored `reactionDisposition` mark
 * @param {number|null} want the disposition its reactions call for, or null (several player crawlers, none, or no rung)
 * @param {Record<string, number>} dispositions `CONST.TOKEN_DISPOSITIONS`
 * @returns {{ disposition?: number, mark: { set: number|null, base: number|null } }|null} `disposition` is left out when only the mark changes
 */
export function dispositionUpdate({ disposition, mark }, want, dispositions) {
  const values = Object.values(dispositions ?? {});
  // A mark counts only when its `set` is strictly a disposition value: null (cleared) and any malformed value are no mark
  const marked = isPlain(mark) && values.includes(mark.set);
  if (!marked) {
    if (disposition === dispositions.SECRET) return null;
    if (want === null || want === undefined || want === disposition) return null;
    return { disposition: want, mark: { set: want, base: disposition } };
  }
  if (disposition !== mark.set) return null;
  if (want === null || want === undefined) {
    return values.includes(mark.base)
      ? { disposition: mark.base, mark: clearedMark() }
      : { mark: clearedMark() };
  }
  if (want === mark.set) return null;
  return { disposition: want, mark: { set: want, base: mark.base } };
}
