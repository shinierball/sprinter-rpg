/**
 * The Contingency hold: what a Contingency keeps back from its holder's ordinary use. A `use` event-trigger row in force reserves
 * `holds` of the item it names: units of a consumable stack, charges of a charged item, or daily uses of a power limited per day or
 * longer. Something that costs only Mana, or nothing, is never held (its Mana is paid when the Contingency is set up).
 *
 * Derived from the rows on every read; nothing is stored. A row that is removed, disabled, re-pointed or out of force (unequipped
 * gear, a buff switched off), a row whose limit is spent for its day, combat or floor, a Mana spell not yet set up, and an item no
 * longer carried all hold nothing at the next read.
 *
 * The two gates ask where a held resource is spent, never block (Directive 2): `gateHeldUnits` where a use takes a unit or charge
 * (`runUseItem`, a thrown consumable, a shot of ammunition), `gateHeldUses` inside the cooldown gate for a ready daily limit. The
 * Contingency's own use (`options.triggeredBy`) and a caller that already asked (`options.heldChecked`) are never asked.
 *
 * Never import the cooldown gate here: it imports this module.
 */
import { contingencyItemOf, contingencyNeedsSetUp, setUpEntryOf } from '../../utils/contingency/contingency-item.mjs';
import { evaluateRows, rowKeyOf } from '../../utils/roll/damage-modifiers.mjs';
import { applyRowKind, getRowKind, kindOf } from '../../utils/row-kinds.mjs';
import { triggerEventOf } from '../../utils/row-kinds/trigger-events.mjs';
import { TRIGGER_USAGE_FLAG, usesSoFar } from '../../utils/floor/trigger-usage.mjs';
import { effectiveCooldown, isDailyLimit } from '../../utils/time/cooldowns.mjs';
import { TIME_UNITS, normalizeTiming, timingAmount } from '../../utils/time/timing.mjs';
import { askOptions, confirmRuleBreak, RULE_BREAK_REFUSALS } from '../../utils/rule-break.mjs';
import { readFlag } from '../../utils/flags.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { rowSourceLabel } from '../../utils/effects/row-source-label.mjs';
import { itemUseSpend } from '../item/use-spend.mjs';
import { currentTokens } from './actor-popularity.mjs';

const TEXT = Object.freeze({
  'COG.Contingency.HeldTitle': 'Held by Contingency',
  'COG.Contingency.HeldUnits': '{item}: {held} of {have} are held by {sources}. Use one anyway as a Rule Break?',
  'COG.Contingency.HeldUnitsReason': '{item}: {held} of {have} are held by {sources}',
  'COG.Contingency.HeldUses': '{item}: its last {held} use(s) are held by {sources}. Use it anyway as a Rule Break?',
  'COG.Contingency.HeldUsesReason': '{item}: its last {held} use(s) are held by {sources}',
  'COG.Contingency.HeldBadge': '[HELD]',
  'COG.Contingency.HeldBadgeN': '[HELD {n}]',
  'COG.Contingency.HeldTooltip': 'Held by {sources}: kept back for the Contingency. Using it by hand is a Rule Break.'
});
const t = langText(TEXT);

/** The gates' answer when nothing is asked. */
const HOLD_CLEAR = Object.freeze({ proceed: true, ruleBreak: false, flags: Object.freeze({}) });
const HOLD_DECLINED = Object.freeze({ proceed: false, ruleBreak: false, flags: Object.freeze({}) });
const HOLD_BROKEN = Object.freeze({ proceed: true, ruleBreak: true, flags: Object.freeze({ ruleBreak: true, heldRuleBreak: true }) });

/** The kind id of a Contingency row. */
const USE_KIND = 'use';

/** The context a row is judged in when nothing is happening: no tags, no item (a narrowing condition is not a release). */
const idleContext = () => ({ tags: new Set(), item: null, phase: 'derived' });

/** The item's cooldown and its amount, as the cooldown gate reads them for its own record. */
function cooldownOf(actor, item) {
  const spec = effectiveCooldown(item);
  if (!spec.unit) return { spec, amount: 0 };
  const amount = timingAmount(spec, { actor, source: item, carrier: item, row: spec, context: { phase: 'use', item } });
  return { spec, amount };
}

/** How many daily uses one period holds at most: the period's count for a per-period or per-rest limit, 1 for a timer. */
function usesCapOf(spec, amount) {
  const kind = TIME_UNITS[normalizeTiming(spec).unit]?.kind;
  return kind === 'period' || kind === 'rest' ? Math.max(1, Math.floor(Number(amount) || 1)) : 1;
}

/**
 * Which kinds of the item a Contingency could hold: units (a consumable stack, or charges) for loot and gear a use spends, and
 * daily uses for a cooldown that limits it per day or longer. `{ units: false, uses: false }`: never held, whatever names it.
 * @param {Actor} actor
 * @param {Item} item
 * @returns {{ units: boolean, uses: boolean }}
 */
export function heldKindsOf(actor, item) {
  if (!item) return { units: false, uses: false };
  const units = (item.type === 'loot' || item.type === 'gear') && itemUseSpend(item).spends !== '';
  const { spec, amount } = cooldownOf(actor, item);
  return { units, uses: Boolean(spec.unit) && isDailyLimit(spec, { amount }) };
}

/** The effect a `use` row fires, read through the kind itself: its item ref, row key, scope and limit as a firing reads them. */
function useEffectOf(actor, source, row, key, index, context) {
  const effects = [];
  applyRowKind('eventTriggers', getRowKind('eventTriggers', USE_KIND), 'fire', effects, row, { actor, source, context, key, index, label: rowSourceLabel(row, source) || 'Trigger' });
  return effects[0] ?? null;
}

/** How often the row fired in its scope now, or null when its limit does not count (no scope, or an event with no limit). */
function usedNow(actor, row, effect, usage) {
  if (triggerEventOf(row.event)?.limitable === false || !effect.oncePer) return null;
  usage.tokens ??= currentTokens(actor);
  return usesSoFar(usage.record, usage.tokens, effect.oncePer, effect.key);
}

/** Whether a row's limit is spent in its scope now (the record and tokens a firing counts with). */
function limitSpent(actor, row, effect, usage) {
  const used = usedNow(actor, row, effect, usage);
  return used !== null && used >= effect.limit;
}

/**
 * The state of the `use` row at `index` on the actor's own item `source`, for the row editor: the item it names (null: not
 * carried), whether that item must be set up and the row's set-up entry, and the row's limit when it is spent.
 * @param {Actor} actor
 * @param {Item} source the carrier
 * @param {number} index
 * @returns {{ item: Item|null, needsSetUp: boolean, entry: object|null, spent: { used: number, limit: number, scope: string }|null }|null}
 *   null when the row is not a `use` row
 */
export function useRowStateOf(actor, source, index) {
  const row = source?.system?.eventTriggers?.[index];
  if (!actor || !row || kindOf('eventTriggers', row) !== USE_KIND) return null;
  const effect = useEffectOf(actor, source, row, rowKeyOf(source, index), index, idleContext());
  const item = effect ? contingencyItemOf(actor, effect.ref) : null;
  const needsSetUp = Boolean(item) && contingencyNeedsSetUp(item);
  const used = effect ? usedNow(actor, row, effect, { record: readFlag(actor, TRIGGER_USAGE_FLAG), tokens: null }) : null;
  return {
    item,
    needsSetUp,
    entry: needsSetUp ? setUpEntryOf(actor, source, index) : null,
    spent: used !== null && used >= effect.limit ? { used, limit: effect.limit, scope: effect.oncePer } : null
  };
}

/**
 * Every hold on the actor now: one entry per held item. `units` / `uses` are the held counts (0 when that kind is not held);
 * `uses` is capped at what one period allows. A row holds its item when it is in force (judged by `evaluateRows`, a condition
 * aside), its limit is not spent, it names a carried item, a Mana spell is set up, and the item has a held kind.
 * @param {Actor} actor
 * @returns {Map<string, { item: Item, units: number, uses: number, rows: Array<{ key: string, sourceId: string, sourceName: string, event: string, holds: number }> }>}
 */
export function contingencyHolds(actor) {
  const out = new Map();
  if (!actor) return out;
  const context = idleContext();
  const usage = { record: readFlag(actor, TRIGGER_USAGE_FLAG), tokens: null };
  for (const entry of evaluateRows(actor, 'eventTriggers', context, { explain: true })) {
    if (!entry.matched && entry.reason !== 'condition') continue;
    const { source, row, key, index } = entry;
    if (kindOf('eventTriggers', row) !== USE_KIND) continue;
    const effect = useEffectOf(actor, source, row, key, index, context);
    if (!effect || limitSpent(actor, row, effect, usage)) continue;
    const item = contingencyItemOf(actor, effect.ref);
    if (!item) continue;
    if (contingencyNeedsSetUp(item) && !setUpEntryOf(actor, source, index)) continue;
    const kinds = heldKindsOf(actor, item);
    if (!kinds.units && !kinds.uses) continue;
    const holds = Math.max(1, Math.floor(Number(row.holds) || 1));
    const hold = out.get(item.id) ?? { item, kinds, sum: 0, rows: [] };
    hold.sum += holds;
    hold.rows.push({ key, sourceId: String(source?.id ?? ''), sourceName: effect.label, event: String(row.event ?? ''), holds });
    out.set(item.id, hold);
  }
  for (const [id, hold] of out) {
    const { spec, amount } = cooldownOf(actor, hold.item);
    out.set(id, {
      item: hold.item,
      units: hold.kinds.units ? hold.sum : 0,
      uses: hold.kinds.uses ? Math.min(hold.sum, usesCapOf(spec, amount)) : 0,
      rows: hold.rows
    });
  }
  return out;
}

/** The holders' names for a message or tooltip: "Clause A, Clause B". */
const sourcesOf = (hold) => [...new Set(hold.rows.map((r) => r.sourceName).filter(Boolean))].join(', ');

/** Whether a gate is not asked at all: the Contingency's own use, or a caller that already asked. */
const gateSkipped = (options) => Boolean(options?.triggeredBy) || options?.heldChecked === true;

/** Ask the hold's Rule Break; a refusal by the world's policy also warns with the reason. */
async function askHold({ message, reason, options }) {
  const verdict = await confirmRuleBreak({ title: t('COG.Contingency.HeldTitle'), message, reason, options: askOptions(options ?? {}) });
  if (verdict.confirmed) return HOLD_BROKEN;
  if (verdict.refusal && verdict.refusal !== RULE_BREAK_REFUSALS.CANCELLED) globalThis.ui?.notifications?.warn?.(reason);
  return HOLD_DECLINED;
}

/**
 * The unit gate: where a use takes `units` of the item (a unit of the stack, or charges). Asks when the use would take a held
 * one; else clear.
 * @param {Actor} actor
 * @param {Item} item
 * @param {{ spend?: { spends: string, have: number }, units?: number, options?: object }} [params] `spend` = `itemUseSpend(item)`
 * @returns {Promise<{ proceed: boolean, ruleBreak: boolean, flags: object }>}
 */
export async function gateHeldUnits(actor, item, { spend, units = 1, options = {} } = {}) {
  if (gateSkipped(options) || !actor || !item || !spend?.spends) return HOLD_CLEAR;
  const hold = contingencyHolds(actor).get(item.id);
  if (!hold?.units) return HOLD_CLEAR;
  const have = Number(spend.have) || 0;
  if (have - Math.max(1, Number(units) || 1) >= hold.units) return HOLD_CLEAR;
  const data = { item: item.name ?? '', held: Math.min(hold.units, Math.max(0, have)), have: Math.max(0, have), sources: sourcesOf(hold) };
  return askHold({ message: t('COG.Contingency.HeldUnits', data), reason: t('COG.Contingency.HeldUnitsReason', data), options });
}

/**
 * The daily-use gate, inside the cooldown gate for the item's own record when its cooldown is a daily limit and ready: asks when
 * the use would take a held daily use. A cooldown that is not ready asks its own Rule Break, so this adds none.
 * @param {Actor} actor
 * @param {Item} item
 * @param {{ state?: { ready: boolean, unit: string, usesLeft: number|null }, options?: object }} [params] `state` = the cooldown's
 * @returns {Promise<{ proceed: boolean, ruleBreak: boolean, flags: object }>}
 */
export async function gateHeldUses(actor, item, { state, options = {} } = {}) {
  if (gateSkipped(options) || !actor || !item || !state?.ready) return HOLD_CLEAR;
  const hold = contingencyHolds(actor).get(item.id);
  if (!hold?.uses) return HOLD_CLEAR;
  const kind = TIME_UNITS[state.unit]?.kind;
  const usesLeft = kind === 'period' || kind === 'rest' ? Number(state.usesLeft) || 0 : 1;
  if (usesLeft > hold.uses) return HOLD_CLEAR;
  const data = { item: item.name ?? '', held: hold.uses, sources: sourcesOf(hold) };
  return askHold({ message: t('COG.Contingency.HeldUses', data), reason: t('COG.Contingency.HeldUsesReason', data), options });
}

/**
 * The sheet badge of a held item: `[HELD]` for one, `[HELD n]` for more, `n` never above the stock; the holders in the tooltip.
 * Null when the item is not held.
 * @param {Actor} actor
 * @param {{ id: string }} item the item, or its sheet row (read by id)
 * @param {ReturnType<typeof contingencyHolds>} [holds] computed once per render
 * @returns {{ text: string, tooltip: string }|null}
 */
export function heldBadgeOf(actor, item, holds) {
  if (!actor || !item) return null;
  const hold = (holds ?? contingencyHolds(actor)).get(item.id);
  if (!hold) return null;
  const n = hold.units ? Math.min(hold.units, Math.max(0, itemUseSpend(hold.item).have)) : hold.uses;
  if (!(n > 0)) return null;
  return {
    text: n === 1 ? t('COG.Contingency.HeldBadge') : t('COG.Contingency.HeldBadgeN', { n }),
    tooltip: t('COG.Contingency.HeldTooltip', { sources: sourcesOf(hold) })
  };
}
