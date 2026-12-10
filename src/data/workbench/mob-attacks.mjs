/**
 * src/data/workbench/mob-attacks.mjs
 * The rows of the attack bench's "Start from one like it" window: the attacks of the compiled mobs the content catalog offers,
 * one row per `attack` item, under their mob. Pure: the window gives the entries and a player's visibility filter.
 */
import { sourceBadge } from '../../utils/content-source.mjs';

/**
 * The attack rows of `entries` (compiled mob documents: the `mobs` catalog as a picker offers it). One row per embedded item of
 * type `attack`; a mob with no name is left out (the redacted canon before an import).
 * @param {object[]} entries
 * @param {{ visible?: (entry: object) => boolean }} [options] a player's filter; default every entry
 * @returns {{ id: string, mobId: string, mobName: string, name: string, img: string, dice: string,
 *   sourceBadge: object|null, data: { type: 'attack', name: string, img: string, system: object } }[]}
 */
export function mobAttackRows(entries, { visible } = {}) {
  const rows = [];
  for (const entry of Array.isArray(entries) ? entries : []) {
    const mobName = String(entry?.name ?? '').trim();
    if (!mobName || (visible && !visible(entry))) continue;
    const mobId = String(entry._id ?? entry.id ?? '');
    const badge = sourceBadge(entry);
    Array.from(entry.items ?? []).forEach((item, index) => {
      if (item?.type !== 'attack') return;
      const name = String(item.name ?? '');
      const img = String(item.img ?? '');
      rows.push({
        id: `${mobId}:${item._id ?? index}`,
        mobId,
        mobName,
        name,
        img,
        dice: String(item.system?.baseDamage?.dice ?? ''),
        sourceBadge: badge,
        data: { type: 'attack', name, img, system: structuredClone(item.system ?? {}) }
      });
    });
  }
  return rows;
}
