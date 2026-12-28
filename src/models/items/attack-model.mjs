import { tagQueryField } from '../fields/tag-fields.mjs';
import { BaseItemDataModel } from './base-item-model.mjs';
import { rankBreaksField } from '../../utils/skill/rank-breaks.mjs';
import { aiFavorRatingsField, asTriggersField, damageModifiersField } from '../fields/modifier-fields.mjs';
import { baseDamageField, onHitField, contestField, interruptSchemaField, areaSchemaField } from '../fields/effect-fields.mjs';
import { cooldownField, rankBreakTimingFields, useRecordsField } from '../fields/timing-fields.mjs';

/**
 * Data Model for Sprinter RPG Attack Items.
 */
export class AttackDataModel extends BaseItemDataModel {
  static defineSchema() {
    const fields = globalThis.foundry.data.fields;
    return {
      ...super.defineSchema(),
      equipped: new fields.BooleanField({ initial: true }),
      wieldMode: new fields.StringField({
        initial: 'one_handed',
        choices: ['one_handed', 'two_handed', 'two_handed_disadv_1h']
      }),
      wieldedOneHanded: new fields.BooleanField({ initial: false }),
      associatedSkills: new fields.ArrayField(new fields.StringField(), { initial: () => [] }),
      requires: new fields.ArrayField(new fields.StringField(), { initial: () => [] }),
      // Usable only while the bearer's tags match this query ("only in shark form"); null = always. A race's tags count only while it is in force.
      usableWhile: tagQueryField(fields, { nullable: true, initial: null }),
      // Usable only while the bearer is at or below this percent of its Health Bar; null = always. Using it above asks a Rule Break.
      usableAtHealthPercent: new fields.NumberField({ integer: true, min: 1, max: 100, nullable: true, initial: null }),
      toHitStat: new fields.StringField({ initial: 'dex' }),
      toHitRank: new fields.NumberField({ integer: true, min: 0, initial: 0 }),
      // Optional override of the chosen Skill's Base Damage: only the sub-fields it fills replace the Skill's
      baseDamage: baseDamageField(fields),
      // The attack's own bonus damage: `add` rows scoped to this attack (a flat bonus, bonus dice)
      damageModifiers: damageModifiersField(fields),
      asTriggers: asTriggersField(fields),
      aiFavorRatings: aiFavorRatingsField(fields),
      effects: new fields.StringField({ initial: '' }),
      critMultiplier: new fields.NumberField({ integer: true, min: 1, initial: 1 }),
      optionalEffects: new fields.ArrayField(new fields.StringField(), { initial: () => [] }),
      ignoreDR: new fields.BooleanField({ initial: false }),
      interrupt: interruptSchemaField(fields),
      rankBreaks: rankBreaksField(fields, rankBreakTimingFields(fields)),
      onHit: onHitField(fields),
      hitDifficulty: new fields.NumberField({ integer: true, min: 0, nullable: true, initial: null }),
      // The attack hits by itself (a mob's printed "None" to hit): its card offers the target no Evade
      autoHit: new fields.BooleanField({ initial: false }),
      rangeFeet: new fields.NumberField({ min: 0, initial: 0 }),
      area: areaSchemaField(fields),
      contest: contestField(fields),
      cooldown: cooldownField(fields),
      useRecords: useRecordsField(fields)
    };
  }
}
