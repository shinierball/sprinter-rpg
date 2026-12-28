/**
 * The mob generator fields (10.99 D2.3): `system.generator` on a mob. Every mob stores the defaults; the engine reads the block
 * only on an actor carrying `mob.generator` (the tag is the subtype, Principle 1). All new, all defaulted: no migration.
 */
import { tagQueryField } from './tag-fields.mjs';
import { GENERATOR_KILL_SCOPES, GENERATOR_ON_DISARM, GENERATOR_PRODUCE_MODES, GENERATOR_SPAWN_MODES } from '../../data/rules/generator-rules.mjs';
import { DEFAULT_DISARM_CHECKS } from '../../data/rules/obstacle-rules.mjs';

const whole = (fields, options = {}) => new fields.NumberField({ integer: true, min: 0, initial: 0, ...options });

/**
 * One trigger row (`generatorTriggers`): a flat union of the kinds' fields. `kind` is a registered kind id, an open set (no
 * `choices`), so a module's kind keeps its row.
 * @param {object} fields foundry.data.fields
 */
function triggerRowField(fields) {
  return new fields.SchemaField({
    id: new fields.StringField({ initial: '' }),
    kind: new fields.StringField({ initial: 'round' }),
    count: whole(fields, { initial: 1 }),
    every: whole(fields, { min: 1, initial: 1 }),
    startRound: whole(fields, { min: 1, initial: 1 }),
    scope: new fields.StringField({ initial: 'scene', choices: [...GENERATOR_KILL_SCOPES] }),
    range: new fields.NumberField({ min: 0, initial: 0 }),
    query: tagQueryField(fields),
    includeOwn: new fields.BooleanField({ initial: false })
  });
}

/**
 * One disarm row (`generatorDisarms`). `dc` null reads the Unopposed Difficulty at the current Floor, as a trap does (D5.1).
 * @param {object} fields foundry.data.fields
 */
function disarmRowField(fields) {
  return new fields.SchemaField({
    id: new fields.StringField({ initial: '' }),
    kind: new fields.StringField({ initial: 'skill' }),
    checks: whole(fields, { min: 1, initial: DEFAULT_DISARM_CHECKS }),
    dc: new fields.NumberField({ nullable: true, initial: null }),
    query: tagQueryField(fields),
    key: new fields.StringField({ initial: '' }),
    consume: new fields.BooleanField({ initial: false })
  });
}

/**
 * The fields of `system.generator`.
 * @param {object} fields foundry.data.fields
 * @returns {Record<string, object>}
 */
export function generatorSchemaFields(fields) {
  return {
    // A scene-stable name that links Regions and keystones to this generator (not a uuid: a compendium scene gets new token ids)
    key: new fields.StringField({ initial: '' }),
    triggers: new fields.ArrayField(triggerRowField(fields), { initial: () => [] }),
    produce: new fields.SchemaField({
      mode: new fields.StringField({ initial: 'actor', choices: [...GENERATOR_PRODUCE_MODES] }),
      uuid: new fields.StringField({ initial: '' }),
      tableUuid: new fields.StringField({ initial: '' }),
      zone: new fields.StringField({ initial: '' })
    }),
    spawnMode: new fields.StringField({ initial: 'auto', choices: [...GENERATOR_SPAWN_MODES] }),
    // 0 = no cap
    caps: new fields.SchemaField({
      maxAlive: whole(fields),
      budget: whole(fields),
      lifetimeRounds: whole(fields)
    }),
    disarms: new fields.ArrayField(disarmRowField(fields), { initial: () => [] }),
    onDisarm: new fields.StringField({ initial: 'inert', choices: [...GENERATOR_ON_DISARM] }),
    state: new fields.SchemaField({
      armed: new fields.BooleanField({ initial: true }),
      spawned: whole(fields),
      disarmed: whole(fields),
      firstRound: whole(fields)
    })
  };
}
