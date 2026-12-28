/**
 * Pure builder engine for Mob and Boss creation in Sprinter RPG.
 * Compiles a structured authoring spec into a complete Foundry Actor creation payload
 * with embedded items (attacks, quick traits, loot and the spec's own `items[]`) and canonical tags.
 * No UI dependencies; pure functional architecture (CONTRIBUTING §3).
 */

import { resolveHpPerBar } from '../../utils/damage/hp-per-bar.mjs';
import { getCOGStatModifier } from '../../documents/actor/actor-constants.mjs';
import { normalizeBaseDamage, baseDamageTypes } from '../../utils/damage/base-damage.mjs';
import {
  hbSlots,
  recommendedDice,
  bossTierRegistry,
  BARE_BOSS_TIER_ID,
  TIER_TAG_PREFIX,
  MOB_SPEC_TAGS
} from '../mob-creation-rules.mjs';
import { debuffIdentifier } from '../../utils/identifier.mjs';
import { registerPayloadDelegate } from './item-payload.mjs';
import { ON_HIT_MODES } from '../../models/fields/effect-fields.mjs';
import { mobTokenSize, sanitizeSizeId } from '../sizes.mjs';
import { MOB_GENERATOR_TAG, normalizeElementTag } from '../tag-vocabulary.mjs';
import { generatorConfigOf } from '../../utils/generator/generator-config.mjs';
import { firstScalar, proseText, toStringList } from '../../utils/first-scalar.mjs';
import { EVADE_FAIL_DEGREES } from '../../utils/attack/evade-degrees.mjs';
import { listAreaShapes } from '../../utils/area/area-geometry.mjs';
import { withRuleBreak } from '../../utils/rule-break.mjs';
import { cleanTagQuery } from '../../utils/tag/tag-query.mjs';
import { healthGateOf } from '../../utils/attack/health-gate.mjs';
import { getRowKind } from '../../utils/row-kinds.mjs';
import { bodySizedPrototype } from '../../documents/actor/token-size.mjs';
import { hasTransformBlock, withPendingStamp } from '../../utils/character/overlay-state.mjs';
import { vulnerabilityFactor } from '../../utils/damage/vulnerability.mjs';

/**
 * Defensive sanitizer for single values against unexpected arrays or comma-delimited strings.
 * @param {*} rawVal
 * @param {*} fallback
 * @returns {*}
 */
function sanitizeValue(rawVal, fallback = '') {
  return firstScalar(rawVal, fallback);
}

/**
 * Defensive sanitizer for numeric inputs.
 * @param {*} rawVal
 * @param {number} fallback
 * @returns {number}
 */
function sanitizeNumber(rawVal, fallback = 0) {
  const clean = sanitizeValue(rawVal, fallback);
  const num = Number(clean);
  return Number.isFinite(num) ? num : fallback;
}

/** A de-duplicated list of bare debuff identifiers from a spec value (array or comma-delimited string). */
function refList(raw) {
  return [...new Set(toStringList(raw).map(debuffIdentifier).filter(Boolean))];
}

/** The name a trophy with no name is created under (the bench's sentence reads the same). */
export const UNNAMED_LOOT = 'Loot';

const onHitMode = (raw) => (ON_HIT_MODES.includes(raw) ? raw : 'all');

/**
 * The structured `area` of an attack from its spec block `{ shape, radius, lineLength, lineWidth, splash }`.
 * An empty shape is a single-target attack (null). The size fields follow the registered shape's size kind.
 * @returns {object|null}
 */
function buildAttackArea(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const shape = String(sanitizeValue(raw.shape, '')).toLowerCase().trim().replace(/^shape\./, '');
  if (!shape) return null;
  const isLength = listAreaShapes().find((s) => s.id === shape)?.size === 'length';
  const feet = (v, fallback = 0) => Math.max(0, Math.trunc(sanitizeNumber(v, fallback)));
  return {
    hasArea: true,
    shape,
    radius: isLength ? 0 : feet(raw.radius),
    lineLength: isLength ? feet(raw.lineLength) : 0,
    lineWidth: isLength ? feet(raw.lineWidth, 5) : 5,
    splash: feet(raw.splash),
    targetFilter: 'enemies'
  };
}

/** The `onHit` rider lists of an attack spec: any hit, Evade fail (with its degree) and slot loss (with its minimum). */
function buildAttackOnHit(raw) {
  const spec = raw && typeof raw === 'object' ? raw : {};
  const fail = spec.evadeFail && typeof spec.evadeFail === 'object' ? spec.evadeFail : {};
  const loss = spec.slotLoss && typeof spec.slotLoss === 'object' ? spec.slotLoss : {};
  const crit = refList(spec.crit?.debuffs);
  const kill = refList(spec.lethal?.debuffs);
  return {
    debuffs: refList(spec.debuffs),
    debuffMode: onHitMode(spec.debuffMode),
    evadeFail: {
      degree: EVADE_FAIL_DEGREES.includes(fail.degree) ? fail.degree : 'major_fail',
      debuffs: refList(fail.debuffs),
      mode: onHitMode(fail.mode)
    },
    slotLoss: {
      minSlotsLost: Math.max(1, Math.trunc(sanitizeNumber(loss.minSlotsLost, 1))),
      debuffs: refList(loss.debuffs),
      mode: onHitMode(loss.mode)
    },
    // The Critical Hit and kill lists are written only when they name a debuff (the schema's default is empty)
    ...(crit.length ? { crit: { debuffs: crit } } : {}),
    ...(kill.length ? { lethal: { debuffs: kill, mode: onHitMode(spec.lethal?.mode) } } : {})
  };
}

/**
 * Compile a structured attack specification into an embedded Attack item document data.
 * @param {object} atkSpec
 * @param {object} [context={}]
 * @param {number} [context.mobLevel=1]
 * @param {boolean} [context.isBoss=false]
 * @param {number} [context.defaultFloor=1]
 * @returns {object}
 */
export function buildAttackItem(atkSpec = {}, { mobLevel = 1, isBoss = false, defaultFloor = 1 } = {}) {
  const name = String(atkSpec.name || 'Natural Attack').trim();
  const toHitStat = String(atkSpec.toHitStat || 'dex').toLowerCase().trim();
  const toHitRank = sanitizeNumber(atkSpec.toHitRank, 0);
  const ignoreDR = Boolean(atkSpec.ignoreDR);

  const tags = new Set([MOB_SPEC_TAGS.attack]);

  // Element / Damage Type tag
  const rawElement = sanitizeValue(atkSpec.damageType, '');
  // A damage type with no element tag (Physical) adds none: the tag would be unregistered.
  const elementTag = normalizeElementTag(rawElement);
  if (elementTag) tags.add(elementTag);

  const area = buildAttackArea(atkSpec.area);
  const onHit = buildAttackOnHit(atkSpec.onHit);

  // Shape, area, trigger and condition tags derive from the structure at read time (the riders name the conditions).
  const riderRefs = [...onHit.debuffs, ...onHit.evadeFail.debuffs, ...onHit.slotLoss.debuffs];
  const hasRider = riderRefs.length > 0 || Boolean(atkSpec.riderTags?.length);

  if (Array.isArray(atkSpec.riderTags)) {
    for (const rt of atkSpec.riderTags) {
      if (rt) tags.add(String(rt).trim());
    }
  }

  if (Array.isArray(atkSpec.tags)) {
    for (const t of atkSpec.tags) {
      if (t) tags.add(String(t).trim());
    }
  }

  // Base Damage: the spec's own `baseDamage`, else the compact keys (dice or die count, stat, bonus). A mob attack has no Skill
  // to supply it, so the attack carries its dice, stat and type itself; a flat bonus is an `add` Damage row on the attack.
  const given = atkSpec.baseDamage && typeof atkSpec.baseDamage === 'object' ? normalizeBaseDamage(atkSpec.baseDamage) : null;
  let diceStr = given?.dice || String(atkSpec.damageDice || '').trim();
  if (!diceStr) {
    const diceCount = atkSpec.dice !== undefined && atkSpec.dice !== null
      ? sanitizeNumber(atkSpec.dice, 1)
      : recommendedDice({
          level: mobLevel,
          floor: atkSpec.floor ?? null,
          isBoss,
          area: Boolean(area),
          rider: hasRider
        });
    const dieSize = String(atkSpec.die || 'd6').trim();
    diceStr = `${diceCount}${dieSize.startsWith('d') ? dieSize : `d${dieSize}`}`;
  }
  const givenTypes = baseDamageTypes(atkSpec.baseDamage);
  const damageTypes = givenTypes.length ? givenTypes : baseDamageTypes({ damageTypes: atkSpec.damageTypes });
  const baseDamage = {
    dice: diceStr,
    stat: given?.stat || String(atkSpec.damageStat || (toHitStat === 'dex' ? 'dex' : 'str')),
    damageType: given?.damageType || String(rawElement || 'Physical'),
    // The types this attack may have, one per roll (the spec's own `baseDamage.damageTypes`, else the compact `damageTypes`)
    ...(damageTypes.length ? { damageTypes } : {})
  };
  const flatBonus = sanitizeNumber(atkSpec.damageBonus, 0);
  const damageModifiers = flatBonus ? [{ label: name, mode: 'add', value: flatBonus, damageType: '' }] : [];

  // Prose only: the mechanics line is generated from the structured fields at display time.
  const effects = String(atkSpec.effects ?? '');
  const hitRaw = atkSpec.hitDifficulty;
  const hitDifficulty = hitRaw === null || hitRaw === undefined || hitRaw === '' || !Number.isFinite(Number(hitRaw))
    ? null
    : Math.max(0, Math.trunc(Number(hitRaw)));
  const cooldownSpec = atkSpec.cooldown && typeof atkSpec.cooldown === 'object' ? atkSpec.cooldown : null;
  const cooldownUnit = String(sanitizeValue(cooldownSpec?.unit, '')).trim();
  const cooldownValue = Math.max(0, sanitizeNumber(cooldownSpec?.value, 0));
  const cooldown = cooldownUnit && cooldownValue > 0 ? { value: cooldownValue, unit: cooldownUnit } : null;
  // The stat-check save (3.48-9): the target rolls `targetStat` against `customDC` (+ the Floor for a mob attacker).
  const contestSpec = atkSpec.contest && typeof atkSpec.contest === 'object' ? atkSpec.contest : null;
  const contest = contestSpec?.hasContest
    ? {
        hasContest: true,
        contestType: 'dc',
        targetStat: String(sanitizeValue(contestSpec.targetStat, 'dex')).toLowerCase().trim(),
        customDC: Math.max(0, Math.trunc(sanitizeNumber(contestSpec.customDC, 0))),
        onFailDebuff: debuffIdentifier(sanitizeValue(contestSpec.onFailDebuff, ''))
      }
    : null;
  // A form lock: the attack works only while the bearer's tags match (left off when the query names nothing)
  const lock = cleanTagQuery(atkSpec.usableWhile);
  const usableWhile = lock.all.length || lock.any.length || lock.none.length ? lock : null;
  // A Health gate: a whole percent 1-100 of the Health Bar; anything else is left off (the schema's null)
  const gate = healthGateOf({ system: { usableAtHealthPercent: firstScalar(atkSpec.usableAtHealthPercent, null) } });
  const itemData = {
    name,
    type: 'attack',
    img: atkSpec.img || 'icons/svg/sword.svg',
    system: {
      toHitStat,
      toHitRank,
      baseDamage,
      damageModifiers,
      effects,
      ignoreDR,
      hitDifficulty,
      autoHit: atkSpec.autoHit === true,
      ...(gate !== null ? { usableAtHealthPercent: gate } : {}),
      rangeFeet: Math.max(0, Math.trunc(sanitizeNumber(atkSpec.rangeFeet, 0))),
      ...(area ? { area } : {}),
      ...(cooldown ? { cooldown } : {}),
      onHit,
      ...(contest ? { contest } : {}),
      ...(usableWhile ? { usableWhile } : {}),
      tags: [...tags]
    }
  };

  if (atkSpec._id) itemData._id = atkSpec._id;
  return itemData;
}

/**
 * The `reactions` rows of a reaction trait, made safe: a row whose kind is not registered is dropped, `reactor` is `bearer`
 * unless it says `other`, an option the kind does not list becomes the kind's default, and Notoriety is a whole number from 0.
 * @param {*} raw
 * @returns {object[]}
 */
function buildReactionRows(raw) {
  const rows = [];
  for (const row of Array.isArray(raw) ? raw : []) {
    const kind = String(firstScalar(row?.kind, '')).trim();
    const def = getRowKind('reactions', kind);
    if (!def) continue;
    const option = String(firstScalar(row.option, '')).trim();
    rows.push({
      label: proseText(row.label),
      kind,
      reactor: firstScalar(row.reactor, 'bearer') === 'other' ? 'other' : 'bearer',
      option: def.option ? (def.option.choices.includes(option) ? option : def.option.default) : '',
      value: Math.trunc(sanitizeNumber(row.value, 0)),
      lapse: firstScalar(row.lapse, '') === 'hostileFloor' ? 'hostileFloor' : '',
      notoriety: Math.max(0, Math.trunc(sanitizeNumber(firstScalar(row.notoriety, 0), 0))),
      condition: cleanTagQuery(row.condition)
    });
  }
  return rows;
}

/**
 * Compile a quick trait row (the Mob Creator's `QUICK_TRAIT_TYPES`) into an embedded Buff item document data.
 * Supports: damageMultiplier (the damage the holder deals), resistance, immunity, vulnerability and reaction (a buff carrying `reactions` rows); any other type yields null (an ability with other effects is an
 * `items[]` document).
 * @param {object} traitSpec
 * @returns {object|null}
 */
export function buildTraitItem(traitSpec = {}) {
  const item = compileTraitItem(traitSpec);
  // A mob's traits always apply; the Buff model's default is off (a creature's trait is not a toggled effect)
  if (item) item.system.active = true;
  return item;
}

/** The trait types that compile to one `defenseModifiers` row of the same kind. */
const TRAIT_DEFENCE_KINDS = Object.freeze(['resistance', 'immunity', 'vulnerability']);

function compileTraitItem(traitSpec) {
  const type = String(traitSpec.type || '').toLowerCase().trim();
  const name = String(traitSpec.name || 'Trait').trim();
  const img = traitSpec.img || 'icons/svg/aura.svg';

  if (type === 'damagemultiplier' || type === 'damage_multiplier') {
    const damageType = String(traitSpec.damageType || 'Physical');
    const multiplier = sanitizeNumber(traitSpec.multiplier, 2);
    const itemData = {
      name,
      type: 'buff',
      img,
      system: {
        tags: [],
        damageModifiers: [
          {
            label: name,
            mode: 'multiply',
            damageType,
            multiplier
          }
        ]
      }
    };
    if (traitSpec._id) itemData._id = traitSpec._id;
    return itemData;
  }

  if (type === 'reaction') {
    const itemData = { name, type: 'buff', img, system: { tags: [], reactions: buildReactionRows(traitSpec.reactions) } };
    if (traitSpec._id) itemData._id = traitSpec._id;
    return itemData;
  }

  // A defence a creature always has (core p. 93): Resistance halves a type, Immunity stops it, Vulnerability doubles it (or `multiplier`)
  if (TRAIT_DEFENCE_KINDS.includes(type)) {
    const itemData = {
      name,
      type: 'buff',
      img,
      system: {
        tags: [],
        defenseModifiers: [
          {
            label: name,
            kind: type,
            damageType: String(traitSpec.damageType || ''),
            ...(type === 'vulnerability' && traitSpec.multiplier ? { multiplier: vulnerabilityFactor(traitSpec) } : {})
          },
          // A Weakness whose attacks also bypass DR
          ...(type === 'vulnerability' && traitSpec.bypassDr ? [{ label: name, kind: 'suppress_dr', damageType: String(traitSpec.damageType || '') }] : [])
        ]
      }
    };
    if (traitSpec._id) itemData._id = traitSpec._id;
    return itemData;
  }

  return null;
}

/**
 * Compile a loot specification into an embedded Loot item document data.
 * @param {object} lootSpec
 * @returns {object}
 */
export function buildLootItem(lootSpec = {}) {
  const tags = new Set();
  if (Array.isArray(lootSpec.tags)) {
    for (const t of lootSpec.tags) if (t) tags.add(String(t).trim());
  }

  const itemData = {
    name: String(lootSpec.name || UNNAMED_LOOT).trim(),
    type: 'loot',
    img: lootSpec.img || 'icons/svg/chest.svg',
    system: {
      quantity: sanitizeNumber(lootSpec.quantity, 1),
      notes: String(lootSpec.notes || ''),
      description: String(lootSpec.description || ''),
      tags: [...tags]
    }
  };
  // Only a row that names them writes them; the model's defaults stand otherwise.
  if (lootSpec.lootType) itemData.system.lootType = String(lootSpec.lootType);
  if (lootSpec.value !== undefined) itemData.system.value = sanitizeNumber(lootSpec.value, 0);
  // The id of the container item (in the same mob's loot) that holds this one.
  if (lootSpec.containedIn) itemData.system.containedIn = String(lootSpec.containedIn);
  if (lootSpec._id) itemData._id = lootSpec._id;
  return itemData;
}

/**
 * The embedded afflictions of a mob's nature (`spec.nature`, debuff references). Each is the creation data `options.debuffs(ref)`
 * answers, without its `_id`, an affliction (one with a `transform` block) stamped pending with `options.landed`. A reference
 * nothing answers for is dropped with a warning. Pure: the catalog lookup and the time and floor of the build come from the caller.
 * @param {*} rawRefs
 * @param {{ debuffs?: (ref: string) => (object|null), landed?: { landedAt: number, landedFloor: number }, warnings?: Array }} options
 * @returns {object[]}
 */
function buildNatureItems(rawRefs, options) {
  const out = [];
  const warn = (message) => {
    if (Array.isArray(options.warnings)) options.warnings.push({ path: 'nature', message, code: 'spec' });
    else console.warn(`Sprinter RPG | nature: ${message}`);
  };
  for (const ref of refList(rawRefs)) {
    const found = typeof options.debuffs === 'function' ? options.debuffs(ref) : null;
    if (!found || typeof found !== 'object' || found.type !== 'debuff') {
      warn(`"${ref}" is not a debuff the creator can find, so the mob has no such nature`);
      continue;
    }
    const data = structuredClone(found);
    delete data._id;
    out.push(options.landed && hasTransformBlock(data) ? withPendingStamp(data, options.landed) : data);
  }
  return out;
}

/**
 * Pure compiler: transforms a structured authoring spec into a complete Foundry Actor creation payload.
 * Produces valid MobDataModel system schema, token sizing, and embedded items with canonical tags.
 * @param {object} spec
 * @returns {object}
 */
export function buildMobActorData(spec = {}, options = {}) {
  const name = String(spec.name || 'Unnamed Mob').trim();
  const level = Math.max(1, sanitizeNumber(spec.level, 1));
  const designFloor = Math.max(1, sanitizeNumber(spec.designFloor, 1));
  const size = sanitizeSizeId(spec.size) || 'tiny'; // Default Tiny per plan §5.2
  const creatureType = String(spec.creatureType || '').trim();

  // Boss tier & encounter classification
  let bossTier = null;
  if (spec.bossTier && spec.bossTier !== 'none') {
    bossTier = String(spec.bossTier).toLowerCase().trim().replace(/^mob\.tier\./, '');
  }
  const isBoss = Boolean(spec.isBoss || bossTier);
  const isUnique = Boolean(spec.isUnique || spec.isUniqueBoss);
  const isSummoned = Boolean(spec.isSummoned);
  const isMinion = Boolean(spec.isMinion);

  // Compile Actor Tags
  const actorTags = new Set();
  if (isBoss) {
    const tierId = bossTier || BARE_BOSS_TIER_ID;
    actorTags.add(bossTierRegistry()[tierId]?.tag || `${TIER_TAG_PREFIX}${tierId}`);
  }
  if (isUnique) {
    actorTags.add(MOB_SPEC_TAGS.unique);
  }
  if (isMinion) actorTags.add(MOB_SPEC_TAGS.minion);
  if (isSummoned) actorTags.add(MOB_SPEC_TAGS.summoned);
  // A generator block makes the mob a generator: the tag is the subtype, the block its configuration (the draft's own keys are dropped)
  const isGenerator = Boolean(spec.generator) && typeof spec.generator === 'object';
  if (isGenerator) actorTags.add(MOB_GENERATOR_TAG);
  if (Array.isArray(spec.tags)) {
    for (const t of spec.tags) if (t) actorTags.add(String(t).trim());
  }

  // Base abilities & modifiers
  const statBase = isBoss ? 5 : 1;
  const abilities = {};
  for (const k of ['str', 'dex', 'con', 'int', 'cha']) {
    const raw = spec.abilities?.[k];
    const val = sanitizeNumber(raw, statBase);
    abilities[k] = {
      value: val,
      unenhanced: val
    };
  }

  // Health bars and HP
  const conMod = Math.max(getCOGStatModifier(abilities.con.value), 1);
  const derivedBars = hbSlots({
    level,
    bossTier,
    floor: designFloor
  });

  const explicitBars = (spec.bars !== undefined && spec.bars !== null && spec.bars !== '')
    ? sanitizeNumber(spec.bars, null)
    : (spec.hp?.bars !== undefined && spec.hp?.bars !== null && spec.hp?.bars !== '')
      ? sanitizeNumber(spec.hp.bars, null)
      : null;

  const initialBars = explicitBars ?? derivedBars;

  const sourceHpPerBar = spec.hpPerBar ?? spec.hp?.hpPerBar;
  // Stored automatic (0) unless the spec names one, so HP per Bar keeps following CON; max HP starts from the derived number.
  const namedHpPerBar = (sourceHpPerBar !== undefined && sourceHpPerBar !== null && sourceHpPerBar !== '') ? sanitizeNumber(sourceHpPerBar, 0) : 0;
  const hpPerBar = resolveHpPerBar(namedHpPerBar, conMod);

  const maxHp = initialBars * hpPerBar;
  // With derived bars the real maximum depends on the floor when the actor is prepared, so a stored
  // full-health number would exceed it on a lower floor (44/28). null = full health at the live max.
  const curHp = spec.hp?.value !== undefined
    ? sanitizeNumber(spec.hp.value, maxHp)
    : (explicitBars === null ? null : maxHp);

  // Defenses
  let evadeBase = null;
  if (spec.evadeBase !== undefined && spec.evadeBase !== null && spec.evadeBase !== '') {
    evadeBase = sanitizeNumber(spec.evadeBase, null);
  } else if (spec.attributes?.evadeBase !== undefined && spec.attributes?.evadeBase !== null && spec.attributes?.evadeBase !== '') {
    evadeBase = sanitizeNumber(spec.attributes.evadeBase, null);
  }

  let surpriseBase = null;
  if (spec.surpriseBase !== undefined && spec.surpriseBase !== null && spec.surpriseBase !== '') {
    surpriseBase = sanitizeNumber(spec.surpriseBase, null);
  } else if (spec.attributes?.surpriseBase !== undefined && spec.attributes?.surpriseBase !== null && spec.attributes?.surpriseBase !== '') {
    surpriseBase = sanitizeNumber(spec.attributes.surpriseBase, null);
  }

  const armorDR = sanitizeNumber(spec.dr?.armor ?? spec.dr, 0);

  // Speed
  const moveSpeed = sanitizeNumber(spec.move ?? spec.speed?.move, 20);
  const stepSpeed = sanitizeNumber(spec.step ?? spec.speed?.step, 10);

  // Mana
  const manaVal = sanitizeNumber(spec.mana?.value ?? spec.mana, 0);

  // Sizing & Prototype Token
  const tokenSize = spec.tokenSize ? sanitizeNumber(spec.tokenSize, 1) : mobTokenSize(size);

  // Compile Embedded Items
  const items = [];

  // Attacks
  if (Array.isArray(spec.attacks)) {
    for (const atk of spec.attacks) {
      if (atk) items.push(buildAttackItem(atk, { mobLevel: level, isBoss, defaultFloor: designFloor }));
    }
  }

  // Traits / Buffs
  const traitList = spec.traits || [];
  if (Array.isArray(traitList)) {
    for (const tr of traitList) {
      const trait = tr ? buildTraitItem(tr) : null;
      if (trait) items.push(trait);
    }
  }

  // Loot items (ensure at least 1 loot remains item exists)
  const lootList = spec.loot || [];
  if (Array.isArray(lootList) && lootList.length > 0) {
    for (const lt of lootList) {
      if (lt) items.push(buildLootItem(lt));
    }
  } else {
    items.push(buildLootItem({
      name: `${name} Remains`,
      quantity: 1,
      notes: `Harvested materials or trophy from ${name}.`,
      description: `Remains from defeating ${name}. Can be traded or used in crafting.`
    }));
  }

  // Nature: afflictions the mob is made with, pending until the GM changes it
  items.push(...buildNatureItems(spec.nature, options));

  const floorStr = spec.floor
    ? (String(spec.floor).startsWith('Floor') ? String(spec.floor) : `Floor ${spec.floor}`)
    : `Floor ${designFloor}`;

  const payload = {
    name,
    type: 'mob',
    img: spec.img || 'icons/svg/skull.svg',
    tokenWidth: tokenSize,
    tokenHeight: tokenSize,
    prototypeToken: {
      name,
      width: tokenSize,
      height: tokenSize,
      // Marked, so the token follows a form's size (a spec that sets its own token size is left as it says)
      ...(!spec.tokenSize ? bodySizedPrototype(size) : {}),
      disposition: -1,
      ...(spec.prototypeToken || {})
    },
    system: {
      abilities,
      attributes: {
        hp: {
          value: curHp,
          max: maxHp,
          temp: 0,
          pct: 100,
          bars: explicitBars,
          hpPerBar: namedHpPerBar > 0 ? namedHpPerBar : 0
        },
        mana: {
          value: manaVal,
          max: manaVal,
          pct: 100
        },
        evade: {
          items: 0,
          buffs: 0,
          total: 0
        },
        dr: {
          armor: armorDR,
          items: 0,
          buffs: 0,
          total: armorDR
        },
        speed: {
          move: moveSpeed,
          step: stepSpeed
        },
        aiFavor: 0,
        size,
        evadeBase,
        surpriseBase,
        treasure: spec.treasure || ''
      },
      details: {
        level,
        designFloor,
        floor: floorStr,
        creatureType,
        description: String(spec.description || '').trim(),
        aiDescription: String(spec.aiDescription || '').trim(),
        notes: String(spec.notes || '').trim(),
        special: String(spec.special || '').trim()
      },
      tags: [...actorTags],
      ...(isGenerator ? { generator: generatorConfigOf({ generator: spec.generator }) } : {})
    },
    items
  };

  if (spec._id) payload._id = spec._id;
  // A mob made over a confirmed Rule Break records it, as every other creator does.
  if (spec.ruleBreak) payload.flags = withRuleBreak({ flags: spec.flags }, spec.ruleBreakReason).flags;
  return payload;
}

// The one payload entry point delegates here for type 'mob'.
registerPayloadDelegate('mob', buildMobActorData);
