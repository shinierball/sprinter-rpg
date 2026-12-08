import { BaseItemDataModel } from './base-item-model.mjs';
import { damageModifiersField, defenseModifiersField, rollModifiersField, vehicleModifiersField, manaCostModifiersField, recoveryModifiersField, statSubstitutionsField, reactionsField } from '../fields/modifier-fields.mjs';
import { grantsField } from '../fields/grant-fields.mjs';
import { durationConfigField } from '../fields/timing-fields.mjs';
import { transformField } from '../fields/effect-fields.mjs';
import { tagQueryField } from '../fields/tag-fields.mjs';
import { STAT_KEYS } from '../actors/actor-derivation.mjs';

/** The severities the debuff sheet's Severity select offers (`templates/items/parts/debuff.hbs`), and the item-from-words vocabulary. */
export const DEBUFF_SEVERITIES = Object.freeze(['Minor', 'Major']);

/** What a second application of a debuff does: replace the first's timer, add a second copy, or turn the pair into another debuff. */
export const DEBUFF_REPEAT_MODES = Object.freeze(['refresh', 'stack', 'promote']);

/** What the debuff row's escape button does: nothing (''), roll a check that ends the debuff on a Success, or take the Step that ends it. */
export const DEBUFF_ESCAPE_MODES = Object.freeze(['', 'check', 'step']);

/** The Difficulty formulas a debuff's escape check can use (the `stat` / `unopposed` / `opposed` modes of a requested Difficulty). */
export const DEBUFF_ESCAPE_DIFFICULTIES = Object.freeze(['stat', 'unopposed', 'opposed']);

/**
 * Data Model for Sprinter RPG Debuff Items.
 */
export class DebuffDataModel extends BaseItemDataModel {
  static defineSchema() {
    const fields = globalThis.foundry.data.fields;
    return {
      ...super.defineSchema(),
      severity: new fields.StringField({ initial: 'Minor' }),
      damageType: new fields.StringField({ initial: '' }),
      damagePerRound: new fields.StringField({ initial: '' }),
      // added to `damagePerRound` each round (a coated weapon's poison, core p. 227)
      roundDamageBonus: new fields.NumberField({ integer: true, min: 0, initial: 0 }),
      limbModifiers: new fields.SchemaField({
        arms: new fields.NumberField({ integer: true, initial: 0 }),
        legs: new fields.NumberField({ integer: true, initial: 0 }),
        hands: new fields.NumberField({ integer: true, initial: 0 })
      }),
      grants: grantsField(fields),
      damageModifiers: damageModifiersField(fields),
      defenseModifiers: defenseModifiersField(fields),
      attackModifiers: rollModifiersField(fields),
      checkModifiers: rollModifiersField(fields),
      // Move rows (`moveAdd`, `moveMultiply`) read by `creatureMoveOf`: Fatigued halves the bearer's Move.
      vehicleModifiers: vehicleModifiersField(fields),
      manaCostModifiers: manaCostModifiersField(fields),
      recoveryModifiers: recoveryModifiersField(fields),
      statSubstitutions: statSubstitutionsField(fields),
      reactions: reactionsField(fields),
      // When this debuff is applied again: `refresh` (one item, timer renewed), `stack` (one more item) or `promote`
      // (the pair becomes the debuff whose identifier is `into`).
      repeat: new fields.SchemaField({
        mode: new fields.StringField({ initial: 'refresh', choices: DEBUFF_REPEAT_MODES }),
        into: new fields.StringField({ initial: '' })
      }),
      // Identifiers of the debuffs that land together with this one.
      alsoApplies: new fields.ArrayField(new fields.StringField(), { initial: () => [] }),
      duration: new fields.StringField({ initial: 'Combat' }),
      durationConfig: durationConfigField(fields),
      // The privations ('hunger', 'thirst') a hunger or thirst Fatigued still waits on; it ends when none remain. Empty = the
      // duration unit alone says (a Fatigued saved before this field existed).
      awaitingPrivations: new fields.ArrayField(new fields.StringField(), { initial: () => [] }),
      // A paused debuff does nothing (rows, limbs, tags, damage per round). Buffs have their own `active`, default false.
      paused: new fields.BooleanField({ initial: false }),
      // Where it must be standing to deal its damage each round: a LIGHT_GATES id (`bright`, `lit`, `dark`), or '' for anywhere.
      lightGate: new fields.StringField({ initial: '' }),
      // Ask the GM to hide it from players when it lands.
      secret: new fields.BooleanField({ initial: false }),
      // Not null = an affliction: it changes the victim into other races and/or adds effects.
      transform: transformField(fields),
      // Ends when a debuff on the same carrier matches this tag query (a lycanthropy cured while its carrier is Dying, p. 383); null = never.
      curedBy: tagQueryField(fields, { nullable: true, initial: null }),
      // How the bearer gets out of it on their own: a check (Burned, Held) or a Step (Take Down). '' = no button.
      escape: new fields.SchemaField({
        mode: new fields.StringField({ initial: '', blank: true, choices: DEBUFF_ESCAPE_MODES }),
        // The Stat Checks offered
        stats: new fields.ArrayField(new fields.StringField({ choices: STAT_KEYS, blank: false, initial: 'dex' }), { initial: () => [] }),
        // A Skill offered, found by tag query (the untrained stand-in when not owned)
        skill: tagQueryField(fields, { nullable: true, initial: null }),
        difficulty: new fields.StringField({ initial: 'stat', choices: DEBUFF_ESCAPE_DIFFICULTIES }),
        // The foe's Stat, when the Difficulty is `opposed`
        opposedStat: new fields.StringField({ initial: 'str', choices: STAT_KEYS }),
        // `opposed`, but Unopposed when nobody physically holds the bearer
        unopposedWhenFree: new fields.BooleanField({ initial: false })
      }),
      // What this debuff switches off while it is in force (a smite, p. 313): buffs and skills matching a tag query.
      // A null or empty query suppresses nothing.
      suppresses: new fields.SchemaField({
        buffs: tagQueryField(fields, { nullable: true, initial: null }),
        skills: tagQueryField(fields, { nullable: true, initial: null })
      }),
      description: new fields.HTMLField({ initial: '' })
    };
  }
}

