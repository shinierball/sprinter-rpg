/**
 * Immunity and a hit's on-hit debuffs (core p. 93): a target immune to the damage of a hit is not afflicted by the debuffs
 * that come from that damage. Pure: reads the damage pipeline's per-type verdict, never a document.
 */
import { damageTypeToElement } from '../../data/tag-vocabulary.mjs';

/** A damage type name as the key two spellings of it share ("Fire", "fire", `damage.fire`). */
const keyOf = (type) => damageTypeToElement(type) ?? String(type ?? '').trim().toLowerCase();

/**
 * What the target's Immunity did to this hit's damage types.
 * @param {object} hit the damage pipeline's result (or any object with these two fields)
 * @param {Record<string, { isImmune?: boolean }>} [hit.typeBreakdown] per damage type, as the pipeline spent it
 * @param {Record<string, number>} [hit.typedDamage] the hit's raw amount per damage type
 * @returns {{ carried: string[], immune: string[], all: boolean, names: Record<string, string> }} `carried` the damage types
 *   the hit carries (those above 0; every type when none is), `immune` the carried ones the target is immune to, `all` true
 *   when it is immune to every carried type, `names` each key's type as the hit spelt it
 */
export function riderImmunity({ typeBreakdown, typedDamage } = {}) {
  const amounts = Object.entries(typedDamage ?? {});
  const above = amounts.filter(([, amount]) => Number(amount) > 0);
  const names = {};
  const carried = [];
  for (const [type] of (above.length ? above : amounts)) {
    const key = keyOf(type);
    if (!carried.includes(key)) { carried.push(key); names[key] = String(type); }
  }
  const immuneKeys = new Set(Object.entries(typeBreakdown ?? {}).filter(([, info]) => info?.isImmune === true).map(([type]) => keyOf(type)));
  const immune = carried.filter((key) => immuneKeys.has(key));
  return { carried, immune, all: carried.length > 0 && immune.length === carried.length, names };
}

/**
 * Drop the riders an Immunity stops: every rider when the target is immune to every damage type the hit carries, and a
 * rider whose own damage type (Burned is Fire) is one of those the hit carries and the target is immune to.
 * @param {Array<string|{ ref: string }>} entries rider refs, or entries carrying one (`evadeFail`, `slotLoss`, `lethal`, landing shapes)
 * @param {ReturnType<typeof riderImmunity>} immunity
 * @param {(ref: string) => string} typeOf the rider debuff's own damage type ('' for none)
 * @returns {{ kept: Array<string|{ ref: string }>, skipped: Array<{ ref: string, type: string }> }} `type` names the damage
 *   type that stopped it ('' when the hit carries several types and the target is immune to all of them)
 */
export function filterImmuneRiders(entries, immunity, typeOf) {
  const kept = [];
  const skipped = [];
  for (const entry of entries ?? []) {
    const ref = typeof entry === 'string' ? entry : entry?.ref;
    const own = keyOf(typeOf?.(ref) ?? '');
    const byOwnType = own !== '' && immunity.immune.includes(own);
    if (immunity.all || byOwnType) {
      const key = byOwnType ? own : immunity.carried.length === 1 ? immunity.carried[0] : '';
      skipped.push({ ref, type: key ? immunity.names[key] ?? key : '' });
    } else {
      kept.push(entry);
    }
  }
  return { kept, skipped };
}
