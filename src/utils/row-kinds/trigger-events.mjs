/**
 * The events an `eventTriggers` row can fire on (10.99m, D7.2): a registry, so a module adds a condition without a schema
 * change (Principle 1). The row schema's `event` field validates against `triggerEventIds()` (its `choices` is a function);
 * `fireEventTriggers` (documents/actor/event-triggers.mjs) refuses an event that is not registered.
 *
 * An entry is `{ id, label, hint, fields, limitable, rowMatches }`:
 *  - `label` / `hint`: i18n keys or plain text (the row editor localizes them);
 *  - `fields`: the row fields only this event reads (the row editor shows them only on a row of this event: `bars` reads `atBars`);
 *  - `limitable: false`: the row's `oncePer` / `limit` are ignored for this event (a Level gained, a check's outcome, the Use of an
 *    activated buff have their own limit or none);
 *  - `rowMatches(row, context)`: an optional per-row filter the matcher asks after the event test (a `bars` row fires only when the
 *    application crossed its own `atBars`). Pure.
 */
import { barsCrossed } from '../damage/slot-math.mjs';

/**
 * The core events, in their stored order. `kill` is lethal damage the actor applied; `use` a posted use card of a skill, attack
 * or spell; `levelUp` each Level a crawler gains; `checkOutcome` offered on a check card; `activate` the Use of the activated
 * buff the row is on; `hit` (10.99m) the holder hit by another actor in a running combat; `bars` (10.99m) the holder's standing
 * Health Bar slots dropping to `atBars` or fewer. The first five are what worlds stored before 10.99 and stay registered.
 */
export const TRIGGER_EVENTS = Object.freeze(['kill', 'use', 'levelUp', 'checkOutcome', 'activate']);

const events = new Map();

/**
 * Register (or replace) a trigger event. Experimental public API (`content.registerTriggerEvent`).
 * @param {string} id
 * @param {{ label?: string, hint?: string, fields?: string[], limitable?: boolean, rowMatches?: (row: object, context: object) => boolean }} [def]
 */
export function registerTriggerEvent(id, def = {}) {
  if (typeof id !== 'string' || !id.trim()) throw new Error('A trigger event needs a non-empty id.');
  if (def.rowMatches !== undefined && typeof def.rowMatches !== 'function') throw new Error(`Trigger event "${id}": rowMatches must be a function.`);
  events.set(id, Object.freeze({
    id,
    label: typeof def.label === 'string' && def.label ? def.label : id,
    hint: typeof def.hint === 'string' ? def.hint : '',
    fields: Object.freeze(Array.isArray(def.fields) ? def.fields.filter((f) => typeof f === 'string' && f) : []),
    limitable: def.limitable !== false,
    rowMatches: def.rowMatches ?? null
  }));
}

/** The registered event ids, in registration order (the schema's `choices`). */
export function triggerEventIds() {
  return [...events.keys()];
}

/** Whether `id` is a registered trigger event. */
export function isTriggerEvent(id) {
  return typeof id === 'string' && events.has(id);
}

/** The registry entry of an event, or null. */
export function triggerEventOf(id) {
  return events.get(id) ?? null;
}

/** The row fields some registered event reads for itself: shown in the row editor only on a row of that event. */
export function eventOwnedFields() {
  return new Set([...events.values()].flatMap((e) => e.fields));
}

const choiceLabel = (id) => `COG.Rows.Choice.event.${id}`;

/** The events with no limit of their own: the row's `oncePer` is ignored (a Level gained, a check's outcome, a buff's Use). */
const UNLIMITED = new Set(['levelUp', 'checkOutcome', 'activate']);
for (const id of TRIGGER_EVENTS) registerTriggerEvent(id, { label: choiceLabel(id), limitable: !UNLIMITED.has(id) });

registerTriggerEvent('hit', { label: choiceLabel('hit'), hint: 'COG.Rows.Hint.eventHit' });

// The application's HP before and after ride in `context.damage` (documents/actor/damage-triggers.mjs); the crossing is per row
registerTriggerEvent('bars', {
  label: choiceLabel('bars'),
  hint: 'COG.Rows.Hint.eventBars',
  fields: ['atBars'],
  rowMatches: (row, context) => {
    const damage = context?.damage;
    if (!damage?.bar) return false;
    return barsCrossed(damage.beforeHp, damage.afterHp, damage.bar, Number(row?.atBars ?? 0));
  }
});
