/**
 * The row editor's field catalogue.
 *
 * The element schema of a row array says what input a field gets (choices -> select, NumberField -> number,
 * BooleanField -> checkbox, otherwise text) and its bounds; `FIELD_UI` adds only what the schema cannot say
 * (labels, placeholders, dynamic option sources). Every `name` is computed here, once; the templates never build one.
 * Labels are i18n keys (module text passes through Foundry's `localize` unchanged).
 */
import { ROW_ARRAYS, getRowKind, kindOf, listRowKinds, rowKindOf } from '../../utils/row-kinds.mjs';
import { SCOPED_ARRAYS, isScopedSource } from '../../utils/roll/damage-modifiers.mjs';
import { choiceOptions } from '../../utils/ui/field-options.mjs';
import { identifierOptions } from '../../utils/ui/identifier-options.mjs';
import { buffTargetTags } from '../../utils/effects/applied-buff.mjs';
import { hasSystemField } from './util.mjs';
import { isEmptyQuery } from '../../utils/crafting/craft-materials.mjs';
import { queryText } from '../../utils/item-describer/blocks-crafting.mjs';
import { eventOwnedFields, triggerEventOf } from '../../utils/row-kinds/trigger-events.mjs';
import { contingencyItemOf, isContingencyUsable } from '../../utils/contingency/contingency-item.mjs';
import { useRowStateOf } from '../../documents/actor/contingency-hold.mjs';
import { spellCostPlan } from '../../documents/actor/spell-cast.mjs';

/** Per array: banner icon and the `COG.Rows.Array.<key>.*` group. Block order is `ROW_ARRAYS` order. */
export const ARRAY_UI = Object.freeze({
  damageModifiers: { icon: 'fa-bolt', key: 'Damage' },
  defenseModifiers: { icon: 'fa-shield-halved', key: 'Defense' },
  attackModifiers: { icon: 'fa-crosshairs', key: 'Attack' },
  checkModifiers: { icon: 'fa-dice-d20', key: 'Check' },
  craftModifiers: { icon: 'fa-hammer', key: 'Craft' },
  vehicleModifiers: { icon: 'fa-person-running', key: 'Vehicle' },
  tradeModifiers: { icon: 'fa-coins', key: 'Trade' },
  manaCostModifiers: { icon: 'fa-flask', key: 'ManaCost' },
  recoveryModifiers: { icon: 'fa-bed', key: 'Recovery' },
  popularityTriggers: { icon: 'fa-star', key: 'Popularity' },
  eventTriggers: { icon: 'fa-bolt-lightning', key: 'EventTrigger' },
  aiFavorRatings: { icon: 'fa-hand-holding-heart', key: 'AiFavor' },
  statSubstitutions: { icon: 'fa-arrow-right-arrow-left', key: 'Substitution' },
  reactions: { icon: 'fa-masks-theater', key: 'Reaction' },
  // A mob generator's rows (`system.generator.triggers` and `.disarms`), edited on the mob sheet through a row host
  generatorTriggers: { icon: 'fa-seedling', key: 'GeneratorTrigger' },
  generatorDisarms: { icon: 'fa-hand', key: 'GeneratorDisarm' }
});

/**
 * Per field (shared by every array that has it). `input` overrides the schema-derived type; `options` names a dynamic
 * source (`damageTypes`, `kindOption`, `stats`); `labels` maps `'<arrayKey>'` or `'<arrayKey>:<kindId>'` to a more
 * specific label key; `rankGated` fields show only on items whose schema has `rank`.
 */
export const FIELD_UI = Object.freeze({
  label: { header: true },
  value: {
    step: 'any',
    labels: {
      damageModifiers: 'COG.Rows.Field.FlatDamage',
      'defenseModifiers:dr': 'COG.Rows.Field.Dr',
      'defenseModifiers:tempHp': 'COG.Rows.Field.TempHp',
      'defenseModifiers:evade': 'COG.Rows.Field.EvadeBonus',
      'defenseModifiers:reflect': 'COG.Rows.Field.ReflectMinSlots',
      'defenseModifiers:retaliate': 'COG.Rows.Field.RetaliateValue',
      attackModifiers: 'COG.Rows.Field.Bonus',
      checkModifiers: 'COG.Rows.Field.Bonus',
      'checkModifiers:degreeShift': 'COG.Rows.Field.ShiftSteps',
      craftModifiers: 'COG.Rows.Field.CraftMaxBonus',
      'craftModifiers:salvage': 'COG.Rows.Field.CraftSalvageSteps',
      'craftModifiers:salvageCheck': 'COG.Rows.Field.SalvageMinutes',
      'craftModifiers:craftReroll': 'COG.Rows.Field.RerollMinutes',
      tradeModifiers: 'COG.Rows.Field.TradePercent',
      'vehicleModifiers:moveAdd': 'COG.Rows.Field.VehicleMoveAdd',
      'vehicleModifiers:moveSet': 'COG.Rows.Field.VehicleMoveAdd',
      manaCostModifiers: 'COG.Rows.Field.Mana',
      popularityTriggers: 'COG.Rows.Field.PopularityAmount',
      'eventTriggers:heal': 'COG.Rows.Field.TriggerHealSlots',
      'eventTriggers:gold': 'COG.Rows.Field.TriggerGold',
      'eventTriggers:aiFavor': 'COG.Rows.Field.TriggerAiFavor',
      'defenseModifiers:paidDr': 'COG.Rows.Field.PaidDrPerPoint',
      aiFavorRatings: 'COG.Rows.Field.AiFavorAmount'
    }
  },
  dice: { placeholder: '1d6', labels: { 'defenseModifiers:reflect': 'COG.Rows.Field.ReflectChance', 'defenseModifiers:retaliate': 'COG.Rows.Field.RetaliateDice' } },
  stat: { options: 'stats' },
  multiplier: { step: 'any', labels: { 'vehicleModifiers:moveMultiply': 'COG.Rows.Field.VehicleMoveMultiplier', 'craftModifiers:batchTime': 'COG.Rows.Field.CraftBatchMultiplier', 'craftModifiers:materials': 'COG.Rows.Field.CraftMaterialMultiplier', craftModifiers: 'COG.Rows.Field.CraftTimeMultiplier', 'craftModifiers:salvageCheck': 'COG.Rows.Field.SalvageShare' } },
  damageType: {
    input: 'select',
    options: 'damageTypes',
    blank: 'COG.Rows.Blank.AllDamage',
    blankByKind: { 'damageModifiers:add': 'COG.Rows.Blank.ActionType' },
    labels: { 'damageModifiers:add': 'COG.Rows.Field.DamageTypeAdd', damageModifiers: 'COG.Rows.Field.DamageTypeOnly' }
  },
  option: { input: 'select', options: 'kindOption' },
  percent: {},
  flat: { step: 'any', labels: { 'defenseModifiers:reflect': 'COG.Rows.Field.ReflectSlots' } },
  rounding: {},
  advantage: {},
  resource: {},
  event: {},
  debuff: { input: 'select', options: 'debuffs', blank: 'COG.Rows.Choice.None' },
  identifier: { input: 'select', options: 'buffs', blank: 'COG.Rows.Choice.None' },
  target: { input: 'select', options: 'buffTargets' },
  range: { labels: { generatorTriggers: 'COG.Rows.Field.GeneratorRange' } },
  skill: {},
  atBars: {},
  holds: {},
  oncePer: {},
  limit: {},
  scope: { scopeGated: true, labels: { generatorTriggers: 'COG.Rows.Field.GeneratorScope' } },
  from: { options: 'stats' },
  to: { options: 'stats' },
  optional: {},
  minRank: { rankGated: true },
  maxRank: { rankGated: true, placeholderKey: 'COG.Rows.Placeholder.NoCeiling' },
  usesPer: {},
  reactor: {},
  lapse: {},
  notoriety: { hint: 'COG.Rows.Hint.notoriety' },
  disabled: { header: true },
  // The ledger id of the enchantment that wrote the row (3.15): never an input, the editor shows a badge for it
  enchantment: { stamp: true },
  // A choice the row waits for until the item is received (12.43d): set by the Choose button, never typed in the row editor
  pick: { stamp: true },
  // A generator's rows (`generatorTriggers`, `generatorDisarms`): `count` and `every` are whole numbers, `query` and `id` are placed by the editor (the query editor; the engine's row id)
  count: {},
  every: {},
  startRound: {},
  includeOwn: {},
  checks: {},
  dc: { placeholderKey: 'COG.Rows.Placeholder.FloorDifficulty' },
  key: {},
  consume: {},
  query: { input: 'query' },
  id: {},
  condition: { input: 'query' },
  scaleBy: { input: 'scale' }
});

/** Row keys the editor places itself (header, condition, scale), never as a field of the kind. */
const FRAME_FIELDS = Object.freeze(['label', 'disabled', 'condition', 'scaleBy', 'enchantment', 'pick']);

const ABILITY_SHORT = Object.freeze({ str: 'StrShort', dex: 'DexShort', con: 'ConShort', int: 'IntShort', cha: 'ChaShort' });

/** The element schema's fields of a row array on this item (empty when the item has no such array). */
export function elementFieldsOf(item, arrayKey) {
  return item?.system?.constructor?.schema?.fields?.[arrayKey]?.element?.fields ?? {};
}

/** A label key resolved to text (the `value=` argument of the template's localize helper is inserted as is). */
const localizeKey = (key) => globalThis.game?.i18n?.localize?.(key) ?? key;

/** Select options from `{value, label, labelValue?}` entries with `current` selected. */
function withSelected(entries, current) {
  return entries.map((e) => ({ ...e, selected: String(current ?? '') === e.value }));
}

/** The label key for a field: `'<array>:<kind>'`, then `'<array>'`, then `COG.Rows.Field.<field>`. */
function fieldLabelKey(field, arrayKey, kindId) {
  const labels = FIELD_UI[field]?.labels ?? {};
  return labels[`${arrayKey}:${kindId}`] ?? labels[arrayKey] ?? `COG.Rows.Field.${field}`;
}

/** The option select's caption and hint, from the kind's `option.label` / `option.hint` (keys or text; the editor localizes them). */
export function optionCaption(arrayKey, kindId) {
  const def = getRowKind(arrayKey, kindId);
  if (!def?.option || !def.fields?.includes('option')) return { label: '', hint: '' };
  return { label: def.option.label ?? '', hint: def.option.hint ?? '' };
}

/** The schema's choices of a StringField as a plain array (Foundry allows an array, an object or a function), or null. */
function choiceValues(schemaField) {
  const raw = typeof schemaField?.choices === 'function' ? schemaField.choices() : schemaField?.choices;
  if (Array.isArray(raw)) return raw.map(String);
  return raw && typeof raw === 'object' ? Object.keys(raw) : null;
}

const choiceLabelKey = (field, value) => (value === '' ? 'COG.Rows.Choice.None' : `COG.Rows.Choice.${field}.${value}`);

/** A select option's label: an event's from the trigger-event registry (a module's event brings its own), else the choice key. */
function choiceLabelOf(field, value) {
  if (field === 'event') return triggerEventOf(value)?.label ?? choiceLabelKey(field, value);
  return choiceLabelKey(field, value);
}

/** The actor holding the edited item, or null (an unowned sheet: a compendium or world item). */
const holderOf = (item) => (item?.parent?.items ? item.parent : null);

/**
 * The `identifier` select of an `eventTriggers` `use` row (D7.11): the holder's items a Contingency can use, by identifier;
 * a stored identifier none of them has keeps its own option. Null on an unowned sheet (the plain text input stays).
 */
function usableItemOptions(item, current) {
  const actor = holderOf(item);
  if (!actor) return null;
  const stored = String(current ?? '');
  const entries = [];
  for (const owned of actor.items) {
    const id = String(owned.system?.identifier ?? '');
    if (!id || !isContingencyUsable(owned) || entries.some((e) => e.value === id)) continue;
    entries.push({ value: id, label: owned.name, labelValue: '' });
  }
  if (stored && !entries.some((e) => e.value === stored)) entries.push({ value: stored, label: 'COG.Rows.Choice.NotDeclared', labelValue: stored });
  return withSelected([{ value: '', label: 'COG.Rows.Choice.None', labelValue: '' }, ...entries], stored);
}

/**
 * Whether an `eventTriggers` field is shown on this row. `oncePer` / `limit` hide on an event with no limit of its own
 * (a Level gained, a check's outcome, a buff's Use: `limitable: false`). A field an event owns (`atBars`) shows only on a row of
 * that event, and `holds` only on a `use` row.
 */
function eventTriggerFieldShown(field, row, kindId) {
  const event = triggerEventOf(row?.event);
  if ((field === 'oncePer' || field === 'limit') && event && !event.limitable) return false;
  const owned = eventOwnedFields().has(field);
  if (!owned && field !== 'holds') return true;
  return owned ? Boolean(event?.fields.includes(field)) : kindId === 'use';
}

/** The `[SPENT …]` badge of each limit scope. */
const SPENT_KEYS = Object.freeze({ day: 'COG.Rows.State.SpentDay', combat: 'COG.Rows.State.SpentCombat', floor: 'COG.Rows.State.SpentFloor' });
/** How the spent tooltip names each scope. */
const SCOPE_WORDS = Object.freeze({ day: 'day', combat: 'combat', floor: 'floor' });

/**
 * The state badges of an `eventTriggers` `use` row on an owned carrier (D7.11): `[NOT CARRIED]`
 * when the holder has no usable item with the row's identifier; for a spell that costs Mana `[NOT SET UP]` (with the Set up
 * button, `setUp`) or `[SET UP: {n} Mana]`; and `[SPENT …]` when the row's limit is used in its scope. Empty otherwise.
 * @param {COGItem} item the carrier
 * @param {string} arrayKey
 * @param {object} row
 * @param {number} [idx] the row's index (the set-up entry and the limit are the row's own)
 * @returns {{ textKey: string, tooltipKey: string, n?: number, used?: number, limit?: number, scope?: string, setUp?: boolean }[]}
 *   lang keys and their values (the template localizes them)
 */
export function useRowStates(item, arrayKey, row, idx = -1) {
  if (arrayKey !== 'eventTriggers' || row?.kind !== 'use') return [];
  const actor = holderOf(item);
  if (!actor) return [];
  if (!contingencyItemOf(actor, row.identifier)) return [{ textKey: 'COG.Rows.State.NotCarried', tooltipKey: 'COG.Rows.State.NotCarriedHint' }];
  const state = idx >= 0 && actor.items.get(item.id) === item ? useRowStateOf(actor, item, idx) : null;
  if (!state) return [];
  const out = [];
  if (state.needsSetUp && state.entry) {
    out.push({ textKey: 'COG.Rows.State.SetUp', tooltipKey: 'COG.Rows.State.SetUpHint', n: Number(state.entry.mana) || 0 });
  } else if (state.needsSetUp) {
    const n = Number(spellCostPlan(actor, state.item, {}, { isGrantedSpell: false }).manaCost) || 0;
    out.push({ textKey: 'COG.Rows.State.NotSetUp', tooltipKey: 'COG.Rows.State.NotSetUpHint', n, setUp: true });
  }
  if (state.spent) {
    const { used, limit, scope } = state.spent;
    out.push({ textKey: SPENT_KEYS[scope] ?? SPENT_KEYS.day, tooltipKey: 'COG.Rows.State.SpentHint', used, limit, scope: SCOPE_WORDS[scope] ?? scope });
  }
  return out;
}

/** The options of a select field, or null when the field is not a select. */
function selectOptionsFor(field, ui, row, sf, ctx) {
  const current = row?.[field];
  if (ui.options === 'damageTypes') {
    const blankKey = ui.blankByKind?.[`${ctx.arrayKey}:${ctx.kindId}`] ?? ui.blank ?? 'COG.Rows.Choice.None';
    const typed = choiceOptions(ctx.damageTypes ?? [], current || '');
    return [{ value: '', label: blankKey, selected: !String(current ?? '').trim() }, ...typed];
  }
  if (ui.options === 'debuffs') {
    // The debuffs the item sheet lists, by identifier; a stored identifier the list lacks keeps its own option
    return identifierOptions(ctx.availableDebuffs ?? [], current, { blankLabel: ui.blank });
  }
  if (ctx.arrayKey === 'eventTriggers' && ctx.kindId === 'use' && field === 'identifier') {
    return usableItemOptions(ctx.item, current);
  }
  if (ui.options === 'buffs') return identifierOptions(ctx.availableBuffs ?? [], current, { blankLabel: ui.blank });
  if (ui.options === 'buffTargets') {
    // The target tags a buff row may name; a stored tag the list lacks keeps its own option
    const entries = buffTargetTags().map(({ id, label }) => ({ value: id, label }));
    const stored = String(current ?? '');
    if (stored && !entries.some((e) => e.value === stored)) entries.push({ value: stored, label: 'COG.Rows.Choice.NotDeclared', labelValue: stored });
    return withSelected(entries, stored);
  }
  if (ui.options === 'kindOption') {
    const option = ctx.def?.option;
    if (!option) return null;
    const stored = typeof current === 'string' ? current.trim() : '';
    const value = stored || option.default;
    const entries = option.choices.map((c) => ({ value: c, label: option.labels?.[c] ?? c }));
    // A row that never set its option keeps '' on save: a blank choice (the kind's default applies) is selected for it.
    if (!stored) return withSelected([{ value: '', label: 'COG.Rows.Choice.KindDefault', labelValue: localizeKey(option.labels?.[option.default] ?? option.default) }, ...entries], '');
    if (!option.choices.includes(value)) entries.push({ value, label: 'COG.Rows.Choice.NotDeclared', labelValue: value });
    return withSelected(entries, value);
  }
  const choices = choiceValues(sf);
  if (!choices) return null;
  const stats = ui.options === 'stats';
  const entries = choices.map((c) => ({
    value: c,
    label: stats && ABILITY_SHORT[c] ? `COG.Ability.${ABILITY_SHORT[c]}` : choiceLabelOf(field, c)
  }));
  const cur = String(current ?? '');
  if (cur !== '' && !choices.includes(cur)) entries.push({ value: cur, label: 'COG.Rows.Choice.NotDeclared', labelValue: cur });
  return withSelected(entries, cur);
}

/**
 * One field's view for the row editor. Null when the row's array has no
 * such field on this item, or the field is rank-gated and the item has no `rank`.
 * @param {string} field
 * @param {object} row stored row
 * @param {{ item: COGItem, arrayKey: string, kindId: string, def: object|null, rowPath: string, damageTypes?: string[] }} ctx
 */
export function fieldView(field, row, ctx) {
  const sf = elementFieldsOf(ctx.item, ctx.arrayKey)[field];
  if (!sf) return null;
  const ui = FIELD_UI[field] ?? {};
  if (ctx.arrayKey === 'eventTriggers' && !eventTriggerFieldShown(field, row, ctx.kindId)) return null;
  if (ui.rankGated && !hasSystemField(ctx.item, 'rank')) return null;
  // E8.7: "Applies to" on a roll array shows on every gear item (the creator can spell scope out) and on the other sources whose rows can be scoped to themselves.
  if (ui.scopeGated && SCOPED_ARRAYS.has(ctx.arrayKey) && ctx.item?.type !== 'gear' && !isScopedSource(ctx.item)) return null;
  const { BooleanField, NumberField } = foundry.data.fields;
  const caption = field === 'option' ? optionCaption(ctx.arrayKey, ctx.kindId) : { label: '', hint: '' };
  const view = {
    field,
    name: `${ctx.rowPath}.${field}`,
    labelKey: caption.label || fieldLabelKey(field, ctx.arrayKey, ctx.kindId),
    hintKey: caption.hint || ui.hint || (field === 'event' ? triggerEventOf(row?.event)?.hint ?? '' : ''),
    isText: false, isNumber: false, isSelect: false, isCheckbox: false,
    value: row?.[field] ?? '',
    checked: false,
    placeholder: ui.placeholder ?? '',
    placeholderKey: ui.placeholderKey ?? '',
    step: '', min: '', max: '',
    options: []
  };
  // A `use` row's identifier is a text input unless `selectOptionsFor` gives the holder's items
  const options = ui.options || ui.input === 'select' || choiceValues(sf) ? selectOptionsFor(field, ui, row, sf, ctx) : null;
  if (options) {
    view.isSelect = true;
    view.options = options;
  } else if (sf instanceof BooleanField) {
    view.isCheckbox = true;
    view.checked = row?.[field] === true;
  } else if (sf instanceof NumberField) {
    view.isNumber = true;
    view.step = ui.step ?? (sf.integer ? 1 : '');
    view.min = sf.min ?? '';
    view.max = sf.max ?? '';
  } else {
    view.isText = true;
  }
  return view;
}

/**
 * The kind select of one row. An id the registry does not know (a module is off) keeps its own option, selected, so
 * saving the sheet never rewrites it. Null for arrays with a single kind (`kindField: null`).
 */
export function kindView(arrayKey, row, rowPath) {
  const array = ROW_ARRAYS[arrayKey];
  if (!array?.kindField) return null;
  const id = kindOf(arrayKey, row);
  // The two roll arrays share one kind table; a kind none of whose handlers this array feeds (the `assist` kind on
  // attackModifiers) is not offered, unless the row already carries it.
  const feeds = (d) => {
    const keys = Object.keys(d.apply ?? {});
    return keys.length === 0 || keys.some((k) => array.stages.includes(k));
  };
  const entries = listRowKinds(arrayKey).filter((d) => d.id === id || feeds(d)).map((d) => ({ value: d.id, label: d.label }));
  const def = getRowKind(arrayKey, id);
  if (!def) entries.push({ value: id, label: 'COG.Rows.Choice.NotRegistered', labelValue: id });
  return {
    name: `${rowPath}.${array.kindField}`,
    labelKey: 'COG.Rows.Field.kind',
    id,
    options: withSelected(entries, id),
    hintKey: def?.hint ?? '',
    unregistered: !def
  };
}

/** A tag query's stored shape (`{ all, any, none }`). */
const isQueryValue = (value) => value !== null && typeof value === 'object' && !Array.isArray(value) && ['all', 'any', 'none'].some((k) => k in value);

/** The text of a field's value in a chip: a tag query reads as its tag names, anything else as typed. */
const chipText = (value) => (isQueryValue(value) ? queryText(value) : String(value));

/** True when `value` equals the schema field's initial value (a missing value counts as initial). */
function isInitial(sf, value) {
  if (isQueryValue(value)) return isEmptyQuery(value);
  const initial = sf.getInitialValue?.() ?? sf.initial ?? '';
  return (value ?? initial) === initial;
}

/**
 * Fields set on the row that its kind does not read (`ROW_ARRAYS[a].fields` minus the kind's `fields`), non-initial
 * values only: the "Set but not used by this kind" chips. Empty for an unregistered kind (see `rawFields`).
 */
export function leftoverFields(arrayKey, row, item) {
  const array = ROW_ARRAYS[arrayKey];
  const { def } = rowKindOf(arrayKey, row);
  if (!array?.kindField || !def) return [];
  const sfs = elementFieldsOf(item, arrayKey);
  const kindId = kindOf(arrayKey, row);
  return array.fields
    .filter((f) => sfs[f] && !def.fields.includes(f) && !isInitial(sfs[f], row?.[f]))
    .map((f) => ({ field: f, labelKey: fieldLabelKey(f, arrayKey, kindId), text: chipText(row[f]) }));
}

/** An unregistered kind: every non-initial kind-selectable field, shown read-only (M9). */
export function rawFields(arrayKey, row, item) {
  const array = ROW_ARRAYS[arrayKey];
  const sfs = elementFieldsOf(item, arrayKey);
  const kindId = kindOf(arrayKey, row);
  return array.fields
    .filter((f) => sfs[f] && !isInitial(sfs[f], row?.[f]))
    .map((f) => ({ labelKey: fieldLabelKey(f, arrayKey, kindId), text: chipText(row[f]) }));
}

/** The array's common inputs: element keys that are neither frame fields, the discriminator, nor kind-selectable. */
export function commonFieldNames(item, arrayKey) {
  const array = ROW_ARRAYS[arrayKey];
  return Object.keys(elementFieldsOf(item, arrayKey))
    .filter((k) => !FRAME_FIELDS.includes(k) && k !== array.kindField && !array.fields.includes(k));
}
