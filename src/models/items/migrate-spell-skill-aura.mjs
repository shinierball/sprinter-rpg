/**
 * Stored-data migration for spell and Skill auras: a spell or Skill kept its aura (radius, whom it affects and the sixteen
 * effect keys) in the same `system.area` block as its attack shape or placed zone, so an item was an aura or an area, never
 * both. The aura now has its own `system.aura` block, as gear's has since 10.54. An item is found the way release 8.5.0
 * found an aura: `delivery` 'aura', or the `delivery.aura` tag in its stored tags or in a rank break's tags (no text is
 * read). Its aura data moves to `aura` (switched on), the moved `area` keys go back to the schema's initials, `delivery`
 * 'aura' becomes 'self' and the stored tag goes (it is derived from `aura.hasAura` now). A race's and a class's
 * `chosenSkills` / `chosenSpells` rows keep a copy of a Skill's or spell's `system`; each row is converted the same way.
 * Registered at import (`spell-model.mjs` and `skill-model.mjs` import this file).
 */
import { registerMigration } from '../../utils/migrations/registry.mjs';
import { AURA_DELIVERY_TAG } from '../../data/tag-vocabulary.mjs';
import { firstScalar } from '../../utils/first-scalar.mjs';

const OLD_DELIVERY = AURA_DELIVERY_TAG.slice('delivery.'.length);
const NEW_DELIVERY = 'self';
/** The item types whose chosen picks keep a copy of a spell's or Skill's data. */
const PICK_HOLDER_TYPES = new Set(['race', 'class']);
const CHOSEN_LISTS = ['chosenSkills', 'chosenSpells'];
const EFFECT_INITIALS = {
  hasPeriodicDamage: false, periodicDamageFormula: '', periodicDamageType: '', inflictedDebuffs: [], pulseConditions: [],
  healingBars: 0, isHoT: false, hotRounds: 0, cleanseDebuffs: [], grantedResistances: [], grantedImmunities: [],
  absorbElement: '', evadeBonus: 0, attackBonus: 0, damageBonus: 0, grantedBuffs: []
};
/** What the area block's shape keys read as on a new spell or Skill (the schema's initials). */
const SHAPE_INITIALS = { hasArea: false, shape: 'burst', radius: 0, lineLength: 0, lineLengthFormula: '', lineWidth: 5, splash: 0, targetFilter: 'allies' };
const AREA_INITIALS = { ...SHAPE_INITIALS, ...EFFECT_INITIALS };
const MOVED_KEYS = ['radius', 'targetFilter', ...Object.keys(EFFECT_INITIALS)];

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const holdsAuraTag = (tags) => Array.isArray(tags) && tags.includes(AURA_DELIVERY_TAG);
const withoutAuraTag = (tags) => tags.filter((tag) => tag !== AURA_DELIVERY_TAG);
const fresh = (value) => (Array.isArray(value) ? [...value] : value);

/** Whether a stored `delivery` read as the aura: release 8.5.0 read it as a first scalar, trimmed and lowercased (an array or ' Aura ' counted). */
const hadAuraDelivery = (value) => String(firstScalar(value)).trim().toLowerCase() === OLD_DELIVERY;

/** The rank breaks (`system.rankBreaks.rankN`) whose `tags` hold the aura delivery. */
const auraRankBreakKeys = (rankBreaks) => (isObject(rankBreaks) ? Object.keys(rankBreaks).filter((key) => isObject(rankBreaks[key]) && holdsAuraTag(rankBreaks[key].tags)) : []);

/** Convert one spell's or Skill's `system` (or a copy of one); an item that was no aura is returned as it came. */
function convertSystem(system) {
  if (!isObject(system)) return system;
  const gatedKeys = auraRankBreakKeys(system.rankBreaks);
  const wasAura = hadAuraDelivery(system.delivery) || holdsAuraTag(system.tags) || gatedKeys.length > 0;
  if (!wasAura) return system;

  const aura = isObject(system.aura) ? { ...system.aura } : {};
  if (!('hasAura' in aura)) aura.hasAura = true;
  const next = { ...system };
  if (isObject(system.area)) {
    const area = { ...system.area };
    for (const key of MOVED_KEYS) if (key in area && !(key in aura)) aura[key] = fresh(area[key]);
    for (const key of Object.keys(AREA_INITIALS)) if (key in area) area[key] = fresh(AREA_INITIALS[key]);
    next.area = area;
  }
  next.aura = aura;
  if (hadAuraDelivery(system.delivery)) next.delivery = NEW_DELIVERY;
  if (Array.isArray(system.tags)) next.tags = withoutAuraTag(system.tags);
  if (gatedKeys.length) {
    next.rankBreaks = { ...system.rankBreaks };
    for (const key of gatedKeys) next.rankBreaks[key] = { ...next.rankBreaks[key], tags: withoutAuraTag(next.rankBreaks[key].tags) };
  }
  return next;
}

function convertItem(source) {
  const system = source?.system;
  if (!isObject(system)) return source;
  if (source.type === 'spell' || source.type === 'skill') {
    const next = convertSystem(system);
    return next === system ? source : { ...source, system: next };
  }
  if (!PICK_HOLDER_TYPES.has(source.type)) return source;
  let changed = false;
  const lists = {};
  for (const list of CHOSEN_LISTS) {
    if (!Array.isArray(system[list])) continue;
    lists[list] = system[list].map((row) => {
      const next = convertSystem(row);
      if (next !== row) changed = true;
      return next;
    });
  }
  return changed ? { ...source, system: { ...system, ...lists } } : source;
}

registerMigration({
  id: 'spell-skill-aura-field',
  release: '8.6.0',
  covers: [
    'field:Item.race:chosenSkills', 'field:Item.race:chosenSpells',
    'field:Item.class:chosenSkills', 'field:Item.class:chosenSpells'
  ],
  documents: { Item: convertItem }
});
