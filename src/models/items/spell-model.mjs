import { tagQueryField } from '../fields/tag-fields.mjs';
import { BaseItemDataModel } from './base-item-model.mjs';
import { baseDamageField, onHitField, contestField, areaSchemaField, auraSchemaField, interruptSchemaField, rankDamagePartsField, lightSchemaField, auraStateField, appliedBuffsField, itemTempBarsField } from '../fields/effect-fields.mjs';
import { rollModifiersField, damageModifiersField, defenseModifiersField, eventTriggersField, asTriggersField } from '../fields/modifier-fields.mjs';
import { advancementStateFields, cooldownField, rankBreakTimingFields, useRecordsField, durationConfigField } from '../fields/timing-fields.mjs';
import { rankBreaksField } from '../../utils/skill/rank-breaks.mjs';
import './migrate-spell-skill-aura.mjs';

/**
 * Data Model for Sprinter RPG Spell Items.
 */
export class SpellDataModel extends BaseItemDataModel {
  static defineSchema() {
    const fields = globalThis.foundry.data.fields;
    return {
      ...super.defineSchema(),
      rank: new fields.NumberField({ integer: true, min: 0, initial: 1 }),
      // Hard Rank ceiling for this item (null = none), e.g. Heal's Rank 1; read through getRankCeiling()
      rankCeiling: new fields.NumberField({ integer: true, min: 0, initial: null, nullable: true }),
      // Usable only while the bearer's tags match this query ("only in shark form"); null = always. A race's tags count only while it is in force.
      usableWhile: tagQueryField(fields, { nullable: true, initial: null }),
      stat: new fields.StringField({ initial: 'int' }),
      manaCost: new fields.NumberField({ integer: true, min: 0, initial: 0 }),
      range: new fields.StringField({ initial: '30 feet' }),
      rangeFeet: new fields.NumberField({ min: 0, initial: 0 }),
      duration: new fields.StringField({ initial: 'Instantaneous' }),
      cooldown: cooldownField(fields),
      useRecords: useRecordsField(fields),
      ...advancementStateFields(fields),
      // A CONFIG.COG.checkTypes id, as on a skill: `attack` rolls an attack, `passive` is always on, `none` has no check (heals, interrupts, utility).
      checkType: new fields.StringField({ initial: 'attack' }),
      baseDamage: baseDamageField(fields),
      rankDamageParts: rankDamagePartsField(fields),

      critMultiplierR5: new fields.NumberField({ integer: true, min: 1, initial: 1 }),
      critMultiplierR15: new fields.NumberField({ integer: true, min: 1, initial: 1 }),
      fumbleDebuff: new fields.StringField({ initial: '' }),
      onHit: onHitField(fields),
      optionalEffects: new fields.ArrayField(new fields.StringField()),
      ignoreDR: new fields.BooleanField({ initial: false }),
      healing: new fields.SchemaField({
        hasHealing: new fields.BooleanField({ initial: false }),
        barsFormula: new fields.StringField({ initial: '2' }),
        targetFilter: new fields.StringField({ initial: 'allies' }),
        isHoT: new fields.BooleanField({ initial: false }),
        hotRounds: new fields.NumberField({ integer: true, min: 1, initial: 3 }),
        cleanseDebuffs: new fields.ArrayField(new fields.StringField(), { initial: () => [] })
      }),
      contest: contestField(fields),
      aiFavor: new fields.NumberField({ integer: true, initial: 0 }),
      // Prose only; a mechanical limitation is a row (e.g. an attackModifiers disadvantage row).
      limitations: new fields.StringField({ initial: '' }),
      // Modifier rows (E5.1): an owned spell is a modifier source like a skill; `minRank`/`maxRank` gate on its Rank.
      // A row meant for this spell's own rolls conditions on its identity tag (`id.spell.<identifier>`).
      damageModifiers: damageModifiersField(fields),
      defenseModifiers: defenseModifiersField(fields),
      attackModifiers: rollModifiersField(fields),
      // Rows that fire on an event (a kill this spell's owner makes, a cast of this spell); a row meant for one spell's kills conditions on its identity tag
      eventTriggers: eventTriggersField(fields),
      asTriggers: asTriggersField(fields),
      checkModifiers: rollModifiersField(fields),
      quote: new fields.StringField({ initial: '' }),
      notes: new fields.StringField({ initial: '' }),
      description: new fields.HTMLField({ initial: '' }),
      upgrades: new fields.SchemaField({
        rank5: new fields.StringField({ initial: '' }),
        rank10: new fields.StringField({ initial: '' }),
        rank15: new fields.StringField({ initial: '' }),
        rank20: new fields.StringField({ initial: '' })
      }),
      interrupt: interruptSchemaField(fields),
      rankBreaks: rankBreaksField(fields, rankBreakTimingFields(fields)),
      area: areaSchemaField(fields),
      // The aura this item emits around its caster (its own block: `area` keeps the attack's shape or the placed zone).
      aura: auraSchemaField(fields),
      // The buffs this item's card applies to people (see appliedBuffsField); an aura's `aura.grantedBuffs` is separate.
      appliedBuffs: appliedBuffsField(fields),
      delivery: new fields.StringField({ initial: 'target' }),
      tempBars: itemTempBarsField(fields),
      durationConfig: durationConfigField(fields),
      light: lightSchemaField(fields),
      active: new fields.BooleanField({ initial: false }),
      appliedAllyUuids: new fields.ArrayField(new fields.StringField(), { initial: () => [] }),
      auraState: auraStateField(fields)
    };
  }

  /** @override */
  prepareDerivedData() {
    super.prepareDerivedData?.();
    if (!this.actor && this.modifiedRank === undefined) {
      this.modifiedRank = Math.max(1, Number(this.rank) || 1);
    }
  }
}

