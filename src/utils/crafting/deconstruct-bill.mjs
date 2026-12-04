/**
 * What taking an item apart can give back (core p. 198 Salvage, p. 222 Table 43), as pure helpers. The bill is the
 * materials the item was made of: its blueprint's lines (and its Misc. Junk) when the item remembers one, else Misc. Junk by
 * a size picked at the table. `deconstructYield` is the Salvage check's share of it, through the one rounding rule
 * `applySalvageCheck` already has.
 */
import { sizeJunk } from './crafting-engine.mjs';
import { applySalvageCheck } from './salvage-check.mjs';

const whole = (v) => Math.max(0, Math.floor(Number(v)) || 0);
const JUNK_LABEL = 'Misc. Junk';

/** `units` of a per-batch quantity, in whole units (a batch of `per` makes `quantity`). */
const scaled = (quantity, units, per) => Math.floor((whole(quantity) * units) / per + 1e-9);

function line({ label = '', identifier = '', query = null, needed, salvageable = true, junk = false }) {
  return { label, identifier, query, needed, kept: 0, consumed: needed, salvageable, ...(junk ? { junk: true } : {}) };
}

const materialLines = (materials, units, per) => (Array.isArray(materials) ? materials : []).map((m) => line({
  label: String(m?.label ?? ''), identifier: String(m?.identifier ?? ''), query: m?.query ?? null,
  needed: scaled(m?.quantity, units, per), salvageable: m?.salvageable !== false
}));

/**
 * The lines of a deconstructed item.
 * @param {{ blueprint?: object|null, units?: number, sizeId?: string }} [params] `blueprint` is a `system.blueprint` block
 *   (null: the item remembers none), `units` how many units are taken apart, `sizeId` the Table 43 size used without a blueprint
 * @returns {{ source: 'blueprint'|'enchantment'|'size', lines: Array<{ label: string, identifier: string, query: object|null, needed: number, kept: number, consumed: number, salvageable: boolean, junk?: true }> }}
 */
export function deconstructBill({ blueprint = null, units = 1, sizeId = '' } = {}) {
  const count = Math.max(1, whole(units));
  if (!blueprint || typeof blueprint !== 'object') {
    return { source: 'size', lines: sizeId ? [line({ label: JUNK_LABEL, needed: sizeJunk(sizeId) * count, junk: true })] : [] };
  }
  const enchantments = (Array.isArray(blueprint.enchantments) ? blueprint.enchantments : []);
  if (blueprint.mode === 'enchant') {
    // What the last enchanting put in: an enchantment makes no units, so one item is one lot.
    return { source: 'enchantment', lines: enchantments.flatMap((e) => materialLines(e?.materials, count, 1)) };
  }
  const per = Math.max(1, whole(blueprint.quantity));
  const baseJunk = (blueprint.size ? sizeJunk(blueprint.size) : 0) + whole(blueprint.junk);
  const lines = [
    ...(baseJunk > 0 ? [line({ label: JUNK_LABEL, needed: scaled(baseJunk, count, per), junk: true })] : []),
    ...materialLines(blueprint.materials, count, per),
    ...enchantments.flatMap((e) => materialLines(e?.materials, count, per))
  ];
  return { source: 'blueprint', lines };
}

/** What a Success at `share` recovers: the salvageable lines that keep at least one unit. */
export function deconstructYield(lines, share) {
  return applySalvageCheck(lines, share).filter((l) => l.salvageable !== false && l.kept > 0);
}
