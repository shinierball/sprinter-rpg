/**
 * Stored-data migration: a Salvage Skill imported before release 8.5.0 carries no `salvageCheck` rows, so Deconstruct
 * found no Salvage Skill to roll. This copies the rows the bundled Salvage spec carries onto every Skill whose
 * `system.identifier` is `salvage` and that has no `salvageCheck` row at all (a Skill with any such row is the GM's or the
 * import's and is left alone). Only the rows' mechanics and their system label are copied (kind, value, multiplier, minRank, scope, condition, label);
 * no text. The Skill's other rows stay and the new ones are appended. Registered at import (`deconstruct.mjs`).
 */
import { registerMigration } from '../../utils/migrations/registry.mjs';
import { getPackSpecs } from '../../content/specs/index.mjs';

/** The catalog id of the bundled Salvage Skill spec. */
const SALVAGE_SPEC_ID = 'dccskl0000000104';
const SALVAGE_KIND = 'salvageCheck';
const MECHANICS_FIELDS = ['kind', 'value', 'multiplier', 'minRank', 'scope', 'condition', 'label'];

/** The spec's `salvageCheck` rows, mechanics fields only (fresh copies each call). */
function specRows() {
  const spec = (getPackSpecs('skills')?.specs ?? []).find((entry) => entry?._id === SALVAGE_SPEC_ID);
  const rows = Array.isArray(spec?.system?.craftModifiers) ? spec.system.craftModifiers : [];
  return rows.filter((row) => row?.kind === SALVAGE_KIND).map((row) => {
    const copy = {};
    for (const field of MECHANICS_FIELDS) if (Object.hasOwn(row, field)) copy[field] = structuredClone(row[field]);
    return copy;
  });
}

registerMigration({
  id: 'salvage-check-rows',
  release: '8.6.0',
  covers: [],
  documents: {
    Item(source) {
      const system = source?.system;
      if (source?.type !== 'skill' || system?.identifier !== 'salvage') return source;
      const present = system.craftModifiers;
      if (present !== undefined && !Array.isArray(present)) return source;
      const rows = Array.isArray(present) ? present : [];
      if (rows.some((row) => row?.kind === SALVAGE_KIND)) return source;
      const add = specRows();
      if (!add.length) return source;
      system.craftModifiers = [...rows, ...add];
      return source;
    }
  }
});
