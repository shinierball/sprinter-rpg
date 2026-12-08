/**
 * The pure halves of the deity effect editor: the buffs and debuffs a god hands out (`signatureEffects`) and per worship
 * tier (`tierEffects`). Each entry is a frozen copy of the buff or debuff, `{ type, name, img, system, tier? }`, the shape
 * a race or class keeps its granted effects in. Each function returns the changed list as `{ signatureEffects? | tierEffects? }`
 * holding new arrays, never touching the deity's data; the caller applies it with `item.update`.
 */
import { WORSHIP_TIERS } from './worship-state.mjs';

/** The effect lists of a deity, as the editor names them. */
const GIFT_LISTS = Object.freeze({ signature: 'signatureEffects', tier: 'tierEffects' });

/** A document's (or a catalog row's) system data as plain data. */
function systemOf(doc) {
  const sys = doc?.system;
  if (typeof sys?.toObject === 'function') return sys.toObject();
  return sys && typeof sys === 'object' ? structuredClone(sys) : {};
}

const clampTier = (tier) => Math.min(WORSHIP_TIERS.zealot, Math.max(WORSHIP_TIERS.acolyte, Math.round(Number(tier) || WORSHIP_TIERS.acolyte)));

const storedList = (system, key) => (Array.isArray(system?.[key]) ? system[key].map((entry) => foundry.utils.deepClone(entry)) : []);

/** The frozen copy of a buff or debuff (or a catalog row of one) a deity keeps. */
export function giftEntry(effectDoc) {
  return { type: effectDoc?.type, name: String(effectDoc?.name ?? ''), img: String(effectDoc?.img ?? ''), system: systemOf(effectDoc) };
}

/**
 * Add `entry` to the signature list (`zone` 'signature': one buff and one debuff, a second of a type replacing the first)
 * or to the worship tier `zone` names. Returns `{}` for a zone that is neither.
 */
export function withGift(system, entry, zone) {
  if (zone === 'signature') {
    const list = storedList(system, GIFT_LISTS.signature);
    const at = list.findIndex((e) => e.type === entry.type);
    if (at >= 0) list[at] = entry; else list.push(entry);
    return { signatureEffects: list };
  }
  const tier = Number(zone);
  if (!Number.isInteger(tier) || tier < WORSHIP_TIERS.acolyte || tier > WORSHIP_TIERS.zealot) return {};
  const list = storedList(system, GIFT_LISTS.tier);
  list.push({ ...entry, tier: clampTier(tier) });
  return { tierEffects: list };
}

/** Remove the entry at `index` from `list` ('signature' or 'tier'). Returns `{}` when there is no such entry. */
export function withoutGift(system, list, index) {
  const key = GIFT_LISTS[list];
  if (!key) return {};
  const entries = storedList(system, key);
  if (!Number.isInteger(index) || index < 0 || index >= entries.length) return {};
  entries.splice(index, 1);
  return { [key]: entries };
}

/** Move the tier entry at `index` to `tier`, held between the lowest and the highest tier. `{}` when nothing changes. */
export function withGiftTier(system, index, tier) {
  const entries = storedList(system, GIFT_LISTS.tier);
  if (!Number.isInteger(index) || index < 0 || index >= entries.length) return {};
  const next = clampTier(tier);
  if (entries[index].tier === next) return {};
  entries[index].tier = next;
  return { tierEffects: entries };
}
