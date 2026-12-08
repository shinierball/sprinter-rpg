import { scaleByField } from './tag-fields.mjs';

/**
 * Structured timing for a cooldown: `value` is a length for time units
 * and a count of uses per period for period, rest and round units; `unit` is a `CONFIG.COG.timeUnits` id ('' = no
 * cooldown, no `choices`: the registry is the validator); `scaleBy` is the scalar engine's spec ("2 hours per Rank").
 * @param {object} fields foundry.data.fields
 * @param {{ nullable?: boolean }} [opts] nullable: a rank-break override, null = "this tier does not change it"
 */
export function cooldownField(fields, { nullable = false } = {}) {
  return new fields.SchemaField(cooldownTimingFields(fields), nullable ? { nullable: true, initial: null } : {});
}

/**
 * The cooldown timing's own fields, built fresh on every call: a field instance belongs to one parent, so a schema
 * that extends the timing takes new instances, never another SchemaField's `.fields`.
 * @param {object} fields foundry.data.fields
 */
function cooldownTimingFields(fields) {
  return {
    value: new fields.NumberField({ min: 0, initial: 0 }),
    unit: new fields.StringField({ initial: '', blank: true }),
    scaleBy: scaleByField(fields)
  };
}

/**
 * A charges timeline on loot and gear: the cooldown timing (`value`, `unit`, `scaleBy`, one definition) plus how many
 * charges come back (`amount`, null = refill to max) and `nextAt`, the world time of the next charge for a time unit
 * (engine state, never authored). A blank `unit` is no inherent recharge.
 * @param {object} fields foundry.data.fields
 */
export function chargeRechargeField(fields) {
  return new fields.SchemaField({
    ...cooldownTimingFields(fields),
    amount: new fields.NumberField({ integer: true, min: 1, nullable: true, initial: null }),
    nextAt: new fields.NumberField({ nullable: true, initial: null })
  });
}

/**
 * What an item remembers about its uses (3.12c writes it): one record per cooldown key, 'self' or
 * 'grant.<kind>.<identifier>'. See `UseRecord` in cooldowns.mjs.
 * @param {object} fields foundry.data.fields
 */
export function useRecordsField(fields) {
  return new fields.ArrayField(new fields.SchemaField({
    key: new fields.StringField({ initial: 'self' }),
    unit: new fields.StringField({ initial: '', blank: true }),
    at: new fields.NumberField({ nullable: true, initial: null }),
    readyAt: new fields.NumberField({ nullable: true, initial: null }),
    combatId: new fields.StringField({ initial: '', blank: true }),
    readyRound: new fields.NumberField({ nullable: true, initial: null }),
    token: new fields.StringField({ initial: '', blank: true }),
    uses: new fields.NumberField({ integer: true, min: 0, initial: 0 }),
    ruleBreak: new fields.BooleanField({ initial: false })
  }), { initial: () => [] });
}

/** The `durationConfigField` children the clock writes in play (3.12d); the compendium sync never overwrites them. */
export const DURATION_STATE_KEYS = Object.freeze(['remainingRounds', 'expiresAt', 'sceneEpoch', 'floorStamp', 'startedAt']);

/**
 * Structured duration, shared by spell, skill, buff and debuff (D9): `type` is a duration unit id (instant, seconds,
 * rounds, minutes, hours, combat, short/long/full_day rest, permanent), `value` its amount, `scaleBy` the scalar rule.
 * `endsWithCombat` ends a timed effect when the combat ends; `endsOnSlotsLost` ends it when one hit costs the bearer that many slots. `remainingRounds` and `expiresAt` are state the clock
 * writes (3.12d). The human `system.duration` text stays separate and is never read by mechanics.
 * @param {object} fields foundry.data.fields
 * @param {{ type?: string, value?: number }} [defaults]
 */
export function durationConfigField(fields, { type = 'instant', value = 0 } = {}) {
  return new fields.SchemaField({
    type: new fields.StringField({ initial: type }),
    value: new fields.NumberField({ min: 0, initial: value }),
    scaleBy: scaleByField(fields),
    endsWithCombat: new fields.BooleanField({ initial: false }),
    // The item ends when one damage application costs its bearer this many Health Bar slots or more (Terrified: 1); 0 = never.
    endsOnSlotsLost: new fields.NumberField({ integer: true, min: 0, initial: 0 }),
    remainingRounds: new fields.NumberField({ integer: true, min: 0, initial: 0 }),
    expiresAt: new fields.NumberField({ nullable: true, initial: null }),
    // The scene epoch a scene-long effect came into force in; null while it is not stamped (engine state)
    sceneEpoch: new fields.NumberField({ integer: true, min: 0, nullable: true, initial: null }),
    // The floor a floor-long effect came into force on; null while it is not stamped (engine state)
    floorStamp: new fields.NumberField({ integer: true, min: 0, nullable: true, initial: null }),
    // The world time a debuff landed on an actor; null while it is not stamped (engine state). Debuff timers count from it.
    startedAt: new fields.NumberField({ nullable: true, initial: null })
  });
}

/**
 * A rank-break duration override: the `durationConfigField` amount without the state fields. Null = the tier leaves it alone.
 * @param {object} fields foundry.data.fields
 */
export function durationSpecField(fields) {
  return new fields.SchemaField({
    type: new fields.StringField({ initial: 'minutes' }),
    value: new fields.NumberField({ min: 0, initial: 0 }),
    scaleBy: scaleByField(fields),
    endsWithCombat: new fields.BooleanField({ initial: false })
  }, { nullable: true, initial: null });
}

/** The schema entries a rank-break tier adds for timing overrides (passed to `rankBreaksField`; fresh fields per tier). */
export const rankBreakTimingFields = (fields) => () => ({
  cooldown: cooldownField(fields, { nullable: true }),
  duration: durationSpecField(fields)
});

/** The keys `advancementStateFields` returns: in-play state the compendium sync never overwrites. */
export const ADVANCEMENT_STATE_KEYS = Object.freeze(['checked', 'investedHours', 'grindStamp']);

/**
 * What a Skill or Spell remembers for advancement in play: the Used mark, the grind hours put in, and the end of the
 * once-per-day grind window. In-play state, not authored content.
 * @param {object} fields foundry.data.fields
 */
export function advancementStateFields(fields) {
  return {
    checked: new fields.BooleanField({ initial: false }),
    investedHours: new fields.NumberField({ integer: true, min: 0, initial: 0 }),
    /** World time (seconds) the once-per-grind-day window opened by this item's last grind check ends. */
    grindStamp: new fields.SchemaField({
      expiresAt: new fields.NumberField({ nullable: true, initial: null })
    })
  };
}
