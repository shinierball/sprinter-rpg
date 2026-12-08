import { BaseItemDataModel } from './base-item-model.mjs';
import { rankBreaksField } from '../../utils/skill/rank-breaks.mjs';
import { onHitField, areaShapeField, auraSchemaField, ammunitionField, baseDamageField, interruptSchemaField, lightSchemaField, auraStateField, itemTempBarsField } from '../fields/effect-fields.mjs';
import { cooldownField, rankBreakTimingFields, useRecordsField, chargeRechargeField } from '../fields/timing-fields.mjs';
import { damageModifiersField, asTriggersField, defenseModifiersField, rollModifiersField, craftModifiersField, vehicleModifiersField, tradeModifiersField, manaCostModifiersField, recoveryModifiersField, statSubstitutionsField, popularityTriggersField, eventTriggersField, reactionsField, aiFavorRatingsField, sensesField } from '../fields/modifier-fields.mjs';
import { grantsField } from '../fields/grant-fields.mjs';
import { requirementsField } from '../fields/requirement-fields.mjs';
import { enchantmentLedgerField } from '../fields/craft-fields.mjs';
import './migrate-gear-aura.mjs';

/**
 * Data Model for Sprinter RPG Gear and Equipment Items.
 */
export class GearDataModel extends BaseItemDataModel {
  static defineSchema() {
    const fields = globalThis.foundry.data.fields;
    return {
      ...super.defineSchema(),
      slot: new fields.StringField({ initial: 'torso' }),
      quantity: new fields.NumberField({ integer: true, min: 0, initial: 1 }),
      value: new fields.NumberField({ integer: true, min: 0, initial: 0 }),
      // True when the GM typed the price, a 0 included; a stored value above 0 is always a typed price. Off with 0 = the worth is worked out (isValueSet).
      valueSet: new fields.BooleanField({ initial: false }),
      // A merchant never sells this item for less than this many gold a unit; 0 is no minimum.
      minPrice: new fields.NumberField({ integer: true, min: 0, initial: 0 }),
      equipped: new fields.BooleanField({ initial: false }),
      // The id of the container item on the same actor that holds this one; '' = loose.
      containedIn: new fields.StringField({ initial: '' }),
      // null = never set: a hands slot then reads as a weapon (isWeaponGear); the sheet's checkbox stores true or false
      isWeapon: new fields.BooleanField({ nullable: true, initial: null }),
      wieldMode: new fields.StringField({
        initial: 'one_handed',
        choices: ['one_handed', 'two_handed', 'two_handed_disadv_1h']
      }),
      wieldedOneHanded: new fields.BooleanField({ initial: false }),
      // The spell this item casts, by identifier; spellName is its display label.
      spellIdentifier: new fields.StringField({ initial: '' }),
      // The Rank that spell is cast at, when the item sets one; 0 leaves it to the owner's Rank. Read by the item's worth.
      spellRank: new fields.NumberField({ integer: true, min: 0, initial: 0 }),
      spellName: new fields.StringField({ initial: '' }),
      toHitStat: new fields.StringField({ initial: '' }),
      toHitRank: new fields.NumberField({ integer: true, min: 0, initial: 0 }),
      associatedSkills: new fields.ArrayField(new fields.StringField(), { initial: () => [] }),
      requires: new fields.ArrayField(new fields.StringField(), { initial: () => [] }),
      // What a wielder needs to equip it; an unmet row asks a Rule Break on equip, never blocks.
      requirements: requirementsField(fields),
      critMultiplier: new fields.NumberField({ integer: true, min: 1, initial: 1 }),
      optionalEffects: new fields.ArrayField(new fields.StringField(), { initial: () => [] }),
      ignoreDR: new fields.BooleanField({ initial: false }),
      drBonus: new fields.NumberField({ integer: true, initial: 0 }),
      aiFavorRatings: aiFavorRatingsField(fields),
      persistentBuffs: new fields.ArrayField(new fields.StringField(), { initial: () => [] }),
      persistentDebuffs: new fields.ArrayField(new fields.StringField(), { initial: () => [] }),
      onHit: onHitField(fields),
      healing: new fields.SchemaField({
        hasHealing: new fields.BooleanField({ initial: false }),
        barsPerRound: new fields.NumberField({ integer: true, initial: 0 }),
        cleanseDebuffs: new fields.ArrayField(new fields.StringField(), { initial: () => [] })
      }),
      // Optional override of the chosen Skill's Base Damage: only the sub-fields it fills replace the Skill's
      baseDamage: baseDamageField(fields),
      damageModifiers: damageModifiersField(fields),
      asTriggers: asTriggersField(fields),
      defenseModifiers: defenseModifiersField(fields),
      attackModifiers: rollModifiersField(fields),
      checkModifiers: rollModifiersField(fields),
      craftModifiers: craftModifiersField(fields),
      tradeModifiers: tradeModifiersField(fields),
      vehicleModifiers: vehicleModifiersField(fields),
      manaCostModifiers: manaCostModifiersField(fields),
      recoveryModifiers: recoveryModifiersField(fields),
      statSubstitutions: statSubstitutionsField(fields),
      popularityTriggers: popularityTriggersField(fields),
      eventTriggers: eventTriggersField(fields),
      reactions: reactionsField(fields),
      senses: sensesField(fields),

      hasActivatedAbility: new fields.BooleanField({ initial: false }),
      // What a used-up unit leaves when the gear is tagged `usage.consumable`: a `CONFIG.COG.usedForms` id.
      usedInto: new fields.StringField({ initial: '' }),
      executionMode: new fields.StringField({ initial: 'all' }),
      cooldown: cooldownField(fields),
      useRecords: useRecordsField(fields),
      charges: new fields.SchemaField({
        value: new fields.NumberField({ integer: true, initial: 0 }),
        max: new fields.NumberField({ integer: true, initial: 0 }),
        recharge: chargeRechargeField(fields)
      }),
      outcomes: new fields.ArrayField(new fields.ObjectField(), { initial: () => [] }),
      // The shape of this item's attacks and uses (see areaShapeField); the aura it emits is `aura`
      area: areaShapeField(fields),
      aura: auraSchemaField(fields),
      // The ammunition this weapon takes (see ammunitionField); empty takes none.
      ammunition: ammunitionField(fields),
      // Gear aura (3.17-6): set by the aura helpers while the item emits one, never by hand
      active: new fields.BooleanField({ initial: false }),
      appliedAllyUuids: new fields.ArrayField(new fields.StringField(), { initial: () => [] }),
      auraState: auraStateField(fields),
      tempBars: itemTempBarsField(fields, { integer: false }),
      notes: new fields.StringField({ initial: '' }),
      interrupt: interruptSchemaField(fields),
      light: lightSchemaField(fields),
      rankBreaks: rankBreaksField(fields, rankBreakTimingFields(fields)),
      grants: grantsField(fields),
      // What the item has been enchanted with (3.15); the rows each entry wrote carry its id
      enchantments: enchantmentLedgerField(fields),
      description: new fields.HTMLField({ initial: '' })
    };
  }
}
