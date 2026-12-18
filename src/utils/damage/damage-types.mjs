/**
 * Damage-type rarity (Table 10). The map is `CONFIG.COG.damageTypeRarity`, so modules can add a type with a rarity.
 */
import { langText } from '../lang-text.mjs';

/**
 * @param {string} rarity 'common' | 'uncommon'
 * @returns {string[]} the configured damage types of that rarity, in table order
 */
export function damageTypesOfRarity(rarity) {
  const table = globalThis.CONFIG?.COG?.damageTypeRarity ?? {};
  return Object.keys(table).filter(name => table[name] === rarity);
}

const TEXT = Object.freeze({
  'COG.DamageTypes.OneOf': 'one of {list}',
  'COG.DamageTypes.ListEnd': '{head} or {last}'
});
const text = langText(TEXT);

/**
 * How an attack with several damage types reads: "one of Acid, Electric, Fire or Ice" (one type: "one of Acid").
 * @param {string[]} types
 * @returns {string}
 */
export function damageTypeChoiceText(types) {
  const names = (Array.isArray(types) ? types : []).map(String).filter(Boolean);
  const list = names.length > 1 ? text('COG.DamageTypes.ListEnd', { head: names.slice(0, -1).join(', '), last: names.at(-1) }) : (names[0] ?? '');
  return names.length ? text('COG.DamageTypes.OneOf', { list }) : '';
}

/** Between the types of damage that has several at once ("Force & Fire"). */
export const MIXED_TYPE_SEPARATOR = ' & ';

/**
 * The damage types a stored damage type names: one, or each of a mixed one ("Force & Fire").
 * @param {string} type
 * @returns {string[]} at least one entry
 */
export function mixedDamageTypes(type) {
  const names = String(type ?? '').split(MIXED_TYPE_SEPARATOR.trim()).map(n => n.trim()).filter(Boolean);
  return names.length > 1 ? [...new Set(names)] : [String(type ?? '')];
}

/**
 * Splits damage of several types evenly between them (core p. 95), so Resistance, Vulnerability and Immunity meet only
 * their own share. Points that do not divide go to the first types, so the shares always sum to the damage.
 * @param {Record<string, number>} buckets damage per stored type
 * @returns {Record<string, number>} damage per single type
 */
export function splitMixedDamage(buckets) {
  const out = {};
  for (const [type, raw] of Object.entries(buckets ?? {})) {
    const amount = Number(raw) || 0;
    const names = mixedDamageTypes(type);
    const share = Math.floor(amount / names.length);
    let rest = names.length > 1 ? amount - share * names.length : 0;
    for (const name of names) {
      const extra = Math.min(1, rest);
      rest -= extra;
      out[name] = (out[name] || 0) + (names.length > 1 ? share + extra : amount);
    }
  }
  return out;
}
