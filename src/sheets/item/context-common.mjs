/**
 * Context shared by every item type: option lists, pill editors, catalogs, tags, interrupt and
 * rank-break flags. Type-specific additions live in `context-<type>.mjs`.
 */
import { recommendedWeaponSkillIdentifiers, recommendedOptionalEffects } from './weapon-recommendations.mjs';
import { getItemAllTags } from '../../documents/active-tags.mjs';
import { getCustomTags, isAroundCasterBurst } from '../../data/tag-definitions.mjs';
import { COG_TAGS } from '../../data/tag-catalog.mjs';
import { normalizeElementTag } from '../../data/tag-vocabulary.mjs';
import { isAuraItem, isInterruptItem, getInterruptRange, getInterruptTriggers } from '../../utils/tag/tag-mechanics.mjs';
import {
  ABILITIES, DEFAULT_DAMAGE_TYPES, ARCHETYPES,
  FLOORS, WIELD_MODES, TARGET_FILTERS,
  CONTEST_STATS, CONTEST_TYPES, INTERRUPT_RANGE_FROM, choiceOptions, pickOptions, statOptions
} from '../../utils/ui/field-options.mjs';
import { hasSystemField } from './util.mjs';
import { toStringList } from '../../utils/first-scalar.mjs';
import { conditionRefName } from '../../utils/item-describer/shared.mjs';
import { PERCENT_STAT_MODES, percentStatMode } from '../../utils/character/stat-percent.mjs';
import { toRowArray, GRANT_VALUE_SOURCES, GRANT_PERCENT_BASES } from '../../models/items/grant-validation.mjs';
import { checkTypeOptions } from '../../data/rules/check-types.mjs';
import { sizeOptions } from '../../data/sizes.mjs';
import { heritageOptions } from '../../data/rules/heritages.mjs';
import { buildTagPills } from '../base/tag-editor.mjs';
import { buildQueryView } from './context-query.mjs';
import { gearSetsView, grantConditionView } from './context-gear-sets.mjs';
import { tagPickerOptions } from './row-host.mjs';
import { kindGrantRows } from './context-identity-rows.mjs';
import { AURA_BLOCK_TYPES, AURA_SWITCH_KEY, auraConfigOf } from '../../utils/area/aura-config.mjs';
import { listAreaShapes, resolveAreaGeometry, resolveAreaShapeId, areaReach } from '../../utils/area/area-geometry.mjs';
import { collectAreaBonus } from '../../utils/area/area-bonus.mjs';
import { STAT_SIZE_FORMS } from '../../utils/skill/stat-size.mjs';
import { identifierLabel, identifierOptions } from '../../utils/ui/identifier-options.mjs';
import { buildPickList, identifierEntries, plainEntries } from './context-pick-list.mjs';
import { isEffectItem } from '../../utils/document-types.mjs';
import { rankBreakHasEffect } from '../../utils/skill/rank-breaks.mjs';

/** Buckets of a technique's `appliesToQuery`. */
const APPLIES_QUERY_BUCKETS = Object.freeze(['all', 'any', 'none']);

/**
 * The aura block's damage-type pickers: what allies inside the aura resist and are immune to. Damage types
 * come from `CONFIG.COG.damageTypes`, so a module's types are offered; a typed type the registry lacks is kept.
 * @param {object} block the item's `system.area` or `system.aura`
 * @param {string[]} damageTypes
 * @param {string} root which block `block` is (`'area'` or `'aura'`): the controls carry it as `data-effect-root`
 */
function buildAuraProtectionPickers(block, damageTypes, root) {
  const entries = plainEntries(damageTypes);
  const picker = (list, label, icon, stored) => buildPickList({
    label, icon, emptyText: 'None.', choose: '+ Add damage type...', placeholder: 'Or another damage type...',
    lists: [{ list, root, stored, entries, customLabel: 'Add' }]
  });
  return {
    grantedResistances: picker('grantedResistances', 'Granted Resistances', 'fa-shield-virus', block?.grantedResistances),
    grantedImmunities: picker('grantedImmunities', 'Granted Immunities', 'fa-shield', block?.grantedImmunities)
  };
}

/**
 * What one include of the shared aura partial (`aura.hbs`) needs to name and fill its inputs: the `root` (`'aura'`, or `'area'` on a
 * spell or Skill, whose area keeps a placed zone's effects), the `name` prefix, its data, the checkbox that switches it on, whether
 * it carries the area's shape inputs and the item's temp-bar inputs (only the aura block does, so no `name` repeats), its pickers
 * and whether it has anything set.
 * @param {object} sys the render copy of `item.system`
 * @param {'aura'|'area'} root
 * @param {{availableBuffs: object[], availableDebuffs: object[], damageTypes: string[]}} catalogs
 */
function buildAuraBlock(sys, root, { availableBuffs, availableDebuffs, damageTypes }) {
  const isArea = root === 'area';
  const switchKey = isArea ? 'hasArea' : AURA_SWITCH_KEY;
  const data = sys[root] ?? {};
  return {
    root, base: `system.${root}`, data, switchKey, switchOn: data[switchKey] === true, configured: data[switchKey] === true,
    periodicDamageTypeOptions: pickOptions(damageTypes, data.periodicDamageType, { blankLabel: '-- Damage Type --' }),
    radiusPlus: statSizeView(data.radiusPlus, `system.${root}.radiusPlus`),
    showShape: isArea, showTempBars: !isArea, targetFilterOptions: auraTargetFilterOptions(data.targetFilter),
    pickers: { ...buildAuraProtectionPickers(data, damageTypes, root), ...buildAuraEffectPickers(data, { availableBuffs, availableDebuffs }, root) }
  };
}

/**
 * The selects of a size that adds a Stat (10.88): the Stat (or none) and whether its Mod or score counts, precomputed (Principle 5).
 * @param {{ stat?: string, form?: string }|null|undefined} plus the stored `{ stat, form }`
 * @param {string} name the input name prefix, e.g. `system.area.radiusPlus`
 * @returns {{ name: string, statOptions: object[], formOptions: object[] }}
 */
export function statSizeView(plus, name) {
  return {
    name,
    statOptions: statOptions(plus?.stat, { blankLabel: loc('COG.AbilitySheet.AreaShape.PlusStatNone') }),
    formOptions: pickOptions([
      { id: STAT_SIZE_FORMS.MOD, label: loc('COG.AbilitySheet.AreaShape.PlusStatMod') },
      { id: STAT_SIZE_FORMS.SCORE, label: loc('COG.AbilitySheet.AreaShape.PlusStatScore') }
    ], plus?.form === STAT_SIZE_FORMS.SCORE ? STAT_SIZE_FORMS.SCORE : STAT_SIZE_FORMS.MOD)
  };
}

/** The registered `condition.*` tags as pick entries (value = the tag id, which is what the engine reads as a condition reference). */
function conditionEntries() {
  const seen = new Set();
  const out = [];
  for (const tag of [...COG_TAGS, ...getCustomTags()]) {
    if (!tag?.id || tag.namespace !== 'condition' || !tag.label || seen.has(tag.id)) continue;
    seen.add(tag.id);
    out.push({ value: tag.id, label: tag.label });
  }
  return out.sort((a, b) => a.label.localeCompare(b.label));
}

/** Field of an aura block (`system.aura`, or a spell's or Skill's `system.area`) behind each aura effect picker key (the keys are `PICK_LISTS` entries in actions-lists.mjs). */
const AREA_PICK_FIELDS = Object.freeze({
  areaGrantedBuffs: 'grantedBuffs',
  areaCleanseDebuffs: 'cleanseDebuffs',
  areaInflictedDebuffs: 'inflictedDebuffs',
  areaPulseConditions: 'pulseConditions'
});

/**
 * The aura block's effect pickers: buffs granted inside the aura, debuffs and conditions it inflicts, conditions applied
 * each pulse, and debuffs it cleanses. Each is the shared multi-pick list over the block's string array. Buffs and
 * debuffs are stored by identifier; conditions by their `condition.<id>` tag, the reference the aura and pulse code resolves.
 * @param {object} block `system.aura` or `system.area`
 * @param {{availableBuffs?: object[], availableDebuffs?: object[]}} catalogs
 * @param {string} root which block `block` is (`'area'` or `'aura'`)
 */
function buildAuraEffectPickers(block, { availableBuffs = [], availableDebuffs = [] } = {}, root) {
  const buffs = identifierEntries(availableBuffs);
  const debuffs = identifierEntries(availableDebuffs);
  const effects = [...conditionEntries(), ...debuffs];
  const picker = (list, label, icon, entries, choose, customLabel) => buildPickList({
    label, icon, emptyText: 'None.', choose, placeholder: 'Or an identifier...',
    lists: [{ list, root, stored: block?.[AREA_PICK_FIELDS[list]], entries, customLabel }]
  });
  return {
    grantedBuffs: picker('areaGrantedBuffs', 'Granted Buffs (to characters inside the aura)', 'fa-sparkles', buffs, '+ Add buff...', 'Buff'),
    cleanseDebuffs: picker('areaCleanseDebuffs', 'Cleanse Debuffs Inside Aura', 'fa-sparkles', debuffs, '+ Add debuff...', 'Debuff'),
    inflictedDebuffs: picker('areaInflictedDebuffs', 'Inflicted Aura Debuffs & Conditions', 'fa-skull', effects, '+ Add debuff or condition...', 'Add'),
    pulseConditions: picker('areaPulseConditions', 'Conditions Applied Each Pulse', 'fa-hourglass-half', effects, '+ Add condition...', 'Add')
  };
}

/**
 * The shape select, size-input flags and the resolved-geometry line of an item's area block (spell, skill, gear).
 * Options come from the registered shape tags that carry geometry; fields show by the selected shape's size kind.
 * @param {object} area `system.area`
 * @param {object} item the item (rank breaks and rank resolve the printed geometry)
 * @returns {{ options: object[], absorbElementOptions: object[], showRadius: boolean, showLength: boolean, anchorHint: string, summary: string }}
 */
function buildAreaShapeView(area, item) {
  const shapes = listAreaShapes();
  const current = resolveAreaShapeId(area?.shape);
  const anchorHint = (s) => (s.anchor === 'point' ? 'placed' : 'from caster');
  // A Burst covers everyone within its radius of the caster, so it reads "around you" rather than "from caster"
  const labelOf = (s) => (isAroundCasterBurst(s.id, s) ? `${s.label} (around you)` : `${s.label} (${anchorHint(s)})`);
  const options = shapes.map((s) => ({ value: s.id, label: labelOf(s), selected: s.id === current }));
  const active = shapes.find((s) => s.id === current);
  const showLength = active?.size === 'length';
  let summary = '';
  const geometry = resolveAreaGeometry(item, { extra: collectAreaBonus(item?.actor, item) });
  if (geometry) {
    const label = active ? (isAroundCasterBurst(active.id, active) ? `${active.label} (around you)` : active.label) : geometry.shape;
    const size = geometry.size === 'length' ? `${geometry.lengthFormula ? `${geometry.lengthFormula} (rolled when placed)` : geometry.length} ft long by ${geometry.width} ft wide` : `${areaReach(geometry)} ft radius`;
    const angle = geometry.angle ? `, ${geometry.angle} degrees` : '';
    const splash = geometry.splash > 0 ? `, plus ${geometry.splash} ft splash` : '';
    summary = `${label}: ${size}${angle}${splash}, ${geometry.anchor === 'point' ? 'placed at a point' : 'from the caster'}`;
  }
  // The element a temporary-bar grant is limited to: the registered `element.*` tags (modules add more), empty = any damage.
  const absorb = normalizeElementTag(auraConfigOf(item).absorbElement);
  const elementTags = [...COG_TAGS, ...getCustomTags()].filter((t) => t?.id && (t.namespace || String(t.id).split('.')[0]) === 'element');
  const absorbElementOptions = [{ value: '', label: 'Any damage', selected: !absorb }, ...elementTags.map((t) => ({ value: t.id, label: t.label || t.id, selected: t.id === absorb }))];
  if (absorb && !elementTags.some((t) => t.id === absorb)) absorbElementOptions.push({ value: absorb, label: `${absorb} (Custom)`, selected: true });
  return { options, absorbElementOptions, showRadius: !showLength, showLength, showLengthFormula: showLength, anchorHint: active ? anchorHint(active) : '', summary, radiusPlus: statSizeView(area?.radiusPlus, 'system.area.radiusPlus') };
}

/** Whether the sheet shows the GM's Min price input. */
function canEditMinPrice(context) {
  return Boolean(context.isGM);
}

/**
 * A render-only copy of the item's system data. Context builders normalise and decorate it
 * (hydrated rank breaks, outcome option lists); none of that may leak into the document.
 * @param {object} system
 * @returns {object}
 */
export function cloneSystem(system) {
  if (!system) return {};
  const keys = new Set([...Object.keys(system), ...Object.keys(system.constructor?.schema?.fields ?? {})]);
  const plain = {};
  for (const key of keys) plain[key] = system[key];
  return foundry.utils.deepClone(plain);
}

/** Display name of the skill an `associatedSkills` entry references, or the raw value when unresolved. */
function skillLabelFor(value, skills = []) {
  const raw = String(value ?? '').trim().toLowerCase().replace(/^id\.skill\./, '');
  const hit = (skills || []).find((s) => raw && ((s.system?.identifier || '').toLowerCase() === raw || String(s.id || '').toLowerCase() === raw));
  return hit?.name || String(value ?? '');
}

/**
 * @param {object} context render context (mutated)
 * @param {COGItem} item
 * @param {{skills: object[], buffs: object[], debuffs: object[], spells: object[], tables: object[]}} catalogs
 */
export function buildCommonContext(context, item, catalogs) {
  const sys = context.system;
  context.abilities = ABILITIES;

  // Interrupt range editor: items whose schema has an interrupt block and that act as interrupts.
  context.showInterruptRange = hasSystemField(item, 'interrupt') && isInterruptItem(item);
  const rangeFrom = getInterruptRange(item).from;
  context.interruptRangeFromOptions = INTERRUPT_RANGE_FROM.map((o) => ({ ...o, selected: rangeFrom === o.value }));
  context.interruptTriggerLabels = context.showInterruptRange ? getInterruptTriggers(item).map((t) => t.label).join(', ') : '';

  buildLightContext(context, item);

  // A buff cannot emit an aura (3.13-4): the sheet says so when its tags still ask for one.
  context.showBuffAuraNote = item.type === 'buff' && isAuraItem(item);

  // Gold value: the GM edits it; an owning crawler sees it once its appraisal skill reaches the value Rank.
  const actor = item.actor;
  const determineValueRank = actor ? actor.getDetermineValueRank() : 0;
  context.canSeeItemValue = !actor || actor.canSeeItemValue();
  context.canEditItemValue = context.isGM;
  // The merchant's minimum price per unit: a GM field, shown while merchants are being tested.
  context.showMinPrice = canEditMinPrice(context);
  context.determineValueRank = determineValueRank;

  context.damageTypes = globalThis.CONFIG?.COG?.damageTypes || [...DEFAULT_DAMAGE_TYPES];


  context.areaShapeView = buildAreaShapeView(sys.area, item);
  context.areaTargetFilterOptions = auraTargetFilterOptions(sys.area?.targetFilter);

  // Select options (CONTRIBUTING §5)
  context.wieldModeOptions = pickOptions(WIELD_MODES, sys.wieldMode);
  context.targetFilterOptions = TARGET_FILTERS;
  context.archetypeOptions = ARCHETYPES;
  // `system.duration` stays human text (E4.5 S19); the cooldown and duration editors come from context-timing.mjs.
  context.checkTypeOptions = checkTypeOptions(sys.checkType);
  context.archetypeTagOptions = archetypeTagOptions(sys.archetypes);
  context.damageTypeOptions = choiceOptions(context.damageTypes, sys.damageType || '');
  context.sizeOptions = sizeOptions(sys.size, { blankLabel: 'COG.Size.noChange' });
  context.heritageOptions = heritageOptions(sys.heritage);
  context.floorOptions = choiceOptions(FLOORS, sys.floor || '');

  // Buff / debuff stat effects are `grants[kind: stat]` rows: the table edits them in place by their index in `grants`.
  // Percent is always live on buffs and debuffs, so only an owned item of another type, in fixed mode, shows the Locked column.
  context.gearSets = gearSetsView(item);
  context.statGrantRows = statGrantRows(sys.grants, {
    showLocked: !isEffectItem(item) && Boolean(item.actor) && percentStatMode() === PERCENT_STAT_MODES.FIXED,
    gearSets: context.gearSets
  });
  context.statGrantShowLocked = context.statGrantRows.some((r) => r.showLocked);
  // The Minimum column (7.1g): a buff's or debuff's stat row can stop the score falling below a floor
  context.statGrantShowMinimum = isEffectItem(item);
  // Columns of the stat table, for the full-width condition row under each stat row
  context.statGrantColumns = 8 + (context.statGrantShowMinimum ? 1 : 0) + (context.statGrantShowLocked ? 1 : 0);
  context.statGrantIsPenalty =item.type === 'debuff';

  // Pill editors
  context.associatedSkillsList = toStringList(sys.associatedSkills);
  context.associatedSkillsString = context.associatedSkillsList.join(', ');
  // Pills show the skill's name for a stored identifier (or id / id.skill.<identifier>); unresolved values show raw.
  context.associatedSkillsPills = context.associatedSkillsList.map((value, index, all) => ({
    value, label: skillLabelFor(value, catalogs.skills), index, isFirst: index === 0, isLast: index === all.length - 1
  }));
  context.optionalEffectsList = toStringList(sys.optionalEffects);
  context.optionalEffectsString = context.optionalEffectsList.join(', ');

  // Technique restriction query ({ all, none } tag IDs) and the tag picker grouped by namespace.
  context.appliesToQuery = buildQueryView(sys.appliesToQuery, 'system.appliesToQuery', APPLIES_QUERY_BUCKETS);
  context.techniqueTagOptions = tagPickerOptions();

  // Catalogs
  const { skills, buffs, debuffs, spells, tables } = catalogs;
  // A buff's skill and rank-raise rows (the other kinds of `grants`) go through the shared grant row editor.
  if (item.type === 'buff') {
    context.buffGrantRows = kindGrantRows(sys.grants, item, {
      kinds: BUFF_GRANT_KINDS, addKeys: BUFF_GRANT_ADD_KEYS, fieldsByKey: BUFF_GRANT_FIELDS, tagOptions: context.techniqueTagOptions, skills, spells
    });
  }
  context.availableSkills = skills;
  context.availableTechniques = skills.filter((s) =>
    s.system?.isTechnique === true
    || s.system?.techniqueConfig?.isDamageEffect === true
    || Boolean(s.system?.techniqueConfig?.damageBonus)
    || Boolean(s.system?.techniqueConfig?.baseDiceCountMod));
  context.recommendedSkills = recommendedWeaponSkillIdentifiers(item, skills);
  context.recommendedEffects = recommendedOptionalEffects(item, skills);
  // Optional effects are technique identifiers; the pills show the technique's name.
  context.optionalEffectPills = context.optionalEffectsList.map((id) => ({ id, label: identifierLabel(skills, id) }));
  context.availableBuffs = buffs;
  context.availableDebuffs = debuffs;
  const auraCatalogs = { availableBuffs: buffs, availableDebuffs: debuffs, damageTypes: context.damageTypes };
  // A spell or Skill has an Area block (an attack's shape, or a placed zone's effects) and an Aura block; gear has only the Aura block here.
  if (hasSystemField(item, 'aura')) context.auraBlock = buildAuraBlock(sys, 'aura', auraCatalogs);
  if (AURA_BLOCK_TYPES.has(item.type) && item.type !== 'gear' && hasSystemField(item, 'area')) context.areaBlock = buildAuraBlock(sys, 'area', auraCatalogs);
  context.availableSpells = spells;
  context.spellIdentifierOptions = pickOptions(spells.filter(sp => sp?.system?.identifier).map(sp => ({ id: sp.system.identifier, label: sp.name })), sys.spellIdentifier);
  context.availableRollTables = tables;

  // Rank breaks (Ranks 5, 10, 15, 20 by default; each milestone rank is configurable 1-20).
  context.availableRanks = Array.from({ length: 20 }, (_, i) => i + 1);
  context.hasRankBreaksConfigured = Boolean(sys.rankBreaks && Object.values(sys.rankBreaks).some(rankBreakHasEffect));

  context.contestStats = CONTEST_STATS;
  context.contestSkillOptions = identifierOptions(skills, sys.contest?.targetSkill, { blankLabel: '(None: stat check)' });
  context.contestFailDebuffOptions = identifierOptions(debuffs, sys.contest?.onFailDebuff, { blankLabel: '-- None --' });
  context.contestTypes = CONTEST_TYPES;
  context.hasContestConfigured = Boolean(
    sys.contest?.hasContest
    || sys.contest?.targetSkill
    || sys.contest?.onFailDebuff
    || sys.contest?.onFailNotes
    || Number(sys.contest?.customDC) > 0
  );

  context.tagsData = buildTagsData(item);
  return context;
}

/** The registered `archetype.*` tags (core and custom) as multi-select options, with the class's stored ones selected. */
function archetypeTagOptions(selected) {
  const chosen = new Set(Array.isArray(selected) ? selected : []);
  const options = [...COG_TAGS, ...getCustomTags()]
    .filter((t) => t?.id && (t.namespace || String(t.id).split('.')[0]) === 'archetype')
    .map((t) => ({ value: t.id, label: t.label || t.id, selected: chosen.has(t.id) }));
  for (const id of chosen) if (!options.some((o) => o.value === id)) options.push({ value: id, label: id, selected: true });
  return options;
}

/** Explicit (removable) and derived (read-only) tags for the tags part. */
function buildTagsData(item) {
  const explicitTags = Array.isArray(item.system?.tags) ? item.system.tags : [];
  const allTags = item.allTags instanceof Set ? item.allTags : getItemAllTags(item);
  const derivedTags = [...allTags].filter((t) => !explicitTags.includes(t));
  return {
    identifier: item.system?.identifier || '',
    ...buildTagPills({ explicit: explicitTags, derived: derivedTags }),
    allTagsCount: allTags.size
  };
}

/**
 * Structured Base Damage selects (shared by the skill and spell sheets): the stat ('' = the item's own stat, 'none' = no stat)
 * and the damage type, over the registered damage types (a typed value the registry lacks is kept as a Custom option).
 * @param {object} context sheet context
 * @param {{ownStatLabel?: string}} [opts]
 */
export function buildBaseDamageContext(context, { ownStatLabel = 'Own stat' } = {}) {
  const raw = context.system?.baseDamage;
  const baseDamage = raw && typeof raw === 'object' ? raw : {};
  context.baseDamageStatOptions = [
    { value: '', label: ownStatLabel },
    ...['str', 'dex', 'con', 'int', 'cha'].map((v) => ({ value: v, label: v.toUpperCase() })),
    { value: 'none', label: 'None' }
  ].map((o) => ({ ...o, selected: o.value === String(baseDamage.stat || '') }));
  context.baseDamageTypeOptions = [{ value: '', label: 'Default', selected: !baseDamage.damageType }, ...choiceOptions(context.damageTypes || [], baseDamage.damageType || '')];
  // The types it may have, one per roll; empty keeps the one type above
  context.baseDamageTypesPicker = buildPickList({
    label: 'Damage types it may have', icon: 'fa-droplet', emptyText: 'None: the attack deals the type above.', choose: '+ Add damage type...', placeholder: 'Or another damage type...',
    hint: 'Two or more: the attacker picks one for each roll (or a random one); with nobody to ask, the first listed is used.',
    lists: [{ list: 'baseDamageTypes', stored: baseDamage.damageTypes, entries: plainEntries(context.damageTypes || []), customLabel: 'Add' }]
  });
}

/** Healing cleanse list and flag shared by skills and spells. */
export function buildHealingContext(context) {
  const healing = context.system.healing;
  const cleanse = toStringList(healing?.cleanseDebuffs);
  context.hasHealingConfigured = Boolean(healing?.hasHealing || healing?.isHoT || cleanse.length > 0);
  context.cleanseDebuffsList = cleanse;
  // The pill shows the debuff's live name; the stored reference (an identifier) is what a click removes.
  context.cleanseDebuffPills = cleanse.map(ref => ({ ref, label: conditionRefName(ref) }));
  context.cleanseDebuffsString = cleanse.join(', ');
}

/** Rank-gated tag text per milestone (`rankBreaks.<key>.tags` joined), for the unnamed tag inputs. */
export function buildRankBreakTagText(context, thresholds) {
  const rbs = context.system.rankBreaks || {};
  context.rankBreakTagText = Object.fromEntries(Object.keys(thresholds).map((k) => [
    k, (Array.isArray(rbs[k]?.tags) ? rbs[k].tags : []).join(', ')
  ]));
}

/** Crit timing choices for a rank-break debuff. */
const DEBUFF_ON_OPTIONS = [
  { value: 'hit', label: 'On hit' },
  { value: 'crit', label: 'On critical hit only' }
];

/**
 * Per-milestone view of the rank-break fields that need precomputed options or defaults (CONTRIBUTING §5):
 * `context.rankBreakViews.<rankKey>`.
 * @param {object} context render context (mutated)
 * @param {Record<string, number>} thresholds RANK_BREAK_THRESHOLDS
 */
export function buildRankBreakViews(context, thresholds) {
  const rbs = context.system.rankBreaks || {};
  const damageTypes = context.damageTypes || [...DEFAULT_DAMAGE_TYPES];
  context.rankBreakViews = Object.fromEntries(Object.keys(thresholds).map((key) => {
    const rb = rbs[key] || {};
    const debuffOn = rb.debuffOn === 'crit' ? 'crit' : 'hit';
    return [key, {
      baseDiceMultiplier: Number(rb.baseDiceMultiplier) > 1 ? Number(rb.baseDiceMultiplier) : 1,
      damageMultiplier: Number(rb.damageMultiplier) > 1 ? Number(rb.damageMultiplier) : 1,
      debuffOnOptions: DEBUFF_ON_OPTIONS.map((o) => ({ ...o, selected: o.value === debuffOn })),
      damageTypeOptions: choiceOptions(damageTypes, rb.damageType || ''),
      showLight: context.isLightItem === true,
      lightModeOptions: lightModeOptions(rb.light?.mode, { withUnchanged: true })
    }];
  }));
}

/**
 * The buff / debuff stat table rows: each `grants[kind: stat]` row with its index into `grants` (the inputs are named by
 * that index) and a precomputed stat select.
 * @param {Array|object} grants
 * @param {{ showLocked?: boolean, gearSets?: object|null }} [opts] `showLocked`: the table has a Locked column (an owned item in fixed mode);
 *   `gearSets`: `gearSetsView(item)`, which adds each row's `condition` view (Tier and Condition controls)
 * @returns {Array<{ idx: number, stat: string, label: string, value: number, percent: number, beforePercent: boolean, locked: (number|string), showLocked: boolean, options: Array<{ value: string, label: string, selected: boolean }> }>}
 */
export function statGrantRows(grants, { showLocked = false, gearSets = null } = {}) {
  return toRowArray(grants).flatMap((row, idx) => {
    if (row?.kind !== 'stat') return [];
    const stat = String(row.stat ?? '').toLowerCase();
    return [{
      idx, stat, label: String(row.label ?? ''), value: Number(row.value) || 0, percent: Number(row.percent) || 0, beforePercent: row.beforePercent === true,
      // An empty lock stays an empty input (not 0): the row is not locked yet
      locked: row.locked === null || row.locked === undefined || row.locked === '' ? '' : Number(row.locked),
      // An empty Minimum is no minimum (not 0)
      floor: row.floor === null || row.floor === undefined || row.floor === '' ? '' : Number(row.floor),
      showLocked,
      condition: grantConditionView(gearSets, row, `system.grants.${idx}`),
      percentFromOptions: pickOptions(GRANT_PERCENT_BASES.map((id) => ({ id, label: loc(`COG.StatGrant.PercentFrom.${id || 'row'}`) })), row.percentFrom),
      valueFromOptions: pickOptions(GRANT_VALUE_SOURCES.map((id) => ({ id, label: loc(`COG.StatGrant.ValueFrom.${id || 'row'}`) })), row.valueFrom),
      options: Object.entries(ABILITIES).map(([value, label]) => ({ value, label: `${value.toUpperCase()} (${label})`, selected: value === stat }))
    }];
  });
}

/** The grant kinds a buff's grant editor shows beside the stat table, and the Add chips it offers. */
const BUFF_GRANT_KINDS = Object.freeze(['skill', 'rank_raise']);
const BUFF_GRANT_ADD_KEYS = Object.freeze(['skill:fixed', 'rank_raise:fixed']);
/** A buff's skill row grants access and a `value` bonus (what the actor derivation reads), not a granted `rank`. */
const BUFF_GRANT_FIELDS = Object.freeze({ 'skill:fixed': Object.freeze(['identifier', 'value', 'label']) });

const loc = (key) => globalThis.game?.i18n?.localize?.(key) ?? key;

const AURA_TARGET_FILTERS = Object.freeze([
  { id: 'allies', label: 'COG.AuraSheet.Allies' },
  { id: 'enemies', label: 'COG.AuraSheet.Enemies' },
  { id: 'both', label: 'COG.AuraSheet.Both' }
]);
/** The Affects select of an area or aura block: allies, enemies or both, `current` selected. */
const auraTargetFilterOptions = (current) => pickOptions(AURA_TARGET_FILTERS.map(({ id, label }) => ({ id, label: loc(label) })), current);

/** Light mode choices (`carried` / `free`); `withUnchanged` adds the blank "this rank break does not set it" option. */
function lightModeOptions(current, { withUnchanged = false } = {}) {
  const options = [
    { value: 'carried', label: loc('COG.Item.Light.ModeCarried') },
    { value: 'free', label: loc('COG.Item.Light.ModeFree') }
  ];
  if (withUnchanged) options.unshift({ value: '', label: loc('COG.Item.Light.ModeUnchanged') });
  const selected = current || (withUnchanged ? '' : 'carried');
  return options.map((o) => ({ ...o, selected: o.value === selected }));
}

/**
 * The Light section: shown on every item type that has a `light` block, so a blank item can be given a light. The light
 * data stays the source of truth: radii above 0 derive `rule.emits-light`, with no stored flag. (Gating the section on
 * that derived tag made it unreachable on a blank item.) Animation choices come from Foundry's `CONFIG.Canvas.lightAnimations`.
 * @param {object} context render context (mutated)
 * @param {COGItem} item
 */
function buildLightContext(context, item) {
  context.isLightItem = hasSystemField(item, 'light');
  if (!context.isLightItem) return;
  const light = context.system.light ?? {};
  const animations = globalThis.CONFIG?.Canvas?.lightAnimations ?? {};
  const current = String(light.animation ?? '');
  const options = [{ value: '', label: loc('COG.Item.Light.AnimationNone'), selected: current === '' }];
  for (const [key, def] of Object.entries(animations)) options.push({ value: key, label: loc(def?.label ?? key), selected: key === current });
  if (current && !animations[current]) options.push({ value: current, label: `${current} (Custom)`, selected: true });
  context.lightAnimationOptions = options;
  context.lightModeOptions = lightModeOptions(light.mode);
}
