/**
 * The deity sheet's effect editor: the buffs and debuffs a god hands out (`signatureEffects`) and per worship tier
 * (`tierEffects`). Each entry is a frozen copy of the buff or debuff, `{ type, name, img, system, tier? }`, the shape a race
 * or class keeps its granted effects in. Handlers run with `this` = the item sheet.
 */
import { grantedEffectErrors } from '../../models/items/grant-validation.mjs';
import { getAvailableBuffs, getAvailableDebuffs } from './catalogs.mjs';
import { EFFECT_ITEM_TYPES } from '../../utils/document-types.mjs';
import { giftEntry, withGift, withoutGift, withGiftTier } from '../../utils/deity/gift-entries.mjs';

const EFFECT_TYPES = EFFECT_ITEM_TYPES;

const notify = (level, key, fallback, data) => {
  const i18n = globalThis.game?.i18n;
  const text = i18n?.has?.(key) ? i18n.format(key, data) : fallback;
  globalThis.ui?.notifications?.[level]?.(text);
};

/** Apply a gift-entries change to the deity; false when it is empty. */
async function applyGiftChange(item, change) {
  if (!Object.keys(change).length) return false;
  await item.update(Object.fromEntries(Object.entries(change).map(([key, list]) => [`system.${key}`, list])));
  return true;
}

/**
 * Add a buff or debuff to a deity's signature effects or to one worship tier. An entry that is not a buff or a debuff,
 * or that has no name or identifier, is refused with a notification.
 */
async function addDeityEffect(item, effectDoc, zone) {
  const entry = giftEntry(effectDoc);
  const change = withGift(item.system, entry, zone);
  if (!Object.keys(change).length) return false;
  const errors = grantedEffectErrors(entry);
  if (errors.length) {
    notify('warn', 'COG.Deity.Sheet.EffectRefused', `Not added: ${errors.join('; ')}`, { reason: errors.join('; ') });
    return false;
  }
  return applyGiftChange(item, change);
}

/**
 * A buff or debuff dropped on a zone (`data-deity-drop`: `signature`, or a tier number). Anything else, or a drop
 * outside a zone, adds nothing.
 */
export async function dropDeityEffect(item, effectDoc, zone) {
  if (!EFFECT_TYPES.includes(effectDoc?.type)) return false;
  return addDeityEffect(item, effectDoc, zone);
}

/** The catalog row a select names (`<type>:<id>`) among the sheet's buffs and debuffs. */
async function chosenEffect(value) {
  const [type, ...rest] = String(value ?? '').split(':');
  const id = rest.join(':');
  const rows = type === 'buff' ? await getAvailableBuffs() : type === 'debuff' ? await getAvailableDebuffs() : [];
  return rows.find((row) => row.id === id) ?? null;
}

export const DEITY_EFFECT_ACTIONS = {
  /** Change action on an unnamed select (`data-zone`: `signature` or a tier number; option values are `<type>:<id>`). */
  async addDeityEffect(event, target) {
    if (!this.isEditable) return;
    const effect = await chosenEffect(target?.value);
    if (effect) await dropDeityEffect(this.item, effect, target.dataset.zone);
    if (target) target.value = '';
  },
  async removeDeityEffect(event, target) {
    if (!this.isEditable) return;
    await applyGiftChange(this.item, withoutGift(this.item.system, target.dataset.list, Number(target.dataset.index)));
  },
  async deityEffectTierUp(event, target) {
    if (!this.isEditable) return;
    const index = Number(target.dataset.index);
    await applyGiftChange(this.item, withGiftTier(this.item.system, index, Number(this.item.system?.tierEffects?.[index]?.tier) + 1));
  },
  async deityEffectTierDown(event, target) {
    if (!this.isEditable) return;
    const index = Number(target.dataset.index);
    await applyGiftChange(this.item, withGiftTier(this.item.system, index, Number(this.item.system?.tierEffects?.[index]?.tier) - 1));
  }
};
