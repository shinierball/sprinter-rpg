/**
 * Stored-data migration for gear auras: a gear item kept its attack's shape and what an aura does in one `system.area`
 * block, so every gear aura made its attacks area attacks. The aura now has its own `system.aura` block. The sixteen
 * effect keys leave a gear item's `area` for `aura` (on every gear item, so nothing typed is lost), and a gear item
 * tagged `delivery.aura` moves its radius and target filter across as well, switches the aura on when its area was on,
 * loses the stored tag, in `system.tags` or in a rank break's `tags` (it is derived from `aura.hasAura` now) and keeps no attack shape. Registered at import
 * (`gear-model.mjs` imports this file).
 */
import { registerMigration } from '../../utils/migrations/registry.mjs';
import { AURA_DELIVERY_TAG } from '../../data/tag-vocabulary.mjs';

const GEAR = 'gear';
const EFFECT_KEYS = [
  'hasPeriodicDamage', 'periodicDamageFormula', 'periodicDamageType', 'inflictedDebuffs', 'pulseConditions', 'healingBars',
  'isHoT', 'hotRounds', 'cleanseDebuffs', 'grantedResistances', 'grantedImmunities', 'absorbElement', 'evadeBonus',
  'attackBonus', 'damageBonus', 'grantedBuffs'
];
/** What the area block's shape keys read as on a new gear item (the schema's initials). */
const SHAPE_INITIALS = { hasArea: false, shape: 'burst', radius: 0, lineLength: 0, lineWidth: 5, splash: 0, targetFilter: 'allies' };
const SHARED_KEYS = ['radius', 'targetFilter'];

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const holdsAuraTag = (tags) => Array.isArray(tags) && tags.includes(AURA_DELIVERY_TAG);

/** The rank breaks (`system.rankBreaks.rankN`) whose `tags` hold the aura delivery: release 8.4.0 derived it once such a break was reached. */
const auraRankBreakKeys = (rankBreaks) => (isObject(rankBreaks) ? Object.keys(rankBreaks).filter((key) => isObject(rankBreaks[key]) && holdsAuraTag(rankBreaks[key].tags)) : []);

function convertGear(source) {
  const system = source?.system;
  if (source?.type !== GEAR || !isObject(system)) return source;
  const gatedKeys = auraRankBreakKeys(system.rankBreaks);
  const wasAura = holdsAuraTag(system.tags) || gatedKeys.length > 0;
  if (!isObject(system.area) && !wasAura) return source;

  const area = isObject(system.area) ? { ...system.area } : null;
  const aura = isObject(system.aura) ? { ...system.aura } : {};
  const take = (key) => {
    if (!area || !(key in area)) return;
    if (!(key in aura)) aura[key] = area[key];
    delete area[key];
  };
  EFFECT_KEYS.forEach(take);
  if (wasAura) {
    if (!('hasAura' in aura)) aura.hasAura = area?.hasArea === true;
    if (area) {
      for (const key of SHARED_KEYS) if (key in area && !(key in aura)) aura[key] = area[key];
      for (const key of Object.keys(SHAPE_INITIALS)) if (key in area) area[key] = SHAPE_INITIALS[key];
    }
  }
  const next = { ...system };
  if (area) next.area = area;
  if (Object.keys(aura).length) next.aura = aura;
  if (wasAura) {
    if (Array.isArray(system.tags)) next.tags = system.tags.filter((tag) => tag !== AURA_DELIVERY_TAG);
    if (gatedKeys.length) {
      next.rankBreaks = { ...system.rankBreaks };
      for (const key of gatedKeys) next.rankBreaks[key] = { ...next.rankBreaks[key], tags: next.rankBreaks[key].tags.filter((tag) => tag !== AURA_DELIVERY_TAG) };
    }
  }
  return { ...source, system: next };
}

registerMigration({
  id: 'gear-aura-field',
  release: '8.5.0',
  covers: [
    'field:Item.gear:area.hasPeriodicDamage',
    'field:Item.gear:area.periodicDamageFormula',
    'field:Item.gear:area.periodicDamageType',
    'field:Item.gear:area.inflictedDebuffs',
    'field:Item.gear:area.pulseConditions',
    'field:Item.gear:area.healingBars',
    'field:Item.gear:area.isHoT',
    'field:Item.gear:area.hotRounds',
    'field:Item.gear:area.cleanseDebuffs',
    'field:Item.gear:area.grantedResistances',
    'field:Item.gear:area.grantedImmunities',
    'field:Item.gear:area.absorbElement',
    'field:Item.gear:area.evadeBonus',
    'field:Item.gear:area.attackBonus',
    'field:Item.gear:area.damageBonus',
    'field:Item.gear:area.grantedBuffs'
  ],
  documents: { Item: convertGear }
});
