/**
 * The options of a "which Skill" select: one Skill named first (the default), then every other non-technique Skill of
 * the catalog by name. Each option carries its identity tag as the value and `selected` for the current value.
 */
import { unifiedCatalog } from '../../content/unified-catalog.mjs';
import { identityTag } from '../../data/tag-vocabulary.mjs';
import { pickOptions } from '../ui/field-options.mjs';

/**
 * @param {string} current the stored identity tag (`id.skill.<identifier>`); the default Skill is selected when it is blank
 * @param {{ first: string, firstLabel?: string }} defaults `first` is the default Skill's identity tag; `firstLabel` its label when the catalog has none
 * @returns {Promise<{ value: string, label: string, selected: boolean }[]>}
 */
export async function skillPickOptions(current, { first, firstLabel = first }) {
  const catalog = await unifiedCatalog('skill', { fields: ['system.identifier', 'system.isTechnique'] }).catch(() => []);
  const entries = catalog
    .filter((s) => s.type === undefined || s.type === 'skill')
    .map((s) => ({ id: identityTag('skill', s.system?.identifier), label: String(s.name ?? ''), technique: s.system?.isTechnique === true }));
  const seen = new Set([first]);
  const rest = entries
    .filter((e) => !e.technique && e.id && e.label && !seen.has(e.id) && seen.add(e.id))
    .sort((a, b) => a.label.localeCompare(b.label));
  const named = entries.find((e) => e.id === first);
  return pickOptions([{ id: first, label: named?.label ?? firstLabel }, ...rest], current || first);
}
