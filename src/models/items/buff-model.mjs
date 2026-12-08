import { BaseItemDataModel } from './base-item-model.mjs';
import { damageModifiersField, defenseModifiersField, rollModifiersField, vehicleModifiersField, tradeModifiersField, manaCostModifiersField, recoveryModifiersField, statSubstitutionsField, popularityTriggersField, eventTriggersField, reactionsField, asTriggersField, sensesField } from '../fields/modifier-fields.mjs';
import { tagQueryField } from '../fields/tag-fields.mjs';
import { grantsField } from '../fields/grant-fields.mjs';
import { lightSchemaField } from '../fields/effect-fields.mjs';
import { durationConfigField, useRecordsField } from '../fields/timing-fields.mjs';
import { activationField } from '../fields/activation-fields.mjs';
import { scaleByField } from '../fields/tag-fields.mjs';
import { STAT_KEYS } from '../../utils/ui/field-options.mjs';

/**
 * Data Model for Sprinter RPG Buff Items.
 */
/** What a second application of a buff on the same bearer does: replace the first copy, or add another. */
export const BUFF_REPEAT_MODES = Object.freeze(['refresh', 'stack']);

export class BuffDataModel extends BaseItemDataModel {
  static defineSchema() {
    const fields = globalThis.foundry.data.fields;
    return {
      ...super.defineSchema(),
      healingPerRound: new fields.StringField({ initial: '' }),
      // A dice formula or number: Mana this buff restores every round it is in force ('' = none)
      manaPerRound: new fields.StringField({ initial: '' }),
      // Mana restores on the round numbers that are multiples of this (1 = every round); on the world clock, every `every` x 10 seconds
      manaCadence: new fields.SchemaField({
        every: new fields.NumberField({ integer: true, min: 1, initial: 1 })
      }),
      // null, or a scale: each Mana restore is multiplied by the scalar it names (a Stat's Mod or score)
      manaScaleBy: scaleByField(fields),
      healingCadence: new fields.SchemaField({
        // Heals on the round numbers that are multiples of this (1 = every round); on the world clock, every `every` x 10 seconds
        every: new fields.NumberField({ integer: true, min: 1, initial: 1 }),
        // '' or a Stat key: while this buff's Rank is at least the bearer's score in that Stat, it heals every round
        fastAtStat: new fields.StringField({ initial: '', blank: true, choices: ['', ...STAT_KEYS] })
      }),
      damageType: new fields.StringField({ initial: '' }),
      limbModifiers: new fields.SchemaField({
        arms: new fields.NumberField({ integer: true, initial: 0 }),
        legs: new fields.NumberField({ integer: true, initial: 0 }),
        hands: new fields.NumberField({ integer: true, initial: 0 })
      }),
      // Debuffs this buff ends after a time while it is in force. Per debuff the shortest reached row wins; a row is reached when
      // this buff's Rank is at least `fromRank`. An empty query matches nothing.
      debuffTimers: new fields.ArrayField(new fields.SchemaField({
        condition: tagQueryField(fields),
        after: new fields.SchemaField({
          value: new fields.NumberField({ min: 0, initial: 0 }),
          unit: new fields.StringField({ initial: 'minutes' })
        }),
        fromRank: new fields.NumberField({ integer: true, min: 0, initial: 0 })
      }), { initial: () => [] }),
      grants: grantsField(fields),
      damageModifiers: damageModifiersField(fields),
      defenseModifiers: defenseModifiersField(fields),
      attackModifiers: rollModifiersField(fields),
      checkModifiers: rollModifiersField(fields),
      vehicleModifiers: vehicleModifiersField(fields),
      tradeModifiers: tradeModifiersField(fields),
      manaCostModifiers: manaCostModifiersField(fields),
      recoveryModifiers: recoveryModifiersField(fields),
      statSubstitutions: statSubstitutionsField(fields),
      popularityTriggers: popularityTriggersField(fields),
      eventTriggers: eventTriggersField(fields),
      reactions: reactionsField(fields),
      asTriggers: asTriggersField(fields),
      senses: sensesField(fields),

      duration: new fields.StringField({ initial: '1 Hour' }),
      description: new fields.HTMLField({ initial: '' }),
      durationConfig: durationConfigField(fields, { type: 'hours', value: 1 }),
      light: lightSchemaField(fields),
      activation: activationField(fields),
      useRecords: useRecordsField(fields),
      active: new fields.BooleanField({ initial: false }),
      // The Rank a Skill or spell applied this buff at; 0 for a buff nothing applied. Rows scaled by Rank read it.
      rank: new fields.NumberField({ integer: true, min: 0, initial: 0 }),
      repeat: new fields.SchemaField({
        mode: new fields.StringField({ initial: 'refresh', choices: BUFF_REPEAT_MODES }),
        // The most copies a stack may hold (null = no cap), or, with `maxFromRank`, the Rank the copy was applied at (when above 0)
        max: new fields.NumberField({ integer: true, min: 1, nullable: true, initial: null }),
        maxFromRank: new fields.BooleanField({ initial: false })
      })
    };
  }
}
